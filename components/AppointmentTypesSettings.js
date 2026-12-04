'use client';

// Settings → Appointment types: what clients can book. Each artist has their own list
// (their "Small tattoo", their price), which they set in the Vanta app and use at every
// studio they work at; here it's shown, not edited, unless the artist works only at this
// studio: then the studio sets it too (studioSetsFor). The studio's own are shared (like a
// consultation) by all artists, all tattoo artists or all piercers, and can be turned off
// for an artist who doesn't do one. A shared type has a name, length and colour, a set
// price or one of the artist's rates, and can have a deposit. Pick an artist at the top to
// see theirs. Bookings are coloured by their type on the schedule. Below: each artist's rates.
import { useEffect, useState } from 'react';
import Button from '@/components/ui/Button';
import Dialog from '@/components/ui/Dialog';
import Field, { Input, Select } from '@/components/ui/Field';
import { Switch } from '@/components/ui/DetailParts';
import {
  createAppointmentType, deleteAppointmentType, getStudioArtists,
  setAppointmentTypeOffered, updateAppointmentType,
} from '@/lib/api';
import { getCached, setCached } from '@/lib/cache';
import { AUDIENCES, appointmentTypeRemoved, PRICE_BASES, TYPE_COLORS, formatMoney, formatTypeLength, priceBasis, refreshAppointmentTypes, useAppointmentTypes } from '@/lib/appointmentTypes';
import { useSideScroll } from '@/lib/useSideScroll';
import ArtistRatesSettings from '@/components/ArtistRatesSettings';
import { showError, showFeedback } from '@/lib/feedback';
import styles from './AppointmentTypesSettings.module.css';

const HOURS = Array.from({ length: 25 }, (_, h) => h);
const MINUTES = [0, 15, 30, 45];
const EVERYONE = 'everyone';
const artistKey = artist => String(artist.artistId ?? artist.artist_id ?? artist.id);
const firstName = name => (name || 'This artist').split(' ')[0];
const initials = name => (name || '?').split(' ').map(part => part[0]).join('').slice(0, 2).toUpperCase();

function useStudioArtists() {
  const [artists, setArtists] = useState(() => getCached('artists:approved') ?? null);
  useEffect(() => {
    let live = true;
    getStudioArtists('approved').then(data => {
      const list = (data.artists ?? []).slice().sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      setCached('artists:approved', list);
      if (live) setArtists(list);
    }).catch(() => { if (live) setArtists(current => current ?? []); });
    return () => { live = false; };
  }, []);
  return artists;
}

export default function AppointmentTypesSettings({ styles: s }) {
  const { active, loading, error, studioSetsFor } = useAppointmentTypes();
  const artists = useStudioArtists();
  const [view, setView] = useState(null); // an artist's id, or EVERYONE
  const [editing, setEditing] = useState(null); // null | { type } | { for }
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);
  const [toggling, setToggling] = useState(null);
  const pickerRow = useSideScroll();

  // Start on the first artist: most types are an artist's own.
  useEffect(() => {
    if (view || !artists) return;
    setView(artists.length ? artistKey(artists[0]) : EVERYONE);
  }, [artists, view]);

  const shared = active.filter(type => !type.artist_id);
  // The shared types that are for the artist in view (they tattoo, pierce or both).
  const sharedFor = id => shared.filter(type => !(type.not_for ?? []).includes(id));
  const ownOf = id => active.filter(type => type.artist_id === id);
  const artist = artists?.find(a => artistKey(a) === view) ?? null;
  const nameOf = id => artists?.find(a => artistKey(a) === id)?.name ?? 'An artist';

  // A chip half off the side comes fully into view when picked.
  const choose = id => event => {
    setView(id);
    event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };

  async function remove() {
    setBusy(true);
    try {
      await deleteAppointmentType(removing.id);
      appointmentTypeRemoved(removing.id);
      showFeedback(`${removing.name} removed`, 'success');
      setRemoving(null);
    } catch (e) { showError(e); }
    finally { setBusy(false); }
  }

  async function setOffered(type, offered) {
    setToggling(type.id);
    try {
      await setAppointmentTypeOffered(type.id, view, offered);
      await refreshAppointmentTypes();
    } catch (e) { showError(e); }
    finally { setToggling(null); }
  }

  // A new type gets the first colour this artist (or the shared list) isn't using.
  const inView = view === EVERYONE ? shared : [...ownOf(view), ...sharedFor(view)];
  const usedColors = new Set(inView.map(type => type.color));
  const nextColor = TYPE_COLORS.find(c => !usedColors.has(c.value))?.value ?? TYPE_COLORS[0].value;

  const swatch = type => <span className={styles.swatch} style={{ background: type.color }} aria-hidden="true" />;
  // The artist in view works only here, so the studio sets their types too.
  const studioSets = artist != null && studioSetsFor.includes(view);
  const chevron = <svg className={styles.chevron} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>;
  // An artist's own type: shown as they set it in the app, or tap to edit when the studio sets them.
  const ownRow = type => {
    const price = typePriceLabel(type);
    const Row = studioSets ? 'button' : 'div';
    return (
      <li key={type.id}>
        <Row {...(studioSets ? { type: 'button', onClick: () => setEditing({ type, artist: view }) } : { 'data-static': '' })} className={styles.row}>
          {swatch(type)}
          <span className={styles.rowBody}>
            <span className={styles.rowText}>
              <span className={styles.rowName}>{type.name}</span>
              <span className={styles.rowMeta}>{[formatTypeLength(type.duration_minutes), type.deposit ? `${formatMoney(type.deposit)} deposit` : null].filter(Boolean).join(' · ')}</span>
            </span>
            <span className={styles.rowPrice} data-none={price ? undefined : ''}>{price ?? 'Quoted'}</span>
          </span>
          {studioSets && chevron}
        </Row>
      </li>
    );
  };
  // A shared type: tap to edit it (removing is in there too).
  const row = type => {
    const without = (type.not_offered_by ?? []).filter(id => !(type.not_for ?? []).includes(id) && artists?.some(a => artistKey(a) === id)).map(id => firstName(nameOf(id)));
    const price = typePriceLabel(type);
    return (
      <li key={type.id}>
        <button type="button" className={styles.row} onClick={() => setEditing({ type })}>
          {swatch(type)}
          <span className={styles.rowBody}>
          <span className={styles.rowText}>
            <span className={styles.rowName}>{type.name}</span>
            <span className={styles.rowMeta}>{[formatTypeLength(type.duration_minutes), type.deposit ? `${formatMoney(type.deposit)} deposit` : null].filter(Boolean).join(' · ')}</span>
            {without.length > 0 && <span className={styles.rowMeta}>Not offered by {without.join(', ')}</span>}
          </span>
          <span className={styles.rowPrice} data-none={price ? undefined : ''}>{price ?? 'No price'}</span>
          </span>
          {chevron}
        </button>
      </li>
    );
  };
  // A shared type under an artist: whether they offer it.
  const offerRow = type => {
    const on = !(type.not_offered_by ?? []).includes(view);
    return (
      <li key={type.id}>
        <label className={styles.row} data-off={on ? undefined : ''}>
          {swatch(type)}
          <span className={styles.rowText}>
            <span className={styles.rowName}>{type.name}</span>
            <span className={styles.rowMeta}>{[formatTypeLength(type.duration_minutes), typePriceLabel(type)].filter(Boolean).join(' · ')}</span>
          </span>
          <Switch aria-label={`${firstName(artist?.name)} offers ${type.name}`} checked={on} disabled={toggling === type.id} onChange={next => setOffered(type, next)} />
        </label>
      </li>
    );
  };
  const ready = !loading && !error && view;
  const own = artist ? ownOf(view) : [];
  const offers = artist ? sharedFor(view) : [];
  const does = { tattoo: 'Tattoo artist', piercing: 'Piercer', both: 'Tattoo artist and piercer' }[artist?.serviceType];
  // Shared types are added here, and the types of an artist who works only here; anyone
  // else adds their own in the app.
  const addButton = !artist ? <Button size="sm" className={styles.add} onClick={() => setEditing({ for: EVERYONE })} aria-label="Add shared type">Add type</Button>
    : studioSets ? <Button size="sm" className={styles.add} onClick={() => setEditing({ artist: view })} aria-label={`Add a type for ${artist.name}`}>Add type</Button>
    : null;
  const ownHint = !artist ? 'Offered by several artists'
    : studioSets ? `${does ? `${does}. ` : ''}Works only at your studio, so you can set these too`
    : `${does ? `${does}. ` : ''}${firstName(artist.name)} sets these in the Vanta app`;
  const emptyText = !artist ? 'None yet. Add one every artist does, like a consultation.'
    : studioSets ? `None yet. Add the kinds of work ${firstName(artist.name)} does, like a small tattoo. Clients can book the shared types meanwhile.`
    : `None yet. ${firstName(artist.name)} adds their own in the Vanta app, and clients can book the shared types meanwhile.`;

  return (
    <>
    <section className="settings-span-12" style={s.card} aria-labelledby="appointment-types-title">
      <h2 id="appointment-types-title" style={s.visuallyHidden}>Appointment types</h2>

      {artists && artists.length > 0 && (
        <div ref={pickerRow} className={styles.picker} role="radiogroup" aria-label="Whose appointment types">
          {artists.map(a => {
            const id = artistKey(a);
            const count = ownOf(id).length;
            return (
              <button key={id} type="button" role="radio" aria-checked={view === id} className={styles.pick} onClick={choose(id)}>
                {a.profileImage ? <img src={a.profileImage} alt="" className={styles.pickAvatar} /> : <span className={styles.pickAvatar} aria-hidden="true">{initials(a.name)}</span>}
                <span>{a.name}</span>
                {count > 0 && <span className={styles.pickCount} aria-label={`${count} of their own`}>{count}</span>}
              </button>
            );
          })}
          <button type="button" role="radio" aria-checked={view === EVERYONE} className={styles.pick} data-everyone onClick={choose(EVERYONE)}>
            <span>Shared</span>
            {shared.length > 0 && <span className={styles.pickCount} aria-label={`${shared.length} shared`}>{shared.length}</span>}
          </button>
        </div>
      )}

      {error && <p role="alert" style={s.errorText}>{error}</p>}
      {!ready && !error && (
        <div className={styles.list} role="status" aria-label="Loading appointment types">
          {[0, 1, 2].map(i => <div key={i} className={`skeleton ${styles.rowSkeleton}`} />)}
        </div>
      )}

      {ready && (
        <div className={styles.group}>
          <div className={styles.groupHead}>
            <div>
              <h3 className={styles.groupTitle}>{artist ? `${firstName(artist.name)}’s types` : 'Shared types'}</h3>
              <p className={styles.groupHint}>{ownHint}</p>
            </div>
            {addButton}
          </div>
          {artist && own.length > 0 ? <ul className={styles.list}>{own.map(ownRow)}</ul>
            : !artist && shared.length > 0 ? AUDIENCES.map(({ value, label }) => {
              const list = shared.filter(type => (type.audience ?? 'everyone') === value);
              return list.length > 0 && (
                <div key={value} className={styles.subgroup}>
                  <h4 className={styles.subTitle}>{label}</h4>
                  <ul className={styles.list} aria-label={label}>{list.map(row)}</ul>
                </div>
              );
            }) : <p className={styles.empty}>{emptyText}</p>}
        </div>
      )}

      {ready && artist && offers.length > 0 && (
        <div className={styles.group}>
          <div className={styles.groupHead}>
            <div>
              <h3 className={styles.groupTitle}>Shared types</h3>
              <p className={styles.groupHint}>Turn off any {firstName(artist.name)} doesn’t do</p>
            </div>
          </div>
          <ul className={styles.list}>{offers.map(offerRow)}</ul>
        </div>
      )}

      {editing && (
        <TypeDialog type={editing.type ?? null} defaultFor={editing.for ?? EVERYONE} artist={editing.artist ? artists?.find(a => artistKey(a) === editing.artist) ?? { artistId: editing.artist } : null}
          defaultColor={nextColor} onRemove={type => { setEditing(null); setRemoving(type); }} onClose={() => setEditing(null)} />
      )}
      {removing && (
        <Dialog title={`Remove ${removing.name}?`} description={`${removing.artist_id ? `It comes off ${firstName(nameOf(removing.artist_id))}’s list in the Vanta app too, and won’t` : 'It won’t'} be offered for new bookings. Bookings that already have it keep it and its colour.`}
          onClose={() => setRemoving(null)} maxWidth={440}
          footer={<>
            <Button variant="secondary" onClick={() => setRemoving(null)}>Keep it</Button>
            <Button variant="danger" onClick={remove} loading={busy} loadingLabel="Removing…">Remove</Button>
          </>}>
          {null}
        </Dialog>
      )}
    </section>
    <ArtistRatesSettings styles={s} />
    </>
  );
}

function typePriceLabel(type) {
  const basis = priceBasis(type.price_basis);
  if (basis) return basis.short;
  return type.price == null ? null : Number(type.price) === 0 ? 'Free' : formatMoney(type.price);
}

// A new type's likely rate from its length.
const basisForLength = minutes => (minutes >= 420 ? 'full_day' : minutes >= 210 ? 'half_day' : 'hourly');

// A shared type, or (artist) one on the list of an artist who works only here. The list
// has set prices only, not rates: it's used wherever they work.
function TypeDialog({ type, defaultFor, artist, defaultColor, onRemove, onClose }) {
  const [owner, setOwner] = useState(type ? (type.audience ?? EVERYONE) : defaultFor); // who it's for
  const [price, setPrice] = useState(type?.price != null && !type?.price_basis ? String(type.price) : '');
  const [name, setName] = useState(type?.name ?? '');
  const [hours, setHours] = useState(type ? Math.floor(type.duration_minutes / 60) : 1);
  const [minutes, setMinutes] = useState(type ? type.duration_minutes % 60 : 0);
  const [color, setColor] = useState(type?.color ?? defaultColor);
  // '' no price, 'fixed' a set price, or one of the artist's rates. null: follow the length.
  const [basis, setBasis] = useState(type ? (type.price_basis ?? (type.price != null ? 'fixed' : '')) : null);
  const [deposit, setDeposit] = useState(type?.deposit != null ? String(type.deposit) : '');
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');

  const length = Number(hours) * 60 + Number(minutes);
  // A shared type follows each artist's rates by default.
  const chosenBasis = basis ?? (artist ? 'fixed' : basisForLength(length));
  const money = v => (v.trim() === '' ? null : Number(v));

  async function save(event) {
    event?.preventDefault();
    if (!name.trim()) { setProblem('Give it a name.'); return; }
    if (length < 15) { setProblem('Make it at least 15 minutes long.'); return; }
    if (deposit.trim() !== '' && !(Number(deposit) >= 0)) { setProblem('The deposit must be a number.'); return; }
    if (chosenBasis === 'fixed' && !(price.trim() !== '' && Number(price) >= 0)) { setProblem('Enter the price, or choose another way to price it.'); return; }
    setSaving(true); setProblem('');
    try {
      const rate = chosenBasis && chosenBasis !== 'fixed' ? chosenBasis : null;
      const body = {
        name: name.trim(), duration_minutes: length, color, deposit: money(deposit),
        price: chosenBasis === 'fixed' ? Number(price) : null, price_basis: rate,
        ...(artist ? { artist_id: artistKey(artist) } : { artist_id: null, audience: owner }),
      };
      if (type) await updateAppointmentType(type.id, body);
      else await createAppointmentType(body);
      await refreshAppointmentTypes();
      showFeedback(type ? 'Appointment type saved' : `${body.name} added`, 'success');
      onClose();
    } catch (e) { setProblem(e.message); }
    finally { setSaving(false); }
  }

  return (
    <Dialog title={type ? 'Edit appointment type' : 'New appointment type'} description={artist ? `${artist.name ? `${firstName(artist.name)}’s` : 'Their'} list, also in the Vanta app` : undefined} onClose={onClose} maxWidth={520}
      footer={<>
        {type && <Button variant="ghost" className={styles.removeBtn} onClick={() => onRemove(type)}>Remove</Button>}
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={save} loading={saving} loadingLabel="Saving…">{type ? 'Save' : 'Add type'}</Button>
      </>}>
      <form className={styles.form} onSubmit={save}>
        <div className={styles.preview} aria-hidden="true" style={{ '--type-color': color }}>
          <span className={styles.previewTitle}>{name.trim() || 'Appointment type'}</span>
          <span className={styles.previewMeta}>{[formatTypeLength(length), chosenBasis === 'fixed' ? (Number(price) > 0 ? formatMoney(Number(price)) : null) : priceBasis(chosenBasis)?.short].filter(Boolean).join(' · ')}</span>
        </div>
        {!artist && (
          <Field label="For">
            <Select value={owner} onChange={e => setOwner(e.target.value)}>
              {AUDIENCES.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}
            </Select>
          </Field>
        )}
        <Field label="Name" required>
          <Input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Full day" maxLength={60} autoFocus />
        </Field>
        <fieldset className={styles.fieldset}>
          <legend className="studio-field-label">Length</legend>
          <div className={styles.lengthRow}>
            <Select aria-label="Hours" value={hours} onChange={e => setHours(Number(e.target.value))}>
              {HOURS.map(h => <option key={h} value={h}>{h} h</option>)}
            </Select>
            <Select aria-label="Minutes" value={minutes} onChange={e => setMinutes(Number(e.target.value))}>
              {MINUTES.map(m => <option key={m} value={m}>{m} min</option>)}
            </Select>
          </div>
        </fieldset>
        <fieldset className={styles.fieldset}>
          <legend className="studio-field-label">Colour</legend>
          <div className={styles.colors} role="radiogroup" aria-label="Colour">
            {TYPE_COLORS.map(c => (
              <button key={c.value} type="button" role="radio" aria-checked={color === c.value} aria-label={c.name} title={c.name}
                className={styles.color} style={{ '--swatch': c.value }} onClick={() => setColor(c.value)} />
            ))}
          </div>
        </fieldset>
        <fieldset className={styles.fieldset}>
          <legend className="studio-field-label">Priced by</legend>
          <div className={styles.bases} role="radiogroup" aria-label="Priced by">
            {[{ value: 'fixed', label: 'Set price' }, ...(artist ? [] : PRICE_BASES), { value: '', label: artist ? 'Quoted' : 'No price' }].map(b => (
              <button key={b.value || 'none'} type="button" role="radio" aria-checked={chosenBasis === b.value}
                className={styles.basis} onClick={() => setBasis(b.value)}>{b.label}</button>
            ))}
          </div>
          {chosenBasis !== 'fixed' && (
            <p className={styles.basisHint}>
              {chosenBasis === 'hourly' ? 'The artist’s hourly rate × the booking’s length. Rates are set under Artist rates.'
                : chosenBasis ? `The artist’s ${priceBasis(chosenBasis).label.toLowerCase()}, set under Artist rates.`
                : 'Enter the price on each booking.'}
            </p>
          )}
        </fieldset>
        <div className={styles.moneyRow}>
          {chosenBasis === 'fixed' && (
            <Field label="Price ($)">
              <Input inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} placeholder="0" />
            </Field>
          )}
          <Field label="Deposit ($, optional)">
            <Input inputMode="decimal" value={deposit} onChange={e => setDeposit(e.target.value)} placeholder="0" />
          </Field>
        </div>
        {problem && <p role="alert" className="studio-field-error">{problem}</p>}
      </form>
    </Dialog>
  );
}

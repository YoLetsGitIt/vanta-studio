'use client';

// Settings → Appointment types: the studio's booking presets. Most belong to one artist
// (their "Small tattoo", their price); a few are shared by everyone (like a
// consultation), and an artist can turn off a shared one they don't do. Each type has a
// name, length and colour, a set price or one of the artist's rates, and can have a
// deposit. Pick an artist at the top to see and edit theirs. Bookings are coloured by
// their type on the schedule. Below: whether artists edit their own from the app, and
// each artist's rates.
import { useEffect, useState } from 'react';
import Button from '@/components/ui/Button';
import Dialog from '@/components/ui/Dialog';
import Field, { Input, Select } from '@/components/ui/Field';
import { Switch } from '@/components/ui/DetailParts';
import {
  createAppointmentType, deleteAppointmentType, getAppointmentTypeSettings, getStudioArtists,
  setAppointmentTypeOffered, setAppointmentTypeSettings, updateAppointmentType,
} from '@/lib/api';
import { getCached, setCached } from '@/lib/cache';
import { PRICE_BASES, TYPE_COLORS, formatMoney, formatTypeLength, priceBasis, refreshAppointmentTypes, useAppointmentTypes } from '@/lib/appointmentTypes';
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
  const { active, types, loading, error } = useAppointmentTypes();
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
  const ownOf = id => active.filter(type => type.artist_id === id);
  const artist = artists?.find(a => artistKey(a) === view) ?? null;
  const nameOf = id => artists?.find(a => artistKey(a) === id)?.name ?? 'An artist';

  async function remove() {
    setBusy(true);
    try {
      await deleteAppointmentType(removing.id);
      await refreshAppointmentTypes();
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
  const inView = view === EVERYONE ? shared : [...ownOf(view), ...shared];
  const usedColors = new Set(inView.map(type => type.color));
  const nextColor = TYPE_COLORS.find(c => !usedColors.has(c.value))?.value ?? TYPE_COLORS[0].value;

  const row = (type, { offeredSwitch = false } = {}) => {
    const off = offeredSwitch && (type.not_offered_by ?? []).includes(view);
    const notOffering = (type.not_offered_by ?? []).filter(id => artists?.some(a => artistKey(a) === id));
    const meta = [formatTypeLength(type.duration_minutes), typePriceLabel(type), type.deposit ? `${formatMoney(type.deposit)} deposit` : null];
    if (!offeredSwitch && view === EVERYONE && notOffering.length) meta.push(`not offered by ${notOffering.map(id => firstName(nameOf(id))).join(', ')}`);
    return (
      <li key={type.id} className={styles.row} data-off={off || undefined}>
        <span className={styles.swatch} style={{ background: type.color }} aria-hidden="true" />
        <span className={styles.rowText}>
          <span className={styles.rowName}>{type.name}</span>
          <span className={styles.rowMeta}>{meta.filter(Boolean).join(' · ')}</span>
        </span>
        <span className={styles.rowActions}>
          {offeredSwitch ? (
            <label className={styles.offers}>
              <span>{off ? 'Off' : 'Offers'}</span>
              <Switch aria-label={`${firstName(artist?.name)} offers ${type.name}`} checked={!off} disabled={toggling === type.id} onChange={on => setOffered(type, on)} />
            </label>
          ) : (
            <>
              <Button variant="ghost" size="sm" onClick={() => setEditing({ type })}>Edit</Button>
              <Button variant="ghost" size="sm" className={styles.removeBtn} onClick={() => setRemoving(type)}>Remove</Button>
            </>
          )}
        </span>
      </li>
    );
  };

  return (
    <>
    <section className="settings-span-12" style={s.card} aria-labelledby="appointment-types-title">
      <div className={styles.head}>
        <div style={s.settingsSectionHeader}>
          <h2 id="appointment-types-title" style={s.visuallyHidden}>Appointment types</h2>
          <p style={s.sectionDesc}>Each artist’s appointments, like their small tattoo or a full day, with their own length and price. Shared types, like a consultation, are offered by everyone. Picking one fills in a booking’s length, price and deposit, and colours it on your schedule.</p>
        </div>
        {view && <Button onClick={() => setEditing({ for: view })}>{view === EVERYONE || !artist ? 'Add shared type' : `Add type for ${firstName(artist.name)}`}</Button>}
      </div>

      {artists && artists.length > 0 && (
        <div ref={pickerRow} className={styles.picker} role="radiogroup" aria-label="Whose appointment types">
          {artists.map(a => {
            const id = artistKey(a);
            const count = ownOf(id).length;
            return (
              <button key={id} type="button" role="radio" aria-checked={view === id} className={styles.pick} onClick={() => setView(id)}>
                {a.profileImage ? <img src={a.profileImage} alt="" className={styles.pickAvatar} /> : <span className={styles.pickAvatar} aria-hidden="true">{initials(a.name)}</span>}
                <span>{a.name}</span>
                <span className={styles.pickCount} aria-label={`${count} of their own`}>{count}</span>
              </button>
            );
          })}
          <button type="button" role="radio" aria-checked={view === EVERYONE} className={styles.pick} data-everyone onClick={() => setView(EVERYONE)}>
            <span>Shared</span>
            <span className={styles.pickCount} aria-label={`${shared.length} shared`}>{shared.length}</span>
          </button>
        </div>
      )}

      {error && <p role="alert" style={s.errorText}>{error}</p>}
      {(loading || !view) && !error && <p role="status" style={s.sectionDesc}>Loading appointment types…</p>}

      {!loading && !error && view && view !== EVERYONE && artist && (
        <>
          <h3 className={styles.groupTitle}>{firstName(artist.name)}’s own</h3>
          {ownOf(view).length ? <ul className={styles.list}>{ownOf(view).map(type => row(type))}</ul> : (
            <div className={styles.empty}>
              <p className={styles.emptyTitle}>No types of their own yet</p>
              <p className={styles.emptyText}>Add what {firstName(artist.name)} offers, like “Small tattoo, 2 hours, $300”.</p>
              <Button variant="secondary" onClick={() => setEditing({ for: view })}>Add type for {firstName(artist.name)}</Button>
            </div>
          )}
          {shared.length > 0 && (
            <>
              <h3 className={styles.groupTitle}>Shared with everyone</h3>
              <p className={styles.groupHint}>Turn off any {firstName(artist.name)} doesn’t do. Edit shared types under Shared.</p>
              <ul className={styles.list}>{shared.map(type => row(type, { offeredSwitch: true }))}</ul>
            </>
          )}
        </>
      )}

      {!loading && !error && view === EVERYONE && (
        shared.length ? <ul className={styles.list}>{shared.map(type => row(type))}</ul> : (
          <div className={styles.empty}>
            <p className={styles.emptyTitle}>No shared types</p>
            <p className={styles.emptyText}>A shared type is offered by every artist, like a 30-minute consultation.</p>
            <Button variant="secondary" onClick={() => setEditing({ for: EVERYONE })}>Add shared type</Button>
          </div>
        )
      )}
      {types.length > active.length && <p style={{ ...s.sectionDesc, fontSize: '0.85rem' }}>Removed types stay on the bookings that already have them.</p>}

      <ArtistsEditSetting />

      {editing && (
        <TypeDialog type={editing.type ?? null} defaultFor={editing.for ?? EVERYONE} artists={artists ?? []} defaultColor={nextColor} onClose={() => setEditing(null)} />
      )}
      {removing && (
        <Dialog title={`Remove ${removing.name}?`} description="It won’t be offered for new bookings. Bookings that already have it keep it and its colour."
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

// Whether artists change their own appointment types (price too) from the Vanta app.
// Shared types and deposits stay the studio's either way.
function ArtistsEditSetting() {
  const [on, setOn] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    getAppointmentTypeSettings().then(d => setOn(d?.artists_edit !== false)).catch(() => setOn(true));
  }, []);
  async function change(next) {
    setSaving(true);
    try { const d = await setAppointmentTypeSettings(next); setOn(d.artists_edit); }
    catch (e) { showError(e); }
    finally { setSaving(false); }
  }
  if (on === null) return null;
  return (
    <label className={styles.setting}>
      <span className={styles.settingText}>
        <span className={styles.settingTitle}>Artists can edit their own types</span>
        <span className={styles.settingHint}>From the Vanta app: name, length and price. Shared types and deposits stay yours.</span>
      </span>
      <Switch aria-label="Artists can edit their own types" checked={on} disabled={saving} onChange={change} />
    </label>
  );
}

function typePriceLabel(type) {
  const basis = priceBasis(type.price_basis);
  if (basis) return basis.short;
  return type.price != null ? formatMoney(type.price) : null;
}

// A new type's likely rate from its length.
const basisForLength = minutes => (minutes >= 420 ? 'full_day' : minutes >= 210 ? 'half_day' : 'hourly');

function TypeDialog({ type, defaultFor, artists, defaultColor, onClose }) {
  const [owner, setOwner] = useState(type ? (type.artist_id ?? EVERYONE) : defaultFor);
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
  // An artist's own type usually has its own price; a shared one follows their rates.
  const chosenBasis = basis ?? (owner !== EVERYONE ? 'fixed' : basisForLength(length));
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
        artist_id: owner === EVERYONE ? null : owner,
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
    <Dialog title={type ? 'Edit appointment type' : 'New appointment type'} onClose={onClose} maxWidth={520}
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={save} loading={saving} loadingLabel="Saving…">{type ? 'Save' : 'Add type'}</Button>
      </>}>
      <form className={styles.form} onSubmit={save}>
        <div className={styles.preview} aria-hidden="true" style={{ '--type-color': color }}>
          <span className={styles.previewTitle}>{name.trim() || 'Appointment type'}</span>
          <span className={styles.previewMeta}>{formatTypeLength(length)}</span>
        </div>
        {artists.length > 0 && (
          <Field label="For">
            <Select value={owner} onChange={e => setOwner(e.target.value)}>
              {artists.map(a => <option key={artistKey(a)} value={artistKey(a)}>{a.name}</option>)}
              <option value={EVERYONE}>Everyone (shared)</option>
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
            {[{ value: 'fixed', label: 'Set price' }, ...PRICE_BASES, { value: '', label: 'No price' }].map(b => (
              <button key={b.value || 'none'} type="button" role="radio" aria-checked={chosenBasis === b.value}
                className={styles.basis} onClick={() => setBasis(b.value)}>{b.label}</button>
            ))}
          </div>
          {chosenBasis === 'fixed' ? (
            <Field label="Price">
              <Input inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} placeholder="$0" />
            </Field>
          ) : (
            <p className={styles.basisHint}>
              {chosenBasis === 'hourly' ? 'The artist’s hourly rate × the booking’s length.'
                : chosenBasis ? `The assigned artist’s ${priceBasis(chosenBasis).label.toLowerCase()}.`
                : 'Enter the price on each booking.'} Set rates below.
            </p>
          )}
        </fieldset>
        <div className={styles.moneyRow}>
          <Field label="Deposit" hint="Optional">
            <Input inputMode="decimal" value={deposit} onChange={e => setDeposit(e.target.value)} placeholder="$0" />
          </Field>
        </div>
        {problem && <p role="alert" className="studio-field-error">{problem}</p>}
      </form>
    </Dialog>
  );
}

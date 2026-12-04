'use client';

// Settings → Appointment types. One rule: a type is either the studio's (for everyone
// it's ticked for, one price) or one artist's (their price).
//
//   Everyone at the studio   the studio's shared types, with who offers each
//   Tattooers / Piercers     each artist, folded; open one to see their own types
//
// An artist's own types are their one list, used at every studio they work at, so the
// studio sets them only for an artist who works only here (studioSetsFor); anyone else's
// are shown with "Set in the Vanta app". Ticking exactly the tattooers or the piercers on
// a studio type saves it for them, so new artists of that kind get it too. A search
// appears once there are more than 10 types and opens the artists with a match.
// Below: each artist's rates.
import { useEffect, useState } from 'react';
import Button from '@/components/ui/Button';
import Dialog from '@/components/ui/Dialog';
import Field, { Input, Select } from '@/components/ui/Field';
import {
  createAppointmentType, deleteAppointmentType, getStudioArtists,
  setAppointmentTypeOffered, updateAppointmentType,
} from '@/lib/api';
import { getCached, setCached } from '@/lib/cache';
import { PRICE_BASES, TYPE_COLORS, appointmentTypeRemoved, formatMoney, formatTypeLength, priceBasis, refreshAppointmentTypes, useAppointmentTypes } from '@/lib/appointmentTypes';
import ArtistRatesSettings from '@/components/ArtistRatesSettings';
import { showError, showFeedback } from '@/lib/feedback';
import styles from './AppointmentTypesSettings.module.css';

const HOURS = Array.from({ length: 25 }, (_, h) => h);
const MINUTES = [0, 15, 30, 45];
const EVERYONE = 'everyone';
const artistKey = artist => String(artist.artistId ?? artist.artist_id ?? artist.id);
const firstName = name => (name || 'This artist').split(' ')[0];
const initials = name => (name || '?').split(' ').map(part => part[0]).join('').slice(0, 2).toUpperCase();
// Unknown counts as both, as on the server.
const tattoos = a => a.serviceType !== 'piercing';
const pierces = a => !a.serviceType || a.serviceType === 'piercing' || a.serviceType === 'both';
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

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

function typePriceLabel(type) {
  const basis = priceBasis(type.price_basis);
  if (basis) return basis.short;
  return type.price == null ? 'Quoted' : Number(type.price) === 0 ? 'Free' : formatMoney(type.price);
}
const typeMeta = type => [formatTypeLength(type.duration_minutes), typePriceLabel(type), type.deposit ? `${formatMoney(type.deposit)} deposit` : null].filter(Boolean).join(' · ');
// Who offers a studio type: the artists it's for, less any it's turned off for.
const offeredBy = (type, artists) => artists.map(artistKey).filter(id => !(type.not_for ?? []).includes(id) && !(type.not_offered_by ?? []).includes(id));

function Face({ artist }) {
  return artist.profileImage
    ? <img src={artist.profileImage} alt="" className={styles.face} />
    : <span className={styles.face} aria-hidden="true">{initials(artist.name)}</span>;
}

function Faces({ ids, artists, max = 4 }) {
  const people = artists.filter(a => ids.includes(artistKey(a)));
  const all = people.length === artists.length && artists.length > 1;
  return (
    <span className={styles.faces} role="img" aria-label={all ? 'Offered by everyone' : people.length ? `Offered by ${people.map(p => p.name).join(', ')}` : 'Not offered by anyone'}>
      {all ? <span className={styles.nobody}>Everyone</span> : people.length ? <>
        {people.slice(0, max).map(p => <Face key={artistKey(p)} artist={p} />)}
        {people.length > max && <span className={styles.face} data-more="">+{people.length - max}</span>}
      </> : <span className={styles.nobody}>No one</span>}
    </span>
  );
}

const chevronRight = <svg className={styles.chevron} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>;

export default function AppointmentTypesSettings({ styles: s }) {
  const { active, loading, error, studioSetsFor } = useAppointmentTypes();
  const artists = useStudioArtists();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(() => new Set()); // artists whose types are shown
  const [editing, setEditing] = useState(null); // null | { type } | { for }

  const ready = !loading && !error && artists;
  const known = new Set((artists ?? []).map(artistKey));
  const studioTypes = active.filter(t => !t.artist_id);
  const ownOf = id => active.filter(t => t.artist_id === id);
  const q = query.trim().toLowerCase();
  const matches = t => !q || t.name.toLowerCase().includes(q);
  const searchable = studioTypes.length + active.filter(t => t.artist_id && known.has(t.artist_id)).length > 10;
  const canSet = id => studioSetsFor.includes(id);
  const usedColors = new Set(active.map(t => t.color));
  const nextColor = TYPE_COLORS.find(c => !usedColors.has(c.value))?.value ?? TYPE_COLORS[0].value;
  const toggleOpen = id => setOpen(cur => { const next = new Set(cur); if (next.has(id)) next.delete(id); else next.add(id); return next; });

  const typeRow = (type, { faces = false, editable = true } = {}) => (
    <li key={type.id}>
      {editable ? (
        <button type="button" className={styles.row} onClick={() => setEditing({ type })}>
          <span className={styles.swatch} style={{ background: type.color }} aria-hidden="true" />
          <span className={styles.rowBody}>
            <span className={styles.rowText}>
              <span className={styles.rowName}>{type.name}</span>
              <span className={styles.rowMeta}>{typeMeta(type)}</span>
            </span>
            {faces && <Faces ids={offeredBy(type, artists)} artists={artists} />}
          </span>
          {chevronRight}
        </button>
      ) : (
        <div className={styles.row} data-static="">
          <span className={styles.swatch} style={{ background: type.color }} aria-hidden="true" />
          <span className={styles.rowText}>
            <span className={styles.rowName}>{type.name}</span>
            <span className={styles.rowMeta}>{typeMeta(type)}</span>
          </span>
        </div>
      )}
    </li>
  );

  const artistFold = a => {
    const id = artistKey(a), own = ownOf(id).filter(matches), sets = canSet(id);
    if (q && !own.length) return null;
    const isOpen = !!q || open.has(id);
    const listId = `types-of-${id}`;
    const summary = [
      a.serviceType === 'both' ? 'Also pierces' : null,
      own.length ? plural(own.length, 'type') : 'None of their own',
      sets ? null : 'Set in the Vanta app',
    ].filter(Boolean).join(' · ');
    return (
      <li key={id} className={styles.fold} data-open={isOpen ? '' : undefined}>
        <button type="button" className={styles.foldHead} aria-expanded={isOpen} aria-controls={listId} disabled={!!q} onClick={() => toggleOpen(id)}>
          <Face artist={a} />
          <span className={styles.rowText}>
            <span className={styles.foldName}>{a.name}</span>
            <span className={styles.rowMeta}>{summary}</span>
          </span>
          {!sets && <svg className={styles.lock} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>}
          <svg className={styles.foldChevron} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </button>
        {isOpen && (
          <div id={listId} className={styles.foldBody}>
            {!sets && <p className={styles.foldHint}>{firstName(a.name)} also works at another studio, so they set their own types in the Vanta app.</p>}
            {own.length > 0 && <ul className={styles.list} aria-label={`${a.name}’s types`}>{own.map(t => typeRow(t, { editable: sets }))}</ul>}
            {sets && !q && (
              <button type="button" className={styles.addFor} onClick={() => setEditing({ for: id })}>+ Add a type for {firstName(a.name)}</button>
            )}
          </div>
        )}
      </li>
    );
  };

  const tattooers = (artists ?? []).filter(tattoos);
  const piercers = (artists ?? []).filter(a => !tattoos(a));
  const artistGroups = [
    { key: 'tattoo', title: piercers.length ? 'Tattooers' : 'Artists', list: tattooers },
    { key: 'piercing', title: 'Piercers', list: piercers },
  ].map(g => ({ ...g, folds: g.list.map(artistFold).filter(Boolean) })).filter(g => g.folds.length);
  const shownStudio = studioTypes.filter(matches);
  const nothing = q && !shownStudio.length && !artistGroups.length;

  return (
    <>
    <section className="settings-span-12" style={s.card} aria-labelledby="appointment-types-title">
      <h2 id="appointment-types-title" style={s.visuallyHidden}>Appointment types</h2>
      <div className={styles.toolbar}>
        {searchable && (
          <Input type="search" className={styles.search} value={query} onChange={e => setQuery(e.target.value)} placeholder="Find a type" aria-label="Find a type" enterKeyHint="search" />
        )}
        <Button size="sm" className={styles.add} onClick={() => setEditing({ for: EVERYONE })}>Add type</Button>
      </div>

      {error && <p role="alert" style={s.errorText}>{error}</p>}
      {!ready && !error && (
        <div className={styles.list} role="status" aria-label="Loading appointment types">
          {[0, 1, 2].map(i => <div key={i} className={`skeleton ${styles.rowSkeleton}`} />)}
        </div>
      )}
      {ready && (nothing ? <p className={styles.empty}>No types match “{query.trim()}”.</p> : (
        <div className={styles.sections}>
          {(!q || shownStudio.length > 0) && (
            <div className={styles.group}>
              <div className={styles.sectionHead}>
                <h3 className={styles.subTitle}>Everyone at the studio</h3>
                <p className={styles.sectionHint}>One price, for every artist you tick</p>
              </div>
              {shownStudio.length > 0
                ? <ul className={styles.list} aria-label="Everyone at the studio">{shownStudio.map(t => typeRow(t, { faces: true }))}</ul>
                : <p className={styles.empty}>None yet. Add one every artist does, like a consultation.</p>}
            </div>
          )}
          {artistGroups.map(g => (
            <div key={g.key} className={styles.group}>
              <div className={styles.sectionHead}>
                <h3 className={styles.subTitle}>{g.title}</h3>
                {g.key === 'tattoo' && !q && <p className={styles.sectionHint}>Each artist’s own types and prices</p>}
              </div>
              <ul className={styles.folds} aria-label={g.title}>{g.folds}</ul>
            </div>
          ))}
        </div>
      ))}

      {editing && artists && (
        <TypeDialog type={editing.type ?? null} forId={editing.type ? (editing.type.artist_id ?? EVERYONE) : editing.for}
          artists={artists} studioSetsFor={studioSetsFor} defaultColor={nextColor} onClose={() => setEditing(null)} />
      )}
    </section>
    <ArtistRatesSettings styles={s} />
    </>
  );
}

// A new studio type's likely rate from its length.
const basisForLength = minutes => (minutes >= 420 ? 'full_day' : minutes >= 210 ? 'half_day' : 'hourly');
const money = v => (String(v ?? '').trim() === '' ? null : Number(v));
const moneyText = v => (v != null ? String(v) : '');

// A studio type (forId EVERYONE) or one artist's. For a new one, "For" picks which.
function TypeDialog({ type, forId, artists, studioSetsFor, defaultColor, onClose }) {
  const [owner, setOwner] = useState(forId);
  const [name, setName] = useState(type?.name ?? '');
  const [hours, setHours] = useState(type ? Math.floor(type.duration_minutes / 60) : 1);
  const [minutes, setMinutes] = useState(type ? type.duration_minutes % 60 : 0);
  const [color, setColor] = useState(type?.color ?? defaultColor);
  // '' quoted, 'fixed' a set price, or one of the artist's rates (studio types only).
  // null: a new studio type follows its length; an artist's is a set price.
  const [basis, setBasis] = useState(type ? (type.price_basis ?? (type.price != null ? 'fixed' : '')) : null);
  const [price, setPrice] = useState(type?.price != null && !type?.price_basis ? String(type.price) : '');
  const [deposit, setDeposit] = useState(moneyText(type?.deposit));
  const [ticked, setTicked] = useState(() => new Set(type ? offeredBy(type, artists) : artists.map(artistKey)));
  const [saving, setSaving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [problem, setProblem] = useState('');

  const forStudio = owner === EVERYONE;
  const artist = forStudio ? null : artists.find(a => artistKey(a) === owner) ?? null;
  const length = Number(hours) * 60 + Number(minutes);
  const chosenBasis = basis ?? (forStudio ? basisForLength(length) : 'fixed');
  const settable = artists.filter(a => studioSetsFor.includes(artistKey(a)));
  const bases = [{ value: 'fixed', label: 'Set price' }, ...(forStudio ? PRICE_BASES : []), { value: '', label: 'Quoted' }];
  const toggle = id => setTicked(cur => { const next = new Set(cur); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const tickOnly = pick => setTicked(new Set(artists.filter(pick).map(artistKey)));

  // The audience the ticks describe: everyone, or exactly the tattooers or the piercers.
  function audienceFor(set) {
    const same = pick => { const ids = artists.filter(pick).map(artistKey); return ids.length === set.size && ids.every(id => set.has(id)); };
    if (set.size === artists.length) return 'everyone';
    if (artists.some(a => !tattoos(a)) && same(tattoos)) return 'tattoo';
    if (artists.some(a => !pierces(a)) && same(pierces)) return 'piercing';
    return 'everyone';
  }

  async function save(event) {
    event?.preventDefault();
    if (!name.trim()) { setProblem('Give it a name.'); return; }
    if (length < 15) { setProblem('Make it at least 15 minutes long.'); return; }
    if (chosenBasis === 'fixed' && !(price.trim() !== '' && Number(price) >= 0)) { setProblem('Enter the price, or choose another way to price it.'); return; }
    if (deposit.trim() !== '' && !(Number(deposit) >= 0)) { setProblem('The deposit must be a number.'); return; }
    if (forStudio && !ticked.size) { setProblem('Tick at least one artist.'); return; }
    setSaving(true); setProblem('');
    try {
      const rate = forStudio && chosenBasis && chosenBasis !== 'fixed' ? chosenBasis : null;
      const body = {
        name: name.trim(), duration_minutes: length, color, deposit: money(deposit),
        price: chosenBasis === 'fixed' ? Number(price) : null, price_basis: rate,
      };
      if (forStudio) {
        const audience = audienceFor(ticked);
        const saved = type ? await updateAppointmentType(type.id, { ...body, artist_id: null, audience }) : await createAppointmentType({ ...body, artist_id: null, audience });
        const id = saved?.id ?? type?.id;
        const inAudience = a => audience === 'everyone' || (audience === 'tattoo' ? tattoos(a) : pierces(a));
        const wasOff = new Set(type?.not_offered_by ?? []);
        for (const a of artists.filter(inAudience)) {
          const aid = artistKey(a), want = ticked.has(aid);
          if (want !== !wasOff.has(aid)) await setAppointmentTypeOffered(id, aid, want);
        }
      } else {
        const own = { ...body, artist_id: owner };
        if (type) await updateAppointmentType(type.id, own);
        else await createAppointmentType(own);
      }
      await refreshAppointmentTypes();
      showFeedback(type ? 'Appointment type saved' : `${body.name} added`, 'success');
      onClose();
    } catch (e) {
      setProblem(e.message);
      refreshAppointmentTypes().catch(() => {});
    } finally { setSaving(false); }
  }

  async function remove() {
    setSaving(true);
    try {
      await deleteAppointmentType(type.id);
      appointmentTypeRemoved(type.id); // gone at once, even if an earlier reload answers late
      showFeedback(`${type.name} removed`, 'success');
      onClose();
    } catch (e) { showError(e); setSaving(false); }
  }

  if (confirmRemove) {
    return (
      <Dialog title={`Remove ${type.name}?`} onClose={() => setConfirmRemove(false)} maxWidth={440}
        description={`${artist ? `It comes off ${firstName(artist.name)}’s list in the Vanta app too, and won’t` : 'It won’t'} be offered for new bookings. Bookings that already have it keep it and its colour.`}
        footer={<>
          <Button variant="secondary" onClick={() => setConfirmRemove(false)}>Keep it</Button>
          <Button variant="danger" onClick={remove} loading={saving} loadingLabel="Removing…">Remove</Button>
        </>}>
        {null}
      </Dialog>
    );
  }

  const previewPrice = chosenBasis === 'fixed' ? (Number(price) > 0 ? formatMoney(Number(price)) : null) : priceBasis(chosenBasis)?.short;
  return (
    <Dialog title={type ? 'Edit appointment type' : 'New appointment type'} onClose={onClose} maxWidth={520}
      description={type ? (artist ? `${artist.name}’s, also in the Vanta app` : 'For everyone at the studio you tick') : undefined}
      footer={<>
        {type && <Button variant="ghost" className={styles.removeBtn} onClick={() => setConfirmRemove(true)}>Remove</Button>}
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={save} loading={saving} loadingLabel="Saving…">{type ? 'Save' : 'Add type'}</Button>
      </>}>
      <form className={styles.form} onSubmit={save}>
        <div className={styles.preview} aria-hidden="true" style={{ '--type-color': color }}>
          <span className={styles.previewTitle}>{name.trim() || 'Appointment type'}</span>
          <span className={styles.previewMeta}>{[formatTypeLength(length), previewPrice].filter(Boolean).join(' · ')}</span>
        </div>
        {!type && (
          <Field label="For" hint={settable.length < artists.length ? 'Artists who also work at another studio add their own in the Vanta app.' : undefined}>
            <Select value={owner} onChange={e => { setOwner(e.target.value); setBasis(null); }}>
              <option value={EVERYONE}>Everyone at the studio</option>
              {settable.map(a => <option key={artistKey(a)} value={artistKey(a)}>{a.name}</option>)}
            </Select>
          </Field>
        )}
        <Field label="Name" required>
          <Input value={name} onChange={e => setName(e.target.value)} placeholder={forStudio ? 'e.g. Consultation' : 'e.g. Small tattoo'} maxLength={60} autoFocus={!type} />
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
          <legend className="studio-field-label">Price</legend>
          <div className={styles.bases} role="radiogroup" aria-label="Priced by">
            {bases.map(b => (
              <button key={b.value || 'none'} type="button" role="radio" aria-checked={chosenBasis === b.value}
                className={styles.basis} onClick={() => setBasis(b.value)}>{b.label}</button>
            ))}
          </div>
          {chosenBasis !== 'fixed' && (
            <p className={styles.basisHint}>
              {chosenBasis === 'hourly' ? 'Each artist’s hourly rate × the booking’s length. Rates are set under Artist rates.'
                : chosenBasis ? `Each artist’s ${priceBasis(chosenBasis).label.toLowerCase()}, set under Artist rates.`
                : 'Enter the price on each booking.'}
            </p>
          )}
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
        </fieldset>
        {forStudio && (
          <fieldset className={styles.fieldset}>
            <legend className="studio-field-label">Who offers it</legend>
            {artists.some(a => !tattoos(a)) && artists.some(a => !pierces(a)) && (
              <div className={styles.bases}>
                <button type="button" className={styles.basis} onClick={() => tickOnly(() => true)}>Everyone</button>
                <button type="button" className={styles.basis} onClick={() => tickOnly(tattoos)}>Tattooers</button>
                <button type="button" className={styles.basis} onClick={() => tickOnly(pierces)}>Piercers</button>
              </div>
            )}
            <ul className={styles.list}>
              {artists.map(a => (
                <li key={artistKey(a)}>
                  <label className={styles.who}>
                    <input type="checkbox" checked={ticked.has(artistKey(a))} onChange={() => toggle(artistKey(a))} />
                    <Face artist={a} />
                    <span className={styles.whoName}>{a.name}</span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        )}
        {problem && <p role="alert" className="studio-field-error">{problem}</p>}
      </form>
    </Dialog>
  );
}

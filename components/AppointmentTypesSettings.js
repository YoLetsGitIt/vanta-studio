'use client';

// Settings → Appointment types, one list like Acuity: each row is something clients can
// book, with who offers it. Tap one to change it and tick who offers it. The list is in
// groups so it stays short: Shared (the studio's own, and types more than one artist
// offers) open at the top, then each artist's own folded under their name. A search box
// appears once there are more than 10, and opens the groups to show what matches.
//
// Underneath there are two kinds, and the editor shows which by how it's priced:
// - "Same for everyone": one of the studio's shared types (artist_id null). One price, a
//   set one or from each artist's rate. Unticked artists are "not offered by"; when the
//   ticks are exactly the tattoo artists or the piercers it's saved for that audience, so
//   new artists of that kind get it too.
// - "Each artist's own price": the same-named types on artists' own lists, shown as one
//   row. Each artist's list is used wherever they work, so the studio can only set the
//   types of an artist who works only here (studioSetsFor); others set theirs in the
//   Vanta app and are shown, not edited. Ticking an artist adds the type to their list.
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
const ALL = 'all';
const artistKey = artist => String(artist.artistId ?? artist.artist_id ?? artist.id);
const firstName = name => (name || 'This artist').split(' ')[0];
const initials = name => (name || '?').split(' ').map(part => part[0]).join('').slice(0, 2).toUpperCase();
const nameKey = name => String(name ?? '').trim().toLowerCase();
// Unknown counts as both, as on the server.
const tattoos = a => a.serviceType !== 'piercing';
const pierces = a => !a.serviceType || a.serviceType === 'piercing' || a.serviceType === 'both';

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

// The rows: shared types one each, then artists' own grouped by name.
// { key, shared?: type, members?: [{ artistId, type }], name, color, offeredBy: [ids] }
function groupTypes(active, artists) {
  const ids = artists.map(artistKey);
  const rows = [];
  for (const type of active.filter(t => !t.artist_id)) {
    const offeredBy = ids.filter(id => !(type.not_for ?? []).includes(id) && !(type.not_offered_by ?? []).includes(id));
    rows.push({ key: `shared:${type.id}`, shared: type, name: type.name, color: type.color, offeredBy });
  }
  const byName = new Map();
  for (const type of active.filter(t => t.artist_id && ids.includes(t.artist_id))) {
    const key = `own:${nameKey(type.name)}`;
    if (!byName.has(key)) {
      const row = { key, members: [], name: type.name, color: type.color, offeredBy: [] };
      byName.set(key, row);
      rows.push(row);
    }
    const row = byName.get(key);
    if (row.offeredBy.includes(type.artist_id)) continue; // one each
    row.members.push({ artistId: type.artist_id, type });
    row.offeredBy.push(type.artist_id);
  }
  return rows;
}

function typePriceLabel(type) {
  const basis = priceBasis(type.price_basis);
  if (basis) return basis.short;
  return type.price == null ? null : Number(type.price) === 0 ? 'Free' : formatMoney(type.price);
}

// "$300", "from $250" when artists differ, or null (quoted).
function groupPriceLabel(row) {
  if (row.shared) return typePriceLabel(row.shared);
  const prices = row.members.map(m => m.type.price).filter(p => p != null).map(Number);
  if (!prices.length) return null;
  const low = Math.min(...prices);
  const same = prices.length === row.members.length && prices.every(p => p === low);
  return same ? (low === 0 ? 'Free' : formatMoney(low)) : `from ${formatMoney(low)}`;
}

function groupLength(row) {
  const lengths = (row.shared ? [row.shared] : row.members.map(m => m.type)).map(t => t.duration_minutes);
  const low = Math.min(...lengths), high = Math.max(...lengths);
  return low === high ? formatTypeLength(low) : `${formatTypeLength(low)}–${formatTypeLength(high)}`;
}

function Faces({ ids, artists, max = 4 }) {
  const people = artists.filter(a => ids.includes(artistKey(a))); // always in the artists' order
  const shown = people.slice(0, max);
  return (
    <span className={styles.faces} role="img" aria-label={people.length ? `Offered by ${people.map(p => p.name).join(', ')}` : 'Not offered by anyone'}>
      {shown.map(p => p.profileImage
        ? <img key={artistKey(p)} src={p.profileImage} alt="" className={styles.face} />
        : <span key={artistKey(p)} className={styles.face}>{initials(p.name)}</span>)}
      {people.length > max && <span className={styles.face} data-more="">+{people.length - max}</span>}
      {!people.length && <span className={styles.nobody}>No one</span>}
    </span>
  );
}

export default function AppointmentTypesSettings({ styles: s }) {
  const { active, loading, error, studioSetsFor } = useAppointmentTypes();
  const artists = useStudioArtists();
  const [filter, setFilter] = useState(ALL);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(() => new Set()); // artists whose own types are shown
  const [editing, setEditing] = useState(null); // null | { row } | { row: null } (new)

  const rows = artists ? groupTypes(active, artists) : [];
  const q = query.trim().toLowerCase();
  const matching = rows.filter(row => (!q || row.name.toLowerCase().includes(q)) && (filter === ALL || row.offeredBy.includes(filter)));
  const ready = !loading && !error && artists;
  const usedColors = new Set(rows.map(row => row.color));
  const nextColor = TYPE_COLORS.find(c => !usedColors.has(c.value))?.value ?? TYPE_COLORS[0].value;
  // Search once the list is long; a search shows every match, folded groups too.
  const searchable = rows.length > 10;
  const toggleOpen = id => setOpen(cur => { const next = new Set(cur); if (next.has(id)) next.delete(id); else next.add(id); return next; });

  // All artists: Shared (the studio's own, and types more than one artist offers) open at
  // the top, then each artist's own types folded under their name.
  const sections = [];
  if (ready && filter === ALL) {
    const solo = row => !row.shared && row.offeredBy.length === 1;
    sections.push({ key: 'shared', title: 'Shared', rows: matching.filter(row => !solo(row)) });
    for (const a of artists) {
      const id = artistKey(a);
      const own = matching.filter(row => solo(row) && row.offeredBy[0] === id);
      if (own.length) sections.push({ key: id, artist: a, title: a.name, rows: own });
    }
  } else if (ready) {
    sections.push({ key: 'one', rows: matching });
  }

  const typeRow = (row, faces = true) => {
    const price = groupPriceLabel(row);
    return (
      <li key={row.key}>
        <button type="button" className={styles.row} onClick={() => setEditing({ row })}>
          <span className={styles.swatch} style={{ background: row.color }} aria-hidden="true" />
          <span className={styles.rowBody}>
            <span className={styles.rowText}>
              <span className={styles.rowName}>{row.name}</span>
              <span className={styles.rowMeta}>{[groupLength(row), price ?? 'Quoted'].join(' · ')}</span>
            </span>
            {faces && <Faces ids={row.offeredBy} artists={artists} />}
          </span>
          <svg className={styles.chevron} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
        </button>
      </li>
    );
  };
  const filteredName = firstName(artists?.find(a => artistKey(a) === filter)?.name);
  const emptyText = q ? `No types match “${query.trim()}”.`
    : filter !== ALL ? `${filteredName} doesn’t offer any yet.`
    : 'None yet. Add what clients can book, like a consultation or a small tattoo.';

  return (
    <>
    <section className="settings-span-12" style={s.card} aria-labelledby="appointment-types-title">
      <h2 id="appointment-types-title" style={s.visuallyHidden}>Appointment types</h2>
      <div className={styles.toolbar}>
        {searchable && (
          <Input type="search" className={styles.search} value={query} onChange={e => setQuery(e.target.value)} placeholder="Find a type" aria-label="Find a type" enterKeyHint="search" />
        )}
        {artists && artists.length > 1 && (
          <Select aria-label="Show types offered by" className={styles.filter} value={filter} onChange={e => setFilter(e.target.value)}>
            <option value={ALL}>All artists</option>
            {artists.map(a => <option key={artistKey(a)} value={artistKey(a)}>{a.name}</option>)}
          </Select>
        )}
        <Button size="sm" className={styles.add} onClick={() => setEditing({ row: null })}>Add type</Button>
      </div>

      {error && <p role="alert" style={s.errorText}>{error}</p>}
      {!ready && !error && (
        <div className={styles.list} role="status" aria-label="Loading appointment types">
          {[0, 1, 2].map(i => <div key={i} className={`skeleton ${styles.rowSkeleton}`} />)}
        </div>
      )}
      {ready && (matching.length === 0 ? <p className={styles.empty}>{emptyText}</p> : (
        <div className={styles.sections}>
          {sections.filter(sec => sec.rows.length > 0).map(sec => {
            if (!sec.artist) {
              return (
                <div key={sec.key} className={styles.group}>
                  {sec.title && <h3 className={styles.subTitle}>{sec.title}</h3>}
                  <ul className={styles.list} aria-label={sec.title ?? 'Appointment types'}>{sec.rows.map(row => typeRow(row))}</ul>
                </div>
              );
            }
            const isOpen = !!q || open.has(sec.key);
            const listId = `types-of-${sec.key}`;
            return (
              <div key={sec.key} className={styles.fold} data-open={isOpen ? '' : undefined}>
                <button type="button" className={styles.foldHead} aria-label={`${sec.title}, ${sec.rows.length} of their own`} aria-expanded={isOpen} aria-controls={listId} disabled={!!q} onClick={() => toggleOpen(sec.key)}>
                  {sec.artist.profileImage ? <img src={sec.artist.profileImage} alt="" className={styles.face} /> : <span className={styles.face} aria-hidden="true">{initials(sec.artist.name)}</span>}
                  <span className={styles.foldName}>{sec.title}</span>
                  <span className={styles.foldCount}>{sec.rows.length}</span>
                  <svg className={styles.foldChevron} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                </button>
                {isOpen && <ul id={listId} className={styles.list} aria-label={`${sec.title}’s own types`}>{sec.rows.map(row => typeRow(row, false))}</ul>}
              </div>
            );
          })}
        </div>
      ))}

      {editing && artists && (
        <TypeDialog row={editing.row} artists={artists} studioSetsFor={studioSetsFor} defaultColor={nextColor} onClose={() => setEditing(null)} />
      )}
    </section>
    <ArtistRatesSettings styles={s} />
    </>
  );
}

// A new shared type's likely rate from its length.
const basisForLength = minutes => (minutes >= 420 ? 'full_day' : minutes >= 210 ? 'half_day' : 'hourly');
const money = v => (String(v ?? '').trim() === '' ? null : Number(v));
const moneyText = v => (v != null ? String(v) : '');

function TypeDialog({ row, artists, studioSetsFor, defaultColor, onClose }) {
  const first = row?.shared ?? row?.members[0]?.type ?? null;
  // 'shared': same for everyone; 'own': each artist's own price.
  const [mode, setMode] = useState(row ? (row.shared ? 'shared' : 'own') : 'shared');
  const [name, setName] = useState(first?.name ?? '');
  const [hours, setHours] = useState(first ? Math.floor(first.duration_minutes / 60) : 1);
  const [minutes, setMinutes] = useState(first ? first.duration_minutes % 60 : 0);
  const [color, setColor] = useState(first?.color ?? defaultColor);
  // Shared: '' quoted, 'fixed' a set price, or one of the artist's rates. null: follow the length.
  const [basis, setBasis] = useState(row?.shared ? (row.shared.price_basis ?? (row.shared.price != null ? 'fixed' : '')) : null);
  const [price, setPrice] = useState(row?.shared?.price != null && !row.shared.price_basis ? String(row.shared.price) : '');
  const [deposit, setDeposit] = useState(moneyText(row?.shared?.deposit));
  // Who offers it. Shared: every artist ticked by default. Own: { id: { on, price, deposit } }.
  const [ticked, setTicked] = useState(() => new Set(row ? row.offeredBy : artists.map(artistKey)));
  const [own, setOwn] = useState(() => Object.fromEntries(artists.map(a => {
    const m = row?.members?.find(x => x.artistId === artistKey(a));
    return [artistKey(a), { on: !!m, price: moneyText(m?.type.price), deposit: moneyText(m?.type.deposit) }];
  })));
  const [saving, setSaving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [problem, setProblem] = useState('');

  const length = Number(hours) * 60 + Number(minutes);
  const chosenBasis = basis ?? basisForLength(length);
  const canSet = id => studioSetsFor.includes(id);
  const memberOf = id => row?.members?.find(m => m.artistId === id) ?? null;
  // Artists whose own lists the studio can change; the rest are only shown.
  const setHere = artists.filter(a => canSet(artistKey(a)));
  const removable = row && (row.shared || row.members.some(m => canSet(m.artistId)));

  const toggle = id => setTicked(cur => { const next = new Set(cur); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const setOwnField = (id, field, value) => setOwn(cur => ({ ...cur, [id]: { ...cur[id], [field]: value } }));
  const tickOnly = pick => setTicked(new Set(artists.filter(pick).map(artistKey)));

  // The audience the ticks describe: everyone, or exactly the tattoo artists or piercers.
  function audienceFor(set) {
    const same = pick => { const ids = artists.filter(pick).map(artistKey); return ids.length === set.size && ids.every(id => set.has(id)); };
    if (set.size === artists.length) return 'everyone';
    if (artists.some(a => !tattoos(a)) && same(tattoos)) return 'tattoo';
    if (artists.some(a => !pierces(a)) && same(pierces)) return 'piercing';
    return 'everyone';
  }

  async function saveShared(common) {
    if (chosenBasis === 'fixed' && !(price.trim() !== '' && Number(price) >= 0)) throw new Error('Enter the price, or choose another way to price it.');
    if (deposit.trim() !== '' && !(Number(deposit) >= 0)) throw new Error('The deposit must be a number.');
    const audience = audienceFor(ticked);
    const rate = chosenBasis && chosenBasis !== 'fixed' ? chosenBasis : null;
    const body = { ...common, deposit: money(deposit), price: chosenBasis === 'fixed' ? Number(price) : null, price_basis: rate, artist_id: null, audience };
    const saved = row ? await updateAppointmentType(row.shared.id, body) : await createAppointmentType(body);
    const id = saved?.id ?? row?.shared.id;
    const inAudience = a => audience === 'everyone' || (audience === 'tattoo' ? tattoos(a) : pierces(a));
    const wasOff = new Set(row?.shared.not_offered_by ?? []);
    for (const a of artists.filter(inAudience)) {
      const aid = artistKey(a), want = ticked.has(aid);
      if (want === !wasOff.has(aid)) continue;
      await setAppointmentTypeOffered(id, aid, want);
    }
  }

  async function saveOwn(common) {
    const chosen = setHere.filter(a => own[artistKey(a)].on);
    for (const a of chosen) {
      const v = own[artistKey(a)];
      if ([v.price, v.deposit].some(x => x.trim() !== '' && !(Number(x) >= 0))) throw new Error(`Check ${firstName(a.name)}’s price and deposit.`);
    }
    if (!row && !chosen.length) throw new Error('Tick at least one artist.');
    for (const a of setHere) {
      const aid = artistKey(a), v = own[aid], m = memberOf(aid);
      const body = { ...common, price: money(v.price), deposit: money(v.deposit), artist_id: aid };
      if (v.on && m) await updateAppointmentType(m.type.id, body);
      else if (v.on) await createAppointmentType(body);
      else if (m) { await deleteAppointmentType(m.type.id); appointmentTypeRemoved(m.type.id); }
    }
  }

  async function save(event) {
    event?.preventDefault();
    if (!name.trim()) { setProblem('Give it a name.'); return; }
    if (length < 15) { setProblem('Make it at least 15 minutes long.'); return; }
    setSaving(true); setProblem('');
    try {
      const common = { name: name.trim(), duration_minutes: length, color };
      if (mode === 'shared') await saveShared(common);
      else await saveOwn(common);
      await refreshAppointmentTypes();
      showFeedback(row ? 'Appointment type saved' : `${common.name} added`, 'success');
      onClose();
    } catch (e) {
      setProblem(e.message);
      refreshAppointmentTypes().catch(() => {});
    } finally { setSaving(false); }
  }

  async function remove() {
    setSaving(true);
    try {
      // Gone from the list at once, even if an earlier reload answers late.
      const ids = row.shared ? [row.shared.id] : row.members.filter(x => canSet(x.artistId)).map(m => m.type.id);
      for (const id of ids) { await deleteAppointmentType(id); appointmentTypeRemoved(id); }
      showFeedback(`${row.name} removed`, 'success');
      onClose();
    } catch (e) { showError(e); setSaving(false); }
  }

  if (confirmRemove) {
    const keep = row.members?.filter(m => !canSet(m.artistId)) ?? [];
    const keepNames = keep.map(m => firstName(artists.find(a => artistKey(a) === m.artistId)?.name)).join(' and ');
    return (
      <Dialog title={`Remove ${row.name}?`} onClose={() => setConfirmRemove(false)} maxWidth={440}
        description={`It won’t be offered for new bookings. Bookings that already have it keep it and its colour.${keep.length ? ` ${keepNames} keep${keep.length === 1 ? 's' : ''} theirs: they set their own in the Vanta app.` : ''}`}
        footer={<>
          <Button variant="secondary" onClick={() => setConfirmRemove(false)}>Keep it</Button>
          <Button variant="danger" onClick={remove} loading={saving} loadingLabel="Removing…">Remove</Button>
        </>}>
        {null}
      </Dialog>
    );
  }

  const sharedPriceText = chosenBasis === 'fixed' ? (Number(price) > 0 ? formatMoney(Number(price)) : null) : priceBasis(chosenBasis)?.short;
  return (
    <Dialog title={row ? 'Edit appointment type' : 'New appointment type'} onClose={onClose} maxWidth={560}
      footer={<>
        {removable && <Button variant="ghost" className={styles.removeBtn} onClick={() => setConfirmRemove(true)}>Remove</Button>}
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={save} loading={saving} loadingLabel="Saving…">{row ? 'Save' : 'Add type'}</Button>
      </>}>
      <form className={styles.form} onSubmit={save}>
        <div className={styles.preview} aria-hidden="true" style={{ '--type-color': color }}>
          <span className={styles.previewTitle}>{name.trim() || 'Appointment type'}</span>
          <span className={styles.previewMeta}>{[formatTypeLength(length), mode === 'shared' ? sharedPriceText : null].filter(Boolean).join(' · ')}</span>
        </div>
        <Field label="Name" required>
          <Input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Small tattoo" maxLength={60} autoFocus={!row} />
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
          {row ? (
            <p className={styles.basisHint}>{mode === 'shared' ? 'Same for everyone who offers it.' : 'Each artist has their own price.'}</p>
          ) : (
            <div className={styles.bases} role="radiogroup" aria-label="Price">
              {[{ value: 'shared', label: 'Same for everyone' }, { value: 'own', label: 'Each artist’s own' }].map(m => (
                <button key={m.value} type="button" role="radio" aria-checked={mode === m.value} className={styles.basis} onClick={() => setMode(m.value)}>{m.label}</button>
              ))}
            </div>
          )}
          {mode === 'shared' && (
            <>
              <div className={styles.bases} role="radiogroup" aria-label="Priced by">
                {[{ value: 'fixed', label: 'Set price' }, ...PRICE_BASES, { value: '', label: 'Quoted' }].map(b => (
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
            </>
          )}
        </fieldset>

        <fieldset className={styles.fieldset}>
          <legend className="studio-field-label">Who offers it</legend>
          {mode === 'shared' ? (
            <>
              {artists.some(a => !tattoos(a)) && artists.some(a => !pierces(a)) && (
                <div className={styles.bases}>
                  <button type="button" className={styles.basis} onClick={() => tickOnly(() => true)}>Everyone</button>
                  <button type="button" className={styles.basis} onClick={() => tickOnly(tattoos)}>Tattoo artists</button>
                  <button type="button" className={styles.basis} onClick={() => tickOnly(pierces)}>Piercers</button>
                </div>
              )}
              <ul className={styles.list}>
                {artists.map(a => {
                  const id = artistKey(a);
                  return (
                    <li key={id}>
                      <label className={styles.who}>
                        <input type="checkbox" checked={ticked.has(id)} onChange={() => toggle(id)} />
                        <ArtistName artist={a} />
                      </label>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <ul className={styles.list}>
              {artists.map(a => {
                const id = artistKey(a), v = own[id], m = memberOf(id);
                if (!canSet(id)) {
                  return (
                    <li key={id}>
                      <div className={styles.who} data-locked="">
                        <ArtistName artist={a} hint={m ? `Sets their own in the Vanta app · ${typePriceLabel(m.type) ?? 'Quoted'}` : 'Sets their own in the Vanta app'} />
                      </div>
                    </li>
                  );
                }
                return (
                  <li key={id}>
                    <div className={styles.whoOwn}>
                      <label className={styles.who}>
                        <input type="checkbox" checked={v.on} onChange={() => setOwnField(id, 'on', !v.on)} />
                        <ArtistName artist={a} />
                      </label>
                      {v.on && (
                        <div className={styles.moneyRow}>
                          <Field label="Price ($)">
                            <Input inputMode="decimal" value={v.price} onChange={e => setOwnField(id, 'price', e.target.value)} placeholder="Quoted" aria-label={`${a.name}’s price`} />
                          </Field>
                          <Field label="Deposit ($)">
                            <Input inputMode="decimal" value={v.deposit} onChange={e => setOwnField(id, 'deposit', e.target.value)} placeholder="None" aria-label={`${a.name}’s deposit`} />
                          </Field>
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {mode === 'own' && setHere.length < artists.length && (
            <p className={styles.basisHint}>Artists who also work at another studio keep one list in the Vanta app, so only they can change it.</p>
          )}
        </fieldset>
        {problem && <p role="alert" className="studio-field-error">{problem}</p>}
      </form>
    </Dialog>
  );
}

function ArtistName({ artist, hint }) {
  return (
    <>
      {artist.profileImage ? <img src={artist.profileImage} alt="" className={styles.face} /> : <span className={styles.face} aria-hidden="true">{initials(artist.name)}</span>}
      <span className={styles.rowText}>
        <span className={styles.whoName}>{artist.name}</span>
        {hint && <span className={styles.rowMeta}>{hint}</span>}
      </span>
    </>
  );
}

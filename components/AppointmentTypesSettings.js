'use client';

// Settings → Booking types. One rule: a type is either the studio's (for everyone
// it's ticked for, one price) or one artist's (their price).
//
//   Tattooers   "All tattooers": the studio's types for them, then a row per tattooer
//   Piercers    "All piercers": the same for piercers
// An artist who does both is in both. (Studio types saved before this for everyone,
// audience "everyone", show in both "All" rows.)
//
// Everything shows at a glance; tap a chip to change it, + to add. Tap an artist's name
// for their menu as clients see it when booking them, changed in place (ArtistMenu).
//
// An artist's own types are their one list, used at every studio they work at, so the
// studio sets them only for an artist who works only here (studioSetsFor); anyone else's
// are shown with "Set in the Vanta app". Ticking exactly the tattooers or the piercers on
// a studio type saves it for them, so new artists of that kind get it too. A search
// appears once there are more than 10 types and opens the artists with a match.
// Below: each artist's rates.
import { useEffect, useRef, useState } from 'react';
import Button from '@/components/ui/Button';
import Dialog from '@/components/ui/Dialog';
import Field, { Input, Select } from '@/components/ui/Field';
import { Switch } from '@/components/ui/DetailParts';
import {
  createAppointmentType, deleteAppointmentType, getStudioArtists,
  setAppointmentTypeOffered, updateAppointmentType,
} from '@/lib/api';
import { getCached, setCached } from '@/lib/cache';
import { PRICE_BASES, TYPE_COLORS, appointmentTypeRemoved, formatMoney, formatTypeLength, priceBasis, refreshAppointmentTypes, useAppointmentTypes, useArtistRates } from '@/lib/appointmentTypes';
import ArtistRatesSettings from '@/components/ArtistRatesSettings';
import { showError, showFeedback } from '@/lib/feedback';
import styles from './AppointmentTypesSettings.module.css';

const HOURS = Array.from({ length: 25 }, (_, h) => h);
const MINUTES = [0, 15, 30, 45];
// A studio type is for all tattooers or all piercers (or, from before, everyone).
const AUDIENCE_FOR = { tattoo: 'All tattooers', piercing: 'All piercers', everyone: 'Tattooers and piercers' };
const isAudience = v => v in AUDIENCE_FOR;
const artistKey = artist => String(artist.artistId ?? artist.artist_id ?? artist.id);
const firstName = name => (name || 'This artist').split(' ')[0];
const initials = name => (name || '?').split(' ').map(part => part[0]).join('').slice(0, 2).toUpperCase();
// Unknown counts as both, as on the server.
const tattoos = a => a.serviceType !== 'piercing';
const pierces = a => a.serviceType === 'piercing' || a.serviceType === 'both';
const inAudience = audience => a => audience === 'everyone' || (audience === 'tattoo' ? tattoos(a) : pierces(a));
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
  return type.price == null ? 'No price' : Number(type.price) === 0 ? 'Free' : formatMoney(type.price);
}
const typeMeta = type => [formatTypeLength(type.duration_minutes), typePriceLabel(type), type.deposit ? `${formatMoney(type.deposit)} deposit` : null].filter(Boolean).join(' · ');
// Who offers a studio type: the artists it's for, less any it's turned off for.
const offeredBy = (type, artists) => artists.map(artistKey).filter(id => !(type.not_for ?? []).includes(id) && !(type.not_offered_by ?? []).includes(id));

function Face({ artist }) {
  return artist.profileImage
    ? <img src={artist.profileImage} alt="" className={styles.face} />
    : <span className={styles.face} aria-hidden="true">{initials(artist.name)}</span>;
}

const chevronRight = <svg className={styles.chevron} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>;
const lockIcon = <svg className={styles.lock} width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>;
const shortPrice = type => typePriceLabel(type).replace(' rate', '');

// A type as a chip: colour, name, price. A button when it can be edited here.
function Chip({ type, onClick }) {
  const inner = <>
    <span className={styles.chipDot} style={{ background: type.color }} aria-hidden="true" />
    <span className={styles.chipName}>{type.name}</span>
    <span className={styles.chipPrice}>{shortPrice(type)}</span>
  </>;
  return onClick
    ? <button type="button" className={styles.chip} onClick={onClick} aria-label={`${type.name}, ${typeMeta(type)}`}>{inner}</button>
    : <span className={styles.chip} data-static="" aria-label={`${type.name}, ${typeMeta(type)}`}>{inner}</span>;
}

export default function AppointmentTypesSettings({ styles: s }) {
  const { active, loading, error, studioSetsFor } = useAppointmentTypes();
  const artists = useStudioArtists();
  const [query, setQuery] = useState('');
  const [menuOf, setMenuOf] = useState(null); // the artist whose menu is open
  // Opened from an artist's page (?artist=…): start on their menu.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('artist');
    if (id) setMenuOf(id);
  }, []);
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
  const menuArtist = menuOf && artists?.find(a => artistKey(a) === menuOf);

  const artistRow = (a, section) => {
    const id = artistKey(a), sets = canSet(id), own = ownOf(id).filter(matches);
    if (q && !own.length) return null;
    const also = a.serviceType === 'both' ? (section === 'tattoo' ? 'Also pierces' : 'Also tattoos') : null;
    return (
      <li key={`${section}-${id}`} className={styles.artistRow}>
        <button type="button" className={styles.artistName} onClick={() => setMenuOf(id)} aria-label={`Open ${a.name}’s menu`}>
          <Face artist={a} />
          <span className={styles.rowText}>
            <span className={styles.foldName}>{a.name}{!sets && lockIcon}</span>
            <span className={styles.rowMeta}>{[also, sets ? null : 'Set in the Vanta app'].filter(Boolean).join(' · ') || plural(ownOf(id).length, 'type')}</span>
          </span>
          {chevronRight}
        </button>
        <div className={styles.chips} aria-label={`${a.name}’s types${a.serviceType === 'both' && section === 'piercing' ? ' (piercers)' : ''}`} role="group">
          {own.map(t => <Chip key={t.id} type={t} onClick={sets ? () => setEditing({ type: t }) : null} />)}
          {!own.length && <span className={styles.chipNone}>No types of their own yet</span>}
          {sets && !q && <button type="button" className={styles.chipAdd} onClick={() => setEditing({ for: id })} aria-label={`Add a type for ${a.name}`}>+</button>}
        </div>
      </li>
    );
  };

  // Each section: the studio's types for that kind ("All tattooers"), then its artists.
  const sections = ['tattoo', 'piercing'].map(kind => {
    const list = (artists ?? []).filter(kind === 'tattoo' ? tattoos : pierces);
    const all = studioTypes.filter(t => (t.audience ?? 'everyone') === kind || (t.audience ?? 'everyone') === 'everyone');
    return {
      kind, title: kind === 'tattoo' ? 'Tattooers' : 'Piercers', label: AUDIENCE_FOR[kind], hasArtists: list.length > 0,
      // A section shows when it has artists, or types just for that kind.
      all: all.filter(matches), allCount: all.filter(t => t.audience === kind).length,
      rows: list.map(a => artistRow(a, kind)).filter(Boolean),
    };
  }).filter(sec => (sec.hasArtists || sec.allCount) && (!q || sec.all.length || sec.rows.length));
  const nothing = q && !sections.length;

  return (
    <>
    <section className="settings-span-12" style={s.card} aria-labelledby="appointment-types-title">
      <h2 id="appointment-types-title" style={s.visuallyHidden}>Booking types</h2>
      {error && <p role="alert" style={s.errorText}>{error}</p>}
      {!ready && !error && (
        <div className={styles.list} role="status" aria-label="Loading booking types">
          {[0, 1, 2].map(i => <div key={i} className={`skeleton ${styles.rowSkeleton}`} />)}
        </div>
      )}

      {ready && menuArtist && (
        <ArtistMenu artist={menuArtist} own={ownOf(menuOf)} studioTypes={studioTypes.filter(t => !(t.not_for ?? []).includes(menuOf))}
          sets={canSet(menuOf)} defaultColor={nextColor} onBack={() => setMenuOf(null)} />
      )}

      {ready && !menuArtist && <>
        {searchable && (
          <div className={styles.toolbar}>
            <Input type="search" className={styles.search} value={query} onChange={e => setQuery(e.target.value)} placeholder="Find a type" aria-label="Find a type" enterKeyHint="search" />
          </div>
        )}
        {nothing ? <p className={styles.empty}>No types match “{query.trim()}”.</p> : (
          <div className={styles.sections}>
            {sections.map(sec => (
              <div key={sec.kind} className={styles.group}>
                <div className={styles.sectionHead}>
                  <h3 className={styles.subTitle}>{sec.title}</h3>
                  {!q && sec === sections[0] && <p className={styles.sectionHint}>Tap a name to see what clients see.</p>}
                </div>
                <ul className={styles.artistRows} aria-label={sec.title}>
                  {(!q || sec.all.length > 0) && (
                    <li className={styles.artistRow} data-all="">
                      <span className={styles.allName}>{sec.label}</span>
                      <div className={styles.chips} role="group" aria-label={sec.label}>
                        {sec.all.map(t => <Chip key={t.id} type={t} onClick={() => setEditing({ type: t })} />)}
                        {!sec.all.length && <span className={styles.chipNone}>{sec.kind === 'tattoo' ? 'None yet, like a consultation' : 'None yet, like a jewellery change'}</span>}
                        {!q && <button type="button" className={styles.chipAdd} onClick={() => setEditing({ for: sec.kind })} aria-label={`Add a type for ${sec.label.toLowerCase()}`}>+</button>}
                      </div>
                    </li>
                  )}
                  {sec.rows}
                </ul>
              </div>
            ))}
          </div>
        )}
      </>}

      {editing && artists && (
        <TypeDialog type={editing.type ?? null} forId={editing.type ? (editing.type.artist_id ?? editing.type.audience ?? 'everyone') : editing.for}
          artists={artists} studioSetsFor={studioSetsFor} defaultColor={nextColor} onClose={() => setEditing(null)} />
      )}
    </section>
    <ArtistRatesSettings styles={s} />
    </>
  );
}

// One artist's menu as clients see it when booking them: their own types, then the
// studio's. Tap one of theirs to change it right there; the studio's can be turned off
// for them. Read-only for an artist who sets their own in the Vanta app.
function ArtistMenu({ artist, own, studioTypes, sets, defaultColor, onBack }) {
  const id = artistKey(artist);
  const [open, setOpen] = useState(null); // a type's id, 'new', or null
  const [toggling, setToggling] = useState(null);
  const backRef = useRef(null);
  useEffect(() => { backRef.current?.focus(); }, []);

  async function setOffered(type, offered) {
    setToggling(type.id);
    try {
      await setAppointmentTypeOffered(type.id, id, offered);
      await refreshAppointmentTypes();
    } catch (e) { showError(e); }
    finally { setToggling(null); }
  }

  const card = type => (
    <span className={styles.menuCardBody}>
      <span className={styles.menuName}>{type.name}</span>
      <span className={styles.rowMeta}>{[formatTypeLength(type.duration_minutes), type.deposit ? `${formatMoney(type.deposit)} deposit` : null].filter(Boolean).join(' · ')}</span>
    </span>
  );

  return (
    <div className={styles.menu}>
      <button ref={backRef} type="button" className={styles.back} onClick={onBack}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
        All artists
      </button>
      <div className={styles.menuHead}>
        <Face artist={artist} />
        <div className={styles.rowText}>
          <h3 className={styles.menuTitle}>{artist.name}</h3>
          <p className={styles.sectionHint}>{sets ? `What clients see when they book ${firstName(artist.name)}. Tap anything to change it.` : `What clients see when they book ${firstName(artist.name)}. ${firstName(artist.name)} also works at another studio, so they set their own types in the Vanta app.`}</p>
        </div>
      </div>

      <div className={styles.group}>
        <h4 className={styles.subTitle}>{firstName(artist.name)}’s types</h4>
        <ul className={styles.menuList} aria-label={`${artist.name}’s types`}>
          {own.map(t => (
            <li key={t.id} className={styles.menuItem} style={{ '--type-color': t.color }}>
              {open === t.id ? (
                <InlineTypeEditor type={t} artistId={id} defaultColor={defaultColor} onDone={() => setOpen(null)} />
              ) : sets ? (
                <button type="button" className={styles.menuCard} onClick={() => setOpen(t.id)} aria-label={`Change ${t.name}`}>
                  {card(t)}
                  <span className={styles.menuPrice}>{typePriceLabel(t)}</span>
                </button>
              ) : (
                <div className={styles.menuCard} data-static="">{card(t)}<span className={styles.menuPrice}>{typePriceLabel(t)}</span></div>
              )}
            </li>
          ))}
          {sets && (open === 'new' ? (
            <li className={styles.menuItem} style={{ '--type-color': defaultColor }}>
              <InlineTypeEditor type={null} artistId={id} defaultColor={defaultColor} onDone={() => setOpen(null)} />
            </li>
          ) : (
            <li><button type="button" className={styles.addFor} onClick={() => setOpen('new')}>+ Add a type for {firstName(artist.name)}</button></li>
          ))}
          {!sets && !own.length && <li className={styles.chipNone}>None yet.</li>}
        </ul>
      </div>

      {studioTypes.length > 0 && (
        <div className={styles.group}>
          <h4 className={styles.subTitle}>From the studio</h4>
          <ul className={styles.menuList} aria-label="From the studio">
            {studioTypes.map(t => {
              const on = !(t.not_offered_by ?? []).includes(id);
              return (
                <li key={t.id} className={styles.menuItem} style={{ '--type-color': t.color }} data-off={on ? undefined : ''}>
                  <label className={styles.menuCard}>
                    {card(t)}
                    <span className={styles.menuPrice}>{typePriceLabel(t)}</span>
                    <Switch aria-label={`${firstName(artist.name)} offers ${t.name}`} checked={on} disabled={toggling === t.id} onChange={next => setOffered(t, next)} />
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

// Changing one of an artist's types where it sits on their menu.
function InlineTypeEditor({ type, artistId, defaultColor, onDone }) {
  const [name, setName] = useState(type?.name ?? '');
  const [hours, setHours] = useState(type ? Math.floor(type.duration_minutes / 60) : 1);
  const [minutes, setMinutes] = useState(type ? type.duration_minutes % 60 : 0);
  const [color, setColor] = useState(type?.color ?? defaultColor);
  const [price, setPrice] = useState(type?.price != null ? String(type.price) : '');
  const [deposit, setDeposit] = useState(moneyText(type?.deposit));
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const [confirming, setConfirming] = useState(false);
  const length = Number(hours) * 60 + Number(minutes);
  const hourly = useHourlyPrice(artistId, type, length, setPrice);

  async function save(event) {
    event?.preventDefault();
    if (!name.trim()) { setProblem('Give it a name.'); return; }
    if (length < 15) { setProblem('Make it at least 15 minutes long.'); return; }
    if (!(price.trim() !== '' && Number(price) >= 0)) { setProblem('Enter the price.'); return; }
    if (deposit.trim() !== '' && !(Number(deposit) >= 0)) { setProblem('The deposit must be a number.'); return; }
    setSaving(true); setProblem('');
    try {
      const body = { name: name.trim(), duration_minutes: length, color, price: money(price), deposit: money(deposit), price_basis: null, artist_id: artistId };
      if (type) await updateAppointmentType(type.id, body);
      else await createAppointmentType(body);
      await refreshAppointmentTypes();
      showFeedback(type ? 'Booking type saved' : `${body.name} added`, 'success');
      onDone();
    } catch (e) { setProblem(e.message); }
    finally { setSaving(false); }
  }

  async function remove() {
    setSaving(true);
    try {
      await deleteAppointmentType(type.id);
      appointmentTypeRemoved(type.id);
      showFeedback(`${type.name} removed`, 'success');
      onDone();
    } catch (e) { showError(e); setSaving(false); }
  }

  return (
    <form className={styles.inline} onSubmit={save} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onDone(); } }} style={{ '--type-color': color }} aria-label={type ? `Change ${type.name}` : 'New type'}>
      <Input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Small tattoo" maxLength={60} autoFocus aria-label="Name" className={styles.inlineName} />
      <div className={styles.inlineGrid}>
        <label className={styles.inlineField}><span>Hours</span>
          <Select value={hours} onChange={e => setHours(Number(e.target.value))}>
            {HOURS.map(h => <option key={h} value={h}>{h} h</option>)}
          </Select>
        </label>
        <label className={styles.inlineField}><span>Minutes</span>
          <Select value={minutes} onChange={e => setMinutes(Number(e.target.value))}>
            {MINUTES.map(m => <option key={m} value={m}>{m} min</option>)}
          </Select>
        </label>
        <label className={styles.inlineField}><span>Price ($)</span>
          <Input inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} placeholder="0" />
          {showsHourly(hourly, price, length) && <small className={styles.inlineHint}>{hourlyHint(hourly, length)}</small>}
        </label>
        <label className={styles.inlineField}><span>Deposit ($)</span>
          <Input inputMode="decimal" value={deposit} onChange={e => setDeposit(e.target.value)} placeholder="None" />
        </label>
      </div>
      <div className={styles.colors} role="radiogroup" aria-label="Colour">
        {TYPE_COLORS.map(c => (
          <button key={c.value} type="button" role="radio" aria-checked={color === c.value} aria-label={c.name} title={c.name}
            className={styles.color} style={{ '--swatch': c.value }} onClick={() => setColor(c.value)} />
        ))}
      </div>
      {problem && <p role="alert" className="studio-field-error">{problem}</p>}
      <div className={styles.inlineActions}>
        {type && (confirming
          ? <Button size="sm" variant="danger" onClick={remove} loading={saving} loadingLabel="Removing…">Remove from their list</Button>
          : <Button size="sm" variant="ghost" className={styles.removeBtn} onClick={() => setConfirming(true)}>Remove</Button>)}
        <Button size="sm" variant="secondary" onClick={onDone}>Cancel</Button>
        <Button size="sm" type="submit" loading={saving && !confirming} loadingLabel="Saving…">{type ? 'Save' : 'Add'}</Button>
      </div>
    </form>
  );
}

// A new studio type's likely rate from its length.
const basisForLength = minutes => (minutes >= 420 ? 'full_day' : minutes >= 210 ? 'half_day' : 'hourly');
const money = v => (String(v ?? '').trim() === '' ? null : Number(v));
const moneyText = v => (v != null ? String(v) : '');

// An artist's type priced from their hourly rate: the price follows the length when the
// length changes (and starts there for a new type), and can still be typed over.
function useHourlyPrice(artistId, type, length, setPrice) {
  const { byArtist } = useArtistRates();
  const hourly = artistId ? Number(byArtist[artistId]?.hourly_rate) || null : null;
  const priceFor = minutes => String(Math.round(hourly * minutes / 60 * 100) / 100);
  // A saved type keeps its price until the length changes; a new one also follows the artist.
  const last = useRef(type ? `${length}` : null);
  useEffect(() => {
    if (!hourly) return;
    const key = type ? `${length}` : `${artistId}:${length}`;
    if (last.current === key) return;
    last.current = key;
    setPrice(priceFor(length));
  }, [hourly, length, artistId]); // eslint-disable-line react-hooks/exhaustive-deps
  return hourly;
}
// The rate sum shows while the price is the one it gives: typing over it hides the sum,
// and changing the length puts both back.
const showsHourly = (hourly, price, length) => !!hourly && price.trim() !== '' && Number(price) === Math.round(hourly * length / 60 * 100) / 100;
const hourlyHint = (hourly, length) => `${formatMoney(hourly)}/h × ${formatTypeLength(length)}`;

// A studio type (forId 'tattoo' / 'piercing', or 'everyone' from before) or one artist's.
// "For" picks which; a studio type can move between tattooers and piercers.
function TypeDialog({ type, forId, artists, studioSetsFor, defaultColor, onClose }) {
  const [owner, setOwner] = useState(forId);
  const [name, setName] = useState(type?.name ?? '');
  const [hours, setHours] = useState(type ? Math.floor(type.duration_minutes / 60) : 1);
  const [minutes, setMinutes] = useState(type ? type.duration_minutes % 60 : 0);
  const [color, setColor] = useState(type?.color ?? defaultColor);
  // 'fixed' a set price, or one of the artist's rates (studio types only).
  // null: a new studio type follows its length; an artist's is a set price.
  const [basis, setBasis] = useState(type ? (type.price_basis ?? 'fixed') : null);
  const [price, setPrice] = useState(type?.price != null && !type?.price_basis ? String(type.price) : '');
  const [deposit, setDeposit] = useState(moneyText(type?.deposit));
  const [ticked, setTicked] = useState(() => new Set(type ? offeredBy(type, artists) : artists.filter(isAudience(forId) ? inAudience(forId) : () => false).map(artistKey)));
  const [saving, setSaving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [problem, setProblem] = useState('');

  const forStudio = isAudience(owner);
  const eligible = forStudio ? artists.filter(inAudience(owner)) : [];
  const artist = forStudio ? null : artists.find(a => artistKey(a) === owner) ?? null;
  const length = Number(hours) * 60 + Number(minutes);
  const chosenBasis = basis ?? (forStudio ? basisForLength(length) : 'fixed');
  const settable = artists.filter(a => studioSetsFor.includes(artistKey(a)));
  const bases = [{ value: 'fixed', label: 'Set price' }, ...(forStudio ? PRICE_BASES : [])];
  const hourly = useHourlyPrice(forStudio ? null : owner, type, length, setPrice);
  const toggle = id => setTicked(cur => { const next = new Set(cur); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  // Choosing who it's for: a studio type ticks everyone in that group to start.
  function chooseFor(value) {
    setOwner(value);
    if (!type) setBasis(null);
    if (isAudience(value)) setTicked(new Set(artists.filter(inAudience(value)).map(artistKey)));
  }

  async function save(event) {
    event?.preventDefault();
    if (!name.trim()) { setProblem('Give it a name.'); return; }
    if (length < 15) { setProblem('Make it at least 15 minutes long.'); return; }
    if (chosenBasis === 'fixed' && !(price.trim() !== '' && Number(price) >= 0)) { setProblem('Enter the price, or choose another way to price it.'); return; }
    if (deposit.trim() !== '' && !(Number(deposit) >= 0)) { setProblem('The deposit must be a number.'); return; }
    if (forStudio && eligible.length && !eligible.some(a => ticked.has(artistKey(a)))) { setProblem('Tick at least one artist.'); return; }
    setSaving(true); setProblem('');
    try {
      const rate = forStudio && chosenBasis && chosenBasis !== 'fixed' ? chosenBasis : null;
      const body = {
        name: name.trim(), duration_minutes: length, color, deposit: money(deposit),
        price: chosenBasis === 'fixed' ? Number(price) : null, price_basis: rate,
      };
      if (forStudio) {
        const audience = owner;
        const saved = type ? await updateAppointmentType(type.id, { ...body, artist_id: null, audience }) : await createAppointmentType({ ...body, artist_id: null, audience });
        const id = saved?.id ?? type?.id;
        const wasOff = new Set(type?.not_offered_by ?? []);
        for (const a of eligible) {
          const aid = artistKey(a), want = ticked.has(aid);
          if (want !== !wasOff.has(aid)) await setAppointmentTypeOffered(id, aid, want);
        }
      } else {
        const own = { ...body, artist_id: owner };
        if (type) await updateAppointmentType(type.id, own);
        else await createAppointmentType(own);
      }
      await refreshAppointmentTypes();
      showFeedback(type ? 'Booking type saved' : `${body.name} added`, 'success');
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
    <Dialog title={type ? 'Edit booking type' : 'New booking type'} onClose={onClose} maxWidth={520}
      description={type && artist ? `${artist.name}’s, also in the Vanta app` : undefined}
      footer={<>
        {type && <Button variant="ghost" className={styles.removeBtn} onClick={() => setConfirmRemove(true)}>Remove</Button>}
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={save} loading={saving} loadingLabel="Saving…">{type ? 'Save' : 'Add type'}</Button>
      </>}>
      <form className={styles.form} onSubmit={save}>
        <div className={styles.preview} aria-hidden="true" style={{ '--type-color': color }}>
          <span className={styles.previewTitle}>{name.trim() || 'Booking type'}</span>
          <span className={styles.previewMeta}>{[formatTypeLength(length), previewPrice].filter(Boolean).join(' · ')}</span>
        </div>
        {(!type || forStudio) && (
          <Field label="For" hint={!type && settable.length < artists.length ? 'Artists who also work at another studio add their own in the Vanta app.' : undefined}>
            <Select value={owner} onChange={e => chooseFor(e.target.value)}>
              <option value="tattoo">{AUDIENCE_FOR.tattoo}</option>
              <option value="piercing">{AUDIENCE_FOR.piercing}</option>
              {forId === 'everyone' && <option value="everyone">{AUDIENCE_FOR.everyone}</option>}
              {!type && settable.map(a => <option key={artistKey(a)} value={artistKey(a)}>{a.name}</option>)}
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
          {bases.length > 1 && (
            <div className={styles.bases} role="radiogroup" aria-label="Priced by">
              {bases.map(b => (
                <button key={b.value} type="button" role="radio" aria-checked={chosenBasis === b.value}
                  className={styles.basis} onClick={() => setBasis(b.value)}>{b.label}</button>
              ))}
            </div>
          )}
          {chosenBasis !== 'fixed' && (
            <p className={styles.basisHint}>
              {chosenBasis === 'hourly' ? 'Each artist’s hourly rate × the booking’s length. Rates are set under Artist rates.'
                : `Each artist’s ${priceBasis(chosenBasis).label.toLowerCase()}, set under Artist rates.`}
            </p>
          )}
          <div className={styles.moneyRow}>
            {chosenBasis === 'fixed' && (
              <Field label="Price ($)" hint={showsHourly(hourly, price, length) ? hourlyHint(hourly, length) : undefined}>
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
            {eligible.length === 0 ? <p className={styles.basisHint}>No {owner === 'piercing' ? 'piercers' : 'tattooers'} at your studio yet. New ones get it.</p> : (
            <ul className={styles.list}>
              {eligible.map(a => (
                <li key={artistKey(a)}>
                  <label className={styles.who}>
                    <input type="checkbox" checked={ticked.has(artistKey(a))} onChange={() => toggle(artistKey(a))} />
                    <Face artist={a} />
                    <span className={styles.whoName}>{a.name}</span>
                  </label>
                </li>
              ))}
            </ul>
            )}
          </fieldset>
        )}
        {problem && <p role="alert" className="studio-field-error">{problem}</p>}
      </form>
    </Dialog>
  );
}

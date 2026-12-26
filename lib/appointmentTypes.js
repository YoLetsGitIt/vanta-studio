'use client';

// The studio's appointment types ("Full day", 8 h, purple). Loaded once per visit and
// shared; anything that changes them calls refreshAppointmentTypes(). Most belong to one
// artist (artist_id); the rest are shared, by everyone or by everyone who tattoos or
// pierces (audience; not_for lists the artists it isn't for), and can be turned off for
// one artist (not_offered_by). Pickers show offeredBy(types, artist).
import { useEffect, useState } from 'react';
import { listAppointmentTypes, listArtistRates } from './api';
import { hasArtist } from './format';

// Colours a type can have: distinct from each other and readable in light and dark.
export const TYPE_COLORS = [
  { value: '#8b5cf6', name: 'Violet' },
  { value: '#3b82f6', name: 'Blue' },
  { value: '#06b6d4', name: 'Cyan' },
  { value: '#10b981', name: 'Green' },
  { value: '#84cc16', name: 'Lime' },
  { value: '#eab308', name: 'Yellow' },
  { value: '#f97316', name: 'Orange' },
  { value: '#ef4444', name: 'Red' },
  { value: '#ec4899', name: 'Pink' },
  { value: '#64748b', name: 'Slate' },
];

// Bookings without a type.
export const UNTYPED_COLOR = '#9a958d';

const CHANGED = 'vanta:appointment-types-changed';
// One list for the page, kept on the window so it stays the same one if this file is
// hot-reloaded while developing. latest: the newest load, whose answer is the one kept (a
// slow earlier one answering late must not bring back what has since changed).
const store = typeof window === 'undefined' ? {} : (window.__vantaAppointmentTypes ??= { saved: null, request: null, latest: 0 });

function load(force = false) {
  if (!store.request || force) {
    const turn = (store.latest += 1);
    store.request = listAppointmentTypes()
      .then(d => {
        if (turn === store.latest) { store.saved = d.types ?? []; store.setsFor = d.studio_sets_for ?? []; }
        return store.saved;
      })
      .catch(error => { if (turn === store.latest) store.request = null; throw error; });
  }
  return store.request;
}

const announce = () => window.dispatchEvent(new Event(CHANGED));

export function refreshAppointmentTypes() {
  return load(true).then(types => { announce(); return types; });
}

// The server has removed a type: take it off the list now. Any load already on its way
// may have been read before that, so a fresh one replaces it; if that fails, this stands.
export function appointmentTypeRemoved(id) {
  if (store.saved) store.saved = store.saved.map(type => (type.id === id ? { ...type, archived: true } : type));
  announce();
  return refreshAppointmentTypes().catch(() => {});
}

// { types (all, archived too), active (for pickers), byId, studioSetsFor (artists who work
// only at this studio, whose types it sets), loading, error }
export function useAppointmentTypes() {
  const [types, setTypes] = useState(store.saved ?? null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    const update = () => { if (live && store.saved) { setTypes(store.saved); setError(''); } };
    load().then(update).catch(e => { if (live) setError(e.message); });
    window.addEventListener(CHANGED, update);
    return () => { live = false; window.removeEventListener(CHANGED, update); };
  }, []);
  const list = types ?? [];
  return {
    types: list,
    active: list.filter(type => !type.archived),
    byId: Object.fromEntries(list.map(type => [type.id, type])),
    studioSetsFor: store.setsFor ?? [],
    loading: types === null && !error,
    error,
  };
}

// A booking's kind for offeredBy: a piercing, or a tattoo (the app's sizes, or 'tattoo').
// Anything else (like a touch-up, also the server's fallback) could be either.
// session_type is 'tattoo' or 'piercing'; the old size buckets (small, medium, large,
// touch_up, retouch) are retired and read as a tattoo. Empty means not known.
const TATTOO_SESSIONS = new Set(['tattoo', 'small', 'medium', 'large', 'touch_up', 'retouch']);
// What a booking is, in words: 'Piercing' or 'Tattoo' (never an old size like 'Small').
export const sessionKindLabel = sessionType => (String(sessionType ?? '').toLowerCase() === 'piercing' ? 'Piercing' : 'Tattoo');
// Only when it isn't the usual: 'Piercing', else nothing (lists where every row is a tattoo).
export const piercingLabel = sessionType => (String(sessionType ?? '').toLowerCase() === 'piercing' ? 'Piercing' : null);
export const bookingKind = booking => (booking?.session_type === 'piercing' ? 'piercing' : TATTOO_SESSIONS.has(booking?.session_type) ? 'tattoo' : null);

// Who a shared type is for.
export const AUDIENCES = [
  { value: 'everyone', label: 'All artists' },
  { value: 'tattoo', label: 'All tattoo artists' },
  { value: 'piercing', label: 'All piercers' },
];

// The types an artist offers: their own, and the shared ones that are for them and not
// turned off. With no artist chosen yet, only the shared ones. (Same rule as the server.)
// kind ('tattoo' or 'piercing', when the booking is one) leaves out the other's types.
export function offeredBy(types, artistId, kind = null) {
  const artist = hasArtist(artistId) ? String(artistId) : null;
  return types.filter(type => (type.artist_id ? artist !== null && type.artist_id === artist : true)
    && !(artist && [...(type.not_offered_by ?? []), ...(type.not_for ?? [])].includes(artist))
    && (!kind || !type.audience || type.audience === 'everyone' || type.audience === kind));
}

// "8 h", "1 h 30 min", "45 min"
export function formatTypeLength(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? `${h} h` : null, m ? `${m} min` : null].filter(Boolean).join(' ') || '0 min';
}

export function formatMoney(n) {
  return `$${Number(n).toLocaleString('en-AU', { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
}

// How a schedule entry is drawn: its appointment type's colour and name, or a neutral
// grey with its source (Studio / Walk-in / Personal…) when it has no type.
// border and dot are hex so callers can add an alpha suffix.
const SOURCE_LABELS = { studio: 'Studio', walkin: 'Walk-in', personal: 'Artist’s own', app: 'Vanta app', import: 'Imported', web: 'Artist’s own', manual: 'Artist’s own' };
export function entryStyle(entry, typesById) {
  const type = entry?.appointmentTypeId ? typesById?.[entry.appointmentTypeId] : null;
  const color = type?.color ?? UNTYPED_COLOR;
  return {
    border: color,
    dot: color,
    bg: `color-mix(in srgb, ${color} ${type ? 14 : 9}%, transparent)`,
    // A type's name, or else the source when it's unusual (no "Studio" on every block).
    tag: type?.name ?? (String(entry?.source ?? '').toLowerCase() === 'studio' ? null : SOURCE_LABELS[String(entry?.source ?? '').toLowerCase()] ?? null),
    tagColor: type ? color : 'var(--text-muted)',
    typed: Boolean(type),
  };
}

// How a type is priced: from one of the assigned artist's rates.
export const PRICE_BASES = [
  { value: 'hourly', label: 'Hourly rate', short: 'Hourly rate', field: 'hourly_rate' },
  { value: 'half_day', label: 'Half-day rate', short: 'Half-day rate', field: 'half_day_rate' },
  { value: 'full_day', label: 'Full-day rate', short: 'Full-day rate', field: 'full_day_rate' },
];
export const priceBasis = value => PRICE_BASES.find(b => b.value === value) ?? null;

// The price of a booking of this type with this artist, or null when the type isn't
// priced by a rate or the artist hasn't set that rate. Hourly uses the booking's length.
export function priceFor(type, rates, minutes) {
  const basis = priceBasis(type?.price_basis);
  const rate = basis ? rates?.[basis.field] : null;
  if (rate == null) return null;
  if (basis.value !== 'hourly') return rate;
  return Math.round(rate * ((minutes || type.duration_minutes) / 60) * 100) / 100;
}

// Every artist's rates at the studio, keyed by artist id. Shared like the types.
const RATES_CHANGED = 'vanta:artist-rates-changed';
let savedRates = null;
let ratesRequest = null;
function loadRates(force = false) {
  if (!ratesRequest || force) {
    ratesRequest = listArtistRates()
      .then(d => { savedRates = Object.fromEntries((d.rates ?? []).map(r => [r.artist_id, r])); return savedRates; })
      .catch(error => { ratesRequest = null; throw error; });
  }
  return ratesRequest;
}
export function refreshArtistRates() {
  return loadRates(true).then(rates => { window.dispatchEvent(new Event(RATES_CHANGED)); return rates; });
}
export function useArtistRates() {
  const [rates, setRates] = useState(savedRates);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    const update = () => { if (live) setRates(savedRates); };
    loadRates().then(update).catch(e => { if (live) setError(e.message); });
    window.addEventListener(RATES_CHANGED, update);
    return () => { live = false; window.removeEventListener(RATES_CHANGED, update); };
  }, []);
  return { byArtist: rates ?? {}, list: Object.values(rates ?? {}), loading: rates === null && !error, error };
}

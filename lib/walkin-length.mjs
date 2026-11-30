// A walk-in's length isn't known until the artist finishes: it's saved with a default hour
// and lengthOpen. The calendars draw it open-ended instead of as that hour. Pure; tested.

export const TAIL_MINS = 45; // how far the block fades out past now
const WAITING_MINS = 30; // a waiting walk-in is a short chip at when it arrived
const MIN_SOLID = 30; // room for the name and label on one that has only just started
const FORGOTTEN_MINS = 12 * 60;

const dayOf = d => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

export function elapsedLabel(mins) {
  const h = Math.floor(mins / 60), m = mins % 60;
  return [h ? `${h} h` : null, m || !h ? `${m} min` : null].filter(Boolean).join(' ');
}

// null for a booking whose length is known. kind:
//  waiting    arrived, waiting for the artist (starts by itself when they're free)
//  running    in progress: grows to now and fades out
//  unrecorded finished, but nobody said how long it took
//  finalise   never finished: from another day, or over 12 hours ago
export function walkInLength(entry, now = Date.now()) {
  if (!entry?.lengthOpen || !entry.chosenTime) return null;
  const start = new Date(entry.chosenTime), at = new Date(now);
  if (entry.status === 'completed') return { kind: 'unrecorded', label: 'Length not recorded' };
  if (entry.status !== 'confirmed') return null;
  const mins = Math.max(0, Math.floor((at - start) / 60000));
  if (dayOf(start) !== dayOf(at) || mins >= FORGOTTEN_MINS) return { kind: 'finalise', label: 'Needs finalising' };
  if (entry.waiting) return { kind: 'waiting', mins, since: 'Arrived', label: `Waiting ${elapsedLabel(mins)}` };
  return { kind: 'running', mins, since: 'Since', label: `${elapsedLabel(mins)} so far` };
}

// The entry as the calendars draw it: durationMins up to now plus the fading tail (never
// past midnight), and walkIn saying why. Other bookings come back unchanged.
export function withWalkInLength(entry, now = Date.now()) {
  const walkIn = walkInLength(entry, now);
  if (!walkIn) return entry;
  if (walkIn.kind === 'waiting') return { ...entry, walkIn, durationMins: WAITING_MINS };
  if (walkIn.kind !== 'running') return { ...entry, walkIn };
  const start = new Date(entry.chosenTime);
  const toMidnight = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1) - start;
  return { ...entry, walkIn, durationMins: Math.min(Math.floor(toMidnight / 60000), Math.max(MIN_SOLID, walkIn.mins) + TAIL_MINS) };
}

// What to offer as the length when finishing one: the time so far, to the nearest 15 min.
export function suggestedMinutes(start, now = Date.now()) {
  const mins = Math.round((now - new Date(start).getTime()) / 60000 / 15) * 15;
  return Number.isFinite(mins) ? Math.min(720, Math.max(15, mins)) : 60;
}

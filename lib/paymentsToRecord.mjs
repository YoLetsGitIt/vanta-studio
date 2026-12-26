// Sessions whose payment the studio still has to record, and whether anything is in the chair
// right now. Shared by Needs action (To finish), the schedule's "To finish" mark and
// the prompt shown when the studio comes back to Vanta Studio (components/PaymentsToRecordPrompt).

// Who records payments (Settings → Payments): the studio does unless it's left to artists.
export const studioRecordsPayments = requirement => Boolean(requirement) && requirement !== 'none' && requirement !== 'artist_only';

const minutes = b => Number(b.proposed_duration_minutes ?? b.duration_minutes ?? b.durationMins ?? 60) || 60;
const start = b => new Date(b.chosen_time ?? b.chosenTime).getTime();

// A booked session (from Needs action's list) that has ended and nobody finished.
export function isOverdue(b, now) {
  if (b.status !== 'confirmed' || !(b.chosen_time ?? b.chosenTime)) return false;
  if ((b.source ?? '') === 'import') return false; // history from another system
  const end = start(b) + minutes(b) * 60000;
  return Number.isFinite(end) && end < now;
}

// Where a booked session stands, with one rule for every screen: 'upcoming' before it
// starts, 'in_progress' until its end time, then 'to_finish' until someone finishes it.
// null for anything else (a request, a finished session, a no-show). Walk-ins of unknown
// length (schedule entries with lengthOpen) stay in progress until they're stopped.
export function sessionPhase(b, now = Date.now()) {
  if (!b || b.status !== 'confirmed' || b.outcome || !(b.chosen_time ?? b.chosenTime)) return null;
  const from = start(b);
  if (!Number.isFinite(from)) return null;
  if (now < from) return 'upcoming';
  if (b.lengthOpen || b.length_open || now < from + minutes(b) * 60000) return 'in_progress';
  return 'to_finish';
}

// A schedule entry (GET /studio/me/schedule) to mark "To finish". Walk-ins of
// unknown length have their own "Add the time" mark.
export const scheduleEntryNeedsPayment = (entry, now) => !entry.lengthOpen && isOverdue(entry, now);

// Walk-ins that have stopped and need their time and payment.
export const stoppedWalkIns = (walkIns, now) => (walkIns ?? []).filter(w => w.stopped || (w.open_until && new Date(w.open_until).getTime() <= now));

// Everything to record, oldest first: stopped walk-ins and past sessions (only when the studio
// records payments). Each: { id, name, artist, at, walkIn, booking }.
export function sessionsToRecord(attention, requirement, now) {
  if (!attention || !studioRecordsPayments(requirement)) return [];
  const walkIns = attention.open_walkins ?? [];
  const walkInIds = new Set(walkIns.map(w => w.booking_id));
  const out = stoppedWalkIns(walkIns, now).map(w => ({
    id: w.booking_id, name: w.requester_name || 'Client', artist: w.artist_name || '', at: w.chosen_time, walkIn: true,
    booking: { id: w.booking_id, requester_name: w.requester_name || 'Client', chosen_time: w.chosen_time },
  }));
  for (const b of attention.bookings ?? []) {
    if (walkInIds.has(b.id) || !isOverdue(b, now)) continue;
    out.push({ id: b.id, name: b.requester_name ?? 'Client', artist: b.artist_name ?? '', at: b.chosen_time, walkIn: false, booking: b });
  }
  return out.sort((a, b) => new Date(a.at) - new Date(b.at));
}

// Something is happening in the studio now: a booked session under way, or a walk-in in progress
// or waiting. Then the studio is busy, so the prompt waits.
export function sessionInProgress(attention, now) {
  if (!attention) return false;
  const walkInIds = new Set((attention.open_walkins ?? []).map(w => w.booking_id));
  const walkInBusy = (attention.open_walkins ?? []).some(w => !w.stopped && (!w.open_until || new Date(w.open_until).getTime() > now));
  const bookedBusy = (attention.bookings ?? []).some(b => {
    if (b.status !== 'confirmed' || walkInIds.has(b.id) || !b.chosen_time) return false;
    const from = start(b);
    return from <= now && now < from + minutes(b) * 60000;
  });
  return walkInBusy || bookedBusy;
}

// When the prompt may show again after "Not now", and how long away counts as coming back.
export const PROMPT_SNOOZE_MS = 2 * 60 * 60000;
export const AWAY_MS = 10 * 60000;

// Whether to show the prompt: something to record, nothing in progress, not snoozed.
export function shouldPrompt({ items, busy, snoozedUntil, now }) {
  return items.length > 0 && !busy && !(snoozedUntil && now < snoozedUntil);
}

// The studio's payment-recording setting, set by the dashboard layout once it loads, for
// pages that need it (the schedule's marks).
let requirementNow = null;
const listeners = new Set();
export function setPaymentRecording(v) {
  requirementNow = v;
  listeners.forEach(fn => fn(v));
}
export function getPaymentRecording() { return requirementNow; }
export function onPaymentRecording(fn) { listeners.add(fn); return () => listeners.delete(fn); }

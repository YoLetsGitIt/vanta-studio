// node scripts/payments-to-record.test.mjs
import assert from 'node:assert/strict';
import { sessionsToRecord, sessionInProgress, scheduleEntryNeedsPayment, shouldPrompt, studioRecordsPayments } from '../lib/paymentsToRecord.mjs';

const now = Date.parse('2026-12-11T05:00:00Z');
const iso = mins => new Date(now + mins * 60000).toISOString();
const attention = {
  bookings: [
    { id: 'past', status: 'confirmed', chosen_time: iso(-180), proposed_duration_minutes: 60, requester_name: 'Ana', artist_name: 'Sam' },
    { id: 'old', status: 'confirmed', chosen_time: iso(-3000), proposed_duration_minutes: 60, requester_name: 'Bo' },
    { id: 'import', status: 'confirmed', source: 'import', chosen_time: iso(-500) },
    { id: 'pending', status: 'pending', chosen_time: iso(-500) },
    { id: 'wi', status: 'confirmed', chosen_time: iso(-400), proposed_duration_minutes: 60 },
  ],
  open_walkins: [{ booking_id: 'wi', requester_name: 'Cy', artist_name: 'Lee', chosen_time: iso(-400), stopped: true }],
};

assert.deepEqual(sessionsToRecord(attention, 'studio_only', now).map(s => s.id), ['old', 'wi', 'past']);
assert.equal(sessionsToRecord(attention, 'studio_only', now).find(s => s.id === 'wi').walkIn, true);
assert.deepEqual(sessionsToRecord(attention, 'artist_only', now), [], 'artists record them');
assert.equal(studioRecordsPayments('either'), true);
assert.equal(studioRecordsPayments(null), false);

// In progress: a booked session under way, or a walk-in running or waiting.
assert.equal(sessionInProgress(attention, now), false);
assert.equal(sessionInProgress({ bookings: [{ id: 'now', status: 'confirmed', chosen_time: iso(-30), proposed_duration_minutes: 60 }] }, now), true);
assert.equal(sessionInProgress({ open_walkins: [{ booking_id: 'r', open_until: iso(60) }] }, now), true);
assert.equal(sessionInProgress({ open_walkins: [{ booking_id: 'w' }] }, now), true, 'waiting');
assert.equal(sessionInProgress({ open_walkins: [{ booking_id: 's', open_until: iso(-1) }] }, now), false, 'stopped');

// Schedule marks: past booked sessions, not walk-ins of unknown length or finished ones.
assert.equal(scheduleEntryNeedsPayment({ status: 'confirmed', chosenTime: iso(-120), durationMins: 60, source: 'studio' }, now), true);
assert.equal(scheduleEntryNeedsPayment({ status: 'confirmed', chosenTime: iso(-30), durationMins: 60 }, now), false, 'still on');
assert.equal(scheduleEntryNeedsPayment({ status: 'completed', chosenTime: iso(-120), durationMins: 60 }, now), false);
assert.equal(scheduleEntryNeedsPayment({ status: 'confirmed', chosenTime: iso(-500), lengthOpen: true }, now), false);

assert.equal(shouldPrompt({ items: [1], busy: false, snoozedUntil: null, now }), true);
assert.equal(shouldPrompt({ items: [1], busy: true, snoozedUntil: null, now }), false);
assert.equal(shouldPrompt({ items: [1], busy: false, snoozedUntil: now + 1, now }), false);
assert.equal(shouldPrompt({ items: [], busy: false, snoozedUntil: null, now }), false);
console.log('payments to record: ok');

// One rule for where a session stands: upcoming, in progress, then to finish from its end time.
{
  const { sessionPhase } = await import('../lib/paymentsToRecord.mjs');
  const at14 = Date.parse('2026-12-26T14:00:00+11:00');
  const at = (when, extra = {}) => ({ status: 'confirmed', chosen_time: when, proposed_duration_minutes: 120, ...extra });
  assert.equal(sessionPhase(at('2026-12-26T15:00:00+11:00'), at14), 'upcoming');
  assert.equal(sessionPhase(at('2026-12-26T13:00:00+11:00'), at14), 'in_progress', 'still in the chair: not to finish yet');
  assert.equal(sessionPhase(at('2026-12-26T11:00:00+11:00'), at14), 'to_finish');
  assert.equal(sessionPhase(at('2026-12-26T11:00:00+11:00', { length_open: true }), at14), 'in_progress', 'an open walk-in runs until stopped');
  assert.equal(sessionPhase(at('2026-12-26T11:00:00+11:00', { status: 'completed', outcome: 'completed' }), at14), null);
  assert.equal(sessionPhase({ status: 'pending' }, at14), null);
  console.log('PASS session phase');
}

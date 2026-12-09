import test from 'node:test';
import assert from 'node:assert/strict';
import { PRACTICE_ID, PRACTICE_EMAIL, makePracticeFetch } from '../lib/practice-core.mjs';

const B = 'https://backend.test';
const booking = { id: PRACTICE_ID, artist_id: 'artist-1', artist_name: 'Ava Chen', requester_name: 'Jamie Practice', requester_email: PRACTICE_EMAIL,
  status: 'pending', source: 'studio', proposed_time_primary: '2026-12-11T00:00:00.000Z', proposed_duration_minutes: 120, estimated_quote: 300,
  deposit_required: true, deposit_amount: 100, session_type: 'tattoo', created_at: '2026-12-10T00:00:00.000Z' };

function harness(initial) {
  let state = initial;
  const sent = [];
  const real = async (input, init = {}) => {
    sent.push({ url: String(input), method: init.method ?? 'GET' });
    const path = String(input).split('?')[0];
    const body = path.endsWith('/studio/me/schedule') ? { entries: [{ bookingId: 'real-1' }], start: '2026-12-10', end: '2026-12-12' }
      : path.endsWith('/studio/me/dashboard-attention') ? { bookings: [{ id: 'real-2', status: 'pending' }] }
      : path.endsWith('/studio/me/payouts') ? { payouts: [{ artist_id: 'artist-1', artist_name: 'Ava Chen', total_earned: 1000, artist_payout: 600, outstanding: 200 }] }
      : path.endsWith('/studio/me/clients/consents') ? { consents: {}, current_version: '3' }
      : { real: true };
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const update = change => (state = typeof change === 'function' ? change(state) : { ...state, ...change });
  const f = makePracticeFetch({ real, getState: () => state, update });
  const call = async (path, init) => (await f(`${B}${path}`, init)).json();
  return { f, call, sent, get state() { return state; } };
}
const post = body => ({ method: 'POST', body: JSON.stringify(body) });

test('no practice running: every request goes to the backend untouched', async () => {
  const h = harness(null);
  assert.deepEqual(await h.call(`/studio/me/bookings/${PRACTICE_ID}`), { real: true });
  assert.equal(h.sent.length, 1);
});

test('request → booked → completed never reaches the backend', async () => {
  const h = harness({ stage: 'request', booking, studioCut: 40, splits: [] });
  assert.equal((await h.call(`/studio/me/bookings/${PRACTICE_ID}`)).status, 'pending');
  const booked = await h.call(`/studio/me/bookings/${PRACTICE_ID}/book-time`, post({ artist_id: 'artist-1', chosen_time: '2026-12-11T01:00:00.000Z', duration_minutes: 90 }));
  assert.equal(booked.status, 'confirmed');
  assert.equal(booked.chosen_time, '2026-12-11T01:00:00.000Z');
  assert.equal(h.state.stage, 'booked');
  const done = await h.call(`/studio/me/bookings/${PRACTICE_ID}/outcome`, post({ outcome: 'completed', final_price: 350, payment_splits: [{ method: 'card', amount: 250 }] }));
  assert.equal(done.status, 'completed');
  assert.equal(h.state.stage, 'done');
  assert.deepEqual((await h.call(`/studio/me/bookings/${PRACTICE_ID}/payment`)).splits, [{ method: 'card', amount: 250 }]);
  // Photo upload: signed and "uploaded" without touching storage.
  const signed = await h.call(`/studio/me/bookings/${PRACTICE_ID}/work-photos/sign`, post({ files: [{ byte_size: 10 }] }));
  assert.equal((await h.f(signed.uploads[0].upload_url, { method: 'PUT' })).ok, true);
  // Unknown reads say not found (the panel treats that as "nothing yet").
  assert.equal((await h.f(`${B}/studio/me/bookings/${PRACTICE_ID}/offered-times`)).status, 404);
  // Notes are shown, not saved.
  assert.equal((await h.call('/studio/me/notes', post({ entity_type: 'booking', entity_id: PRACTICE_ID, content: 'hi' }))).note.content, 'hi');
  assert.deepEqual((await h.call(`/studio/me/notes?entity_type=booking&entity_id=${PRACTICE_ID}`)).notes, []);
  assert.equal(h.sent.length, 0, 'nothing about the practice booking was sent');
});

test('the real lists get the practice booking added', async () => {
  const h = harness({ stage: 'request', booking, studioCut: 40, splits: [] });
  const attention = await h.call('/studio/me/dashboard-attention');
  assert.deepEqual(attention.bookings.map(b => b.id), [PRACTICE_ID, 'real-2']);
  const schedule = await h.call('/studio/me/schedule?start=2026-12-10&end=2026-12-12');
  assert.deepEqual(schedule.entries.map(e => e.bookingId), ['real-1', PRACTICE_ID]);
  // Outside the range asked for: not added.
  const elsewhere = await harness({ stage: 'request', booking: { ...booking, proposed_time_primary: '2027-01-20T00:00:00Z' }, studioCut: 0, splits: [] }).call('/studio/me/schedule?start=2026-12-10&end=2026-12-12');
  assert.deepEqual(elsewhere.entries.map(e => e.bookingId), ['real-1']);
});

test('consent shows as signed once pretended, and payouts include the session', async () => {
  const h = harness({ stage: 'signed', booking, studioCut: 40, splits: [] });
  const consents = await h.call(`/studio/me/clients/consents?emails=${encodeURIComponent(PRACTICE_EMAIL)}`);
  assert.equal(consents.consents[PRACTICE_EMAIL].consent_version, '3');
  const done = harness({ stage: 'done', booking: { ...booking, status: 'completed', final_price: 300 }, studioCut: 40, splits: [] });
  const payouts = await done.call('/studio/me/payouts');
  assert.equal(payouts.payouts[0].outstanding, 200 + 180); // 60% of $300 to the artist
});

test('cancelling stops the practice', async () => {
  const h = harness({ stage: 'booked', booking: { ...booking, status: 'confirmed' }, studioCut: 0, splits: [] });
  await h.call(`/studio/me/bookings/${PRACTICE_ID}/cancel`, post({ reason: 'test' }));
  assert.equal(h.state.stage, 'stopped');
  assert.equal(h.state.booking.status, 'cancelled');
  assert.equal(h.sent.length, 0);
});

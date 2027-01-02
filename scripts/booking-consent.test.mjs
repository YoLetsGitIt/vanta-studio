// The client list and client panel show the next booking's consent: green once signed, red
// only on the day, amber once a form is out, grey before that, and nothing when no form is
// due. The old client-level chip was red days ahead and green for a form from a past visit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bookingConsentState, consentBookingOf } from '../lib/bookingConsent.mjs';

const now = new Date(2027, 0, 2, 14, 0);
const at = (days, hour = 11) => new Date(2027, 0, 2 + days, hour, 0).toISOString();

test('a confirmed booking: signed, due today, sent, later', () => {
  assert.equal(bookingConsentState({ status: 'confirmed', chosen_time: at(6), signed: true }, now), 'signed');
  assert.equal(bookingConsentState({ status: 'confirmed', chosen_time: at(0, 10), signed: false }, now), 'due');
  assert.equal(bookingConsentState({ status: 'confirmed', chosen_time: at(0, 18), signed: false }, now), 'due');
  assert.equal(bookingConsentState({ status: 'confirmed', chosen_time: at(3), signed: false, sent_at: at(-1) }, now), 'sent');
  assert.equal(bookingConsentState({ status: 'confirmed', chosen_time: at(6), signed: false, sent_at: null }, now), 'later');
});

test('nothing to show before a form is due, or with no booking', () => {
  assert.equal(bookingConsentState(null, now), null);
  assert.equal(bookingConsentState({ status: 'awaiting_payment', chosen_time: at(2), signed: false }, now), null);
  assert.equal(bookingConsentState({ status: 'pending', chosen_time: at(2), signed: false }, now), null);
  // An unfinished session from yesterday: its form can't be collected any more.
  assert.equal(bookingConsentState({ status: 'confirmed', chosen_time: at(-1), signed: false }, now), null);
});

test('walk-ins sign on arrival, whatever their status', () => {
  assert.equal(bookingConsentState({ status: 'pending', source: 'walkin', chosen_time: at(0, 13), signed: false }, now), 'due');
  assert.equal(bookingConsentState({ status: 'pending', source: 'Walkin', chosen_time: at(0, 13), signed: true }, now), 'signed');
});

test('the consent booking: today\'s unfinished session before tomorrow\'s, finished ones skipped', () => {
  const today = { id: 'today', status: 'confirmed', chosen_time: at(0, 10) };
  const tomorrow = { id: 'tomorrow', status: 'confirmed', chosen_time: at(1) };
  const doneToday = { id: 'done', status: 'completed', outcome: 'completed', chosen_time: at(0, 9) };
  const cancelled = { id: 'cancelled', status: 'cancelled', chosen_time: at(0, 12) };
  const yesterday = { id: 'yesterday', status: 'confirmed', chosen_time: at(-1) };
  const request = { id: 'request', status: 'pending', chosen_time: null };
  assert.equal(consentBookingOf([tomorrow, today, doneToday, yesterday, request], now)?.id, 'today');
  assert.equal(consentBookingOf([tomorrow, doneToday, cancelled, yesterday], now)?.id, 'tomorrow');
  assert.equal(consentBookingOf([doneToday, yesterday, request], now), null);
});

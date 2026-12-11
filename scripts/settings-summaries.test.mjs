import test from 'node:test';
import assert from 'node:assert/strict';
import { hoursSummary, stationsSummary, commissionSummary, policiesSummary, remindersSummary } from '../lib/settingsSummaries.mjs';

const day = (open, close, closed = false) => ({ open_time: open, close_time: close, is_closed: closed });
test('hours', () => {
  const week = [day('09:00', '17:00', true), ...Array(5).fill(day('10:00:00', '18:00:00')), day('10:00', '18:00', true)];
  assert.equal(hoursSummary(week), 'Open Tue–Sat, 10am–6pm.');
  const mixed = [...Array(5).fill(day('09:00', '17:30')), day('10:00', '16:00'), day('10:00', '16:00', true)];
  assert.equal(hoursSummary(mixed), 'Open Mon–Fri 9am–5:30pm · Sat 10am–4pm.');
  assert.match(hoursSummary(Array(7).fill(day('09:00', '17:00', true))), /^Closed every day/);
});
test('stations, commission, policies, reminders', () => {
  assert.equal(stationsSummary([{ name: 'Chair 1' }, { name: 'Chair 2', is_active: false }]), '1 station: Chair 1.');
  assert.equal(commissionSummary('40', '40'), 'The studio keeps 40% of every booking; the artist gets 60%.');
  assert.match(commissionSummary('40', '20'), /40% of studio bookings and walk-ins, and 20%/);
  assert.equal(policiesSummary({ depositRefundable: true, cancelWindow: 48, rescheduleNotice: 72 }), 'Clients get their deposit back if they cancel at least 48 hours before. They can move a booking once, up to 3 days before.');
  assert.equal(policiesSummary({ depositRefundable: false, rescheduleNotice: -1 }), 'You keep the deposit if a client cancels. They can’t move a booking themselves.');
  assert.equal(remindersSummary({ sendReminder7d: true, sendReminder24h: true }), 'Clients get a booking confirmation, then a reminder 7 days and 24 hours before.');
});

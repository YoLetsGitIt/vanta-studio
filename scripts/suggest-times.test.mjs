import test from 'node:test';
import assert from 'node:assert/strict';
import { suggestOpenTimes } from '../lib/suggestTimes.mjs';

// Monday 1 June 2026, 9am local. The artist works Tue–Sat 10:00–18:00.
const now = new Date('2026-06-01T09:00:00');
const hoursFor = date => {
  const dow = new Date(`${date}T00:00:00`).getDay();
  return dow >= 2 && dow <= 6 ? [{ start_time: '10:00', end_time: '18:00' }] : [];
};
const at = (date, hhmm) => new Date(`${date}T${hhmm}:00`).toISOString();

test('next three working days, at the start of the day', () => {
  assert.deepEqual(suggestOpenTimes({ hoursFor, duration: 120, now }).map(s => `${s.date} ${s.time}`),
    ['2026-06-02 10:00', '2026-06-03 10:00', '2026-06-04 10:00']);
});

test('works around bookings and skips days without room', () => {
  const busy = [
    { start: at('2026-06-02', '10:00'), end: at('2026-06-02', '13:00') }, // Tue morning booked
    { start: at('2026-06-03', '09:00'), end: at('2026-06-03', '17:00') }, // Wed full
  ];
  assert.deepEqual(suggestOpenTimes({ hoursFor, duration: 240, busy, now }).map(s => `${s.date} ${s.time}`),
    ['2026-06-02 13:00', '2026-06-04 10:00', '2026-06-05 10:00']);
});

test('a full-day session only goes where the whole day is free', () => {
  const busy = [{ start: at('2026-06-02', '15:00'), end: at('2026-06-02', '16:00') }];
  assert.equal(suggestOpenTimes({ hoursFor, duration: 480, busy, now })[0].date, '2026-06-03');
  assert.deepEqual(suggestOpenTimes({ hoursFor, duration: 600, now }), []); // longer than any day
});

test("the client's free times come first, then the artist's other open times", () => {
  const clientWindows = [{ day_of_week: 6, start_time: '12:00', end_time: '17:00' }]; // Saturdays
  const got = suggestOpenTimes({ hoursFor, duration: 180, clientWindows, now });
  assert.deepEqual(got.filter(s => s.inClientTimes).map(s => `${s.date} ${s.time}`), ['2026-06-06 12:00', '2026-06-13 12:00', '2026-06-20 12:00']);
  // A custom piece longer than their window: still suggests the artist's open days.
  const long = suggestOpenTimes({ hoursFor, duration: 360, clientWindows, now });
  assert.equal(long.length, 3);
  assert.ok(long.every(s => !s.inClientTimes));
});

test('starts from the earliest date and needs hours', () => {
  assert.equal(suggestOpenTimes({ hoursFor, duration: 60, earliestDate: '2026-06-10', now })[0].date, '2026-06-10');
  assert.deepEqual(suggestOpenTimes({ hoursFor: () => [], duration: 60, now }), []);
});

test('free start times on one day, around bookings', async () => {
  const { freeStartsOn } = await import('../lib/suggestTimes.mjs');
  const busy = [{ start: at('2026-06-02', '12:00'), end: at('2026-06-02', '14:00') }];
  assert.deepEqual(freeStartsOn({ date: '2026-06-02', hours: [{ start_time: '10:00', end_time: '17:00' }], busy, duration: 120, now }),
    ['10:00', '14:00', '14:30', '15:00']);
  assert.deepEqual(freeStartsOn({ date: '2026-06-02', hours: [], busy, duration: 60, now }), []);
});

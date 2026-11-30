import test from 'node:test';
import assert from 'node:assert/strict';
import { artistHoursWarning, dayHourRange, studioHoursWarning } from '../lib/off-hours.mjs';

const clock = v => v.slice(0, 5);
const hours = { open_time: '10:00:00', close_time: '18:00:00', is_closed: false };
const studio = (start, duration) => studioHoursWarning({ hours, start, duration, clock });
test('studio hours', () => {
  assert.equal(studio('10:00', 480), null);
  for (const [s, d] of [['09:45', 60], ['17:30', 60], ['20:00', 0], ['18:00', 60]]) assert.match(studio(s, d), /Outside the studio/);
  assert.match(studioHoursWarning({ hours: { is_closed: true }, clock }), /closed/);
  assert.equal(studioHoursWarning({ hours: null, start: '03:00', clock }), null);
});
test('artist hours', () => {
  // 2026-12-02 is a Wednesday (3), 12-03 a Thursday.
  const schedule = [{ day_of_week: 3, start_time: '10:00', end_time: '18:00', studio_id: 'here' }, { day_of_week: 5, start_time: '10:00', end_time: '18:00', studio_id: 'other' }];
  const warn = (date, start, extra = {}) => artistHoursWarning({ name: 'Ava', schedule, overrides: [], studioId: 'here', date, start, duration: 60, clock, ...extra });
  assert.equal(warn('2026-12-02', '10:00'), null);
  assert.match(warn('2026-12-02', '17:30'), /Outside Ava’s hours \(10:00 – 18:00\)/);
  assert.match(warn('2026-12-03', '11:00'), /doesn’t work on Thursdays/);
  assert.match(warn('2026-12-04', '11:00'), /another studio/);
  assert.match(warn('2026-12-02', '11:00', { overrides: [{ date: '2026-12-02T00:00:00Z', is_blocked: true }] }), /day off/);
  assert.equal(warn('2026-12-03', '20:00', { overrides: [{ date: '2026-12-03', start_time: '19:00', end_time: '23:59', studio_id: 'here' }] }), null);
  assert.equal(warn('2026-12-03', '03:00', { schedule: [] }), null);
});
test('day range', () => {
  const at = (h, m, d = 60) => ({ chosenTime: new Date(2026, 11, 2, h, m).toISOString(), durationMins: d });
  assert.deepEqual(dayHourRange([]), { start: 8, end: 20 });
  assert.deepEqual(dayHourRange([at(5, 30), at(19, 7)]), { start: 5, end: 21 });
  assert.deepEqual(dayHourRange([at(23, 0, 180)]), { start: 8, end: 24 });
});

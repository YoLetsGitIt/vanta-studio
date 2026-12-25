import test from 'node:test';
import assert from 'node:assert/strict';
import { periodRange, change } from '../lib/reportPeriods.mjs';

const thu = new Date(2026, 11, 24); // Thursday 24 Dec 2026

test('this week: Monday to today, against the same days last week', () => {
  assert.deepEqual(periodRange('this_week', thu), { start: '2026-12-21', end: '2026-12-24', prevStart: '2026-12-14', prevEnd: '2026-12-17', vs: 'vs last week' });
});

test('last week: Monday to Sunday, against the week before', () => {
  const r = periodRange('last_week', thu);
  assert.equal(r.start, '2026-12-14'); assert.equal(r.end, '2026-12-20');
  assert.equal(r.prevStart, '2026-12-07'); assert.equal(r.prevEnd, '2026-12-13');
});

test('this month to date, against the same days of last month (kept inside a short month)', () => {
  assert.deepEqual(periodRange('this_month', thu), { start: '2026-12-01', end: '2026-12-24', prevStart: '2026-11-01', prevEnd: '2026-11-24', vs: 'vs last month' });
  const r = periodRange('this_month', new Date(2027, 2, 31));
  assert.equal(r.prevEnd, '2027-02-28');
});

test('last month in full, against the month before; January wraps the year', () => {
  const r = periodRange('last_month', new Date(2027, 0, 10));
  assert.equal(r.start, '2026-12-01'); assert.equal(r.end, '2026-12-31');
  assert.equal(r.prevStart, '2026-11-01'); assert.equal(r.prevEnd, '2026-11-30');
});

test('this year to date, against last year to the same date', () => {
  const r = periodRange('this_year', thu);
  assert.equal(r.start, '2026-01-01'); assert.equal(r.prevEnd, '2025-12-24');
});

test('custom: against the same number of days just before', () => {
  const r = periodRange('custom', thu, { start: '2026-12-10', end: '2026-12-16' });
  assert.equal(r.prevStart, '2026-12-03'); assert.equal(r.prevEnd, '2026-12-09');
  assert.equal(r.vs, 'vs the 7 days before');
});

test('change: up, down, same, from zero; lower is better flips the tone', () => {
  assert.deepEqual(change(120, 100, 'vs last week'), { text: '↑ 20% vs last week', tone: 'good', dir: 1 });
  assert.deepEqual(change(80, 100, 'vs last week'), { text: '↓ 20% vs last week', tone: 'bad', dir: -1 });
  assert.equal(change(3, 1, 'vs last week', { lowerIsBetter: true }).tone, 'bad');
  assert.equal(change(5, 5, 'vs last week').text, 'Same as last week');
  assert.equal(change(5, 0, 'vs last month').text, 'Up from 0 vs last month');
  assert.equal(change(5, null, 'vs last month'), null);
});

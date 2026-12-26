import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatMoney, formatPhone, formatDuration } from '../lib/displayFormat.mjs';

test('money: no .00, cents when there are some, averages rounded', () => {
  assert.equal(formatMoney(12400), '$12,400');
  assert.equal(formatMoney(12400.0), '$12,400');
  assert.equal(formatMoney(103.5), '$103.50');
  assert.equal(formatMoney(442.86), '$442.86');
  assert.equal(formatMoney(442.86, { round: true }), '$443');
  assert.equal(formatMoney(0), '$0');
  assert.equal(formatMoney(-50), '-$50');
  assert.equal(formatMoney('abc'), '');
});

test('phone numbers the way people write them', () => {
  assert.equal(formatPhone('+61411000104'), '0411 000 104');
  assert.equal(formatPhone('0411000104'), '0411 000 104');
  assert.equal(formatPhone('+61 411 000 104'), '0411 000 104');
  assert.equal(formatPhone('+61390000000'), '(03) 9000 0000');
  assert.equal(formatPhone('+64211234567'), '021 123 4567');
  assert.equal(formatPhone('+447700900123'), '+447700900123');
  assert.equal(formatPhone(''), '');
  assert.equal(formatPhone(null), '');
});

test('durations: 3 h, 1 h 30 min, 30 min', () => {
  assert.equal(formatDuration(180), '3 h');
  assert.equal(formatDuration(90), '1 h 30 min');
  assert.equal(formatDuration(30), '30 min');
  assert.equal(formatDuration(0), '0 min');
  assert.equal(formatDuration(480), '8 h');
});

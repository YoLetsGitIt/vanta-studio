import test from 'node:test';
import assert from 'node:assert/strict';
import { AUSTRALIA, gstNote, planAmount, plansFrom } from '../lib/planPrices.mjs';

test('plan prices say their currency', () => {
  assert.equal(planAmount(60, 'AUD'), 'A$60');
  assert.equal(planAmount(60, 'USD'), 'US$60');
  assert.equal(planAmount(60, 'GBP'), '£60');
  assert.equal(planAmount(6300, 'JPY'), '¥6,300');
  assert.equal(planAmount(0.5, 'USD'), 'US$0.50');
  assert.equal(planAmount(103.5, 'AUD'), 'A$103.50');
  assert.equal(planAmount(73, 'NZD'), 'NZ$73');
});

test('the server answer, or Australia', () => {
  assert.deepEqual(plansFrom(null), { ...AUSTRALIA });
  assert.deepEqual(plansFrom({ templates: [] }).studio, AUSTRALIA.studio);
  const us = plansFrom({ country: 'US', studio: { base_seats: 6, base: 60, extra: 15, currency: 'USD', plus_gst: false } });
  assert.equal(us.studio.currency, 'USD');
  assert.equal(gstNote(us.studio), '');
  assert.equal(gstNote(AUSTRALIA.studio), ' + GST');
});

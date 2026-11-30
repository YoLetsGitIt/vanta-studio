import test from 'node:test';
import assert from 'node:assert/strict';
import { suggestedMinutes, walkInLength, withWalkInLength } from '../lib/walkin-length.mjs';

const at = (h, m = 0, d = 2) => new Date(2026, 11, d, h, m).getTime();
const walkin = (extra = {}) => ({ chosenTime: new Date(at(16, 57)).toISOString(), status: 'confirmed', durationMins: 60, lengthOpen: true, ...extra });
test('a known length is left alone', () => {
  const e = walkin({ lengthOpen: false });
  assert.equal(withWalkInLength(e, at(18)), e);
});
test('it grows with time and fades past now', () => {
  assert.equal(walkInLength(walkin(), at(17, 35)).label, '38 min so far');
  assert.equal(withWalkInLength(walkin(), at(17, 35)).durationMins, 38 + 45);
  assert.equal(withWalkInLength(walkin(), at(19, 2)).durationMins, 125 + 45);
  assert.equal(walkInLength(walkin(), at(19, 2)).label, '2 h 5 min so far');
  assert.equal(withWalkInLength(walkin(), at(16, 58)).durationMins, 30 + 45);
  assert.equal(withWalkInLength(walkin(), at(23, 59)).durationMins, 423);
});
test('forgotten and unrecorded ones', () => {
  for (const [e, now] of [[walkin(), at(9, 0, 3)], [walkin({ chosenTime: new Date(at(7)).toISOString() }), at(20)]]) {
    assert.equal(walkInLength(e, now).kind, 'finalise');
    assert.equal(withWalkInLength(e, now).durationMins, 60);
  }
  assert.equal(walkInLength(walkin({ status: 'completed' }), at(18)).kind, 'unrecorded');
});
test('waiting for the artist', () => {
  const w = walkin({ waiting: true });
  assert.deepEqual([walkInLength(w, at(17, 9)).kind, walkInLength(w, at(17, 9)).label], ['waiting', 'Waiting 12 min']);
  assert.equal(withWalkInLength(w, at(17, 9)).durationMins, 30);
});
test('suggested length', () => {
  assert.deepEqual([at(17, 45), at(17, 1), at(17, 0, 4)].map(n => suggestedMinutes(walkin().chosenTime, n)), [45, 15, 720]);
});

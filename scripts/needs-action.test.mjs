// node scripts/needs-action.test.mjs
import assert from 'node:assert/strict';
import { ageLabel, urgency } from '../lib/needsActionAge.mjs';

const now = Date.parse('2026-12-11T05:00:00Z');
const ago = hours => new Date(now - hours * 3600000).toISOString();

assert.equal(ageLabel(null, now), '');
assert.equal(ageLabel(ago(0.2), now), '12 min');
assert.equal(ageLabel(ago(1), now), '1 hr');
assert.equal(ageLabel(ago(5), now), '5 hrs');
assert.equal(ageLabel(ago(24), now), '1 day');
assert.equal(ageLabel(ago(24 * 3), now), '3 days');
assert.equal(ageLabel(ago(24 * 20), now), '2 wks');
assert.equal(ageLabel(ago(24 * 90), now), '3 months');
assert.equal(ageLabel(new Date(now + 60000).toISOString(), now), '1 min', 'clock skew never goes negative');

assert.equal(urgency('reply', ago(2), now), 'calm');
assert.equal(urgency('reply', ago(30), now), 'warning');
assert.equal(urgency('reply', ago(80), now), 'danger');
assert.equal(urgency('finish', ago(5), now), 'calm');
assert.equal(urgency('finish', ago(48), now), 'warning');
assert.equal(urgency('finish', ago(24 * 8), now), 'danger');
assert.equal(urgency('money', null, now), 'calm');
console.log('needs-action ok');

const { oldSessions } = await import('../lib/needsActionAge.mjs');
const items = [
  { id: 'a', section: 'finish', kind: 'Session', since: ago(24 * 40) },
  { id: 'b', section: 'finish', kind: 'Session', since: ago(24 * 10) },
  { id: 'c', section: 'finish', kind: 'Walk-in', since: ago(24 * 40) },
  { id: 'd', section: 'reply', kind: 'Request', since: ago(24 * 40) },
];
assert.deepEqual(oldSessions(items, now).map(i => i.id), ['a'], 'only sessions over 30 days old');
console.log('old sessions ok');

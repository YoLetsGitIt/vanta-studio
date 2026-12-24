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

// One row per client: Noah's booking waits to be confirmed and has an unpaid deposit.
const { mergeByClient } = await import('../lib/needsActionMerge.mjs');
const rows = mergeByClient([
  { key: 'Deposit unpaid:n1', id: 'n1', section: 'money', kind: 'Deposit unpaid', title: 'Noah', booking: { id: 'n1' }, since: ago(80), tone: 'danger', action: { type: 'open' } },
  { key: 'To confirm:n1', id: 'n1', section: 'reply', kind: 'To confirm', title: 'Noah', booking: { id: 'n1' }, since: ago(5), tone: 'calm', action: { type: 'next', label: 'Confirm' } },
  { key: 'Request:a1', id: 'a1', section: 'reply', kind: 'Request', title: 'Ava', booking: { id: 'a1', requester_email: 'AVA@x.test' }, since: ago(2) },
  { key: 'Request:a2', id: 'a2', section: 'reply', kind: 'Request', title: 'Ava', booking: { id: 'a2' }, since: ago(1) },
  { key: 'Wants to join:z', id: 'z', section: 'reply', kind: 'Wants to join', title: 'Zed', href: '/x' },
  { key: 'Wants to join:y', id: 'y', section: 'reply', kind: 'Wants to join', title: 'Zed', href: '/x' },
], [{ id: 'n1', requester_email: 'noah@x.test' }, { id: 'a2', requester_email: 'ava@x.test' }]);
const noah = rows.filter(r => r.title === 'Noah');
assert.equal(noah.length, 1, 'Noah once');
assert.equal(noah[0].section, 'reply'); assert.equal(noah[0].action.label, 'Confirm');
assert.deepEqual(noah[0].also.map(a => a.kind), ['Deposit unpaid']);
assert.equal(noah[0].tone, 'danger'); assert.equal(noah[0].since, ago(80));
assert.equal(rows.filter(r => r.title === 'Ava').length, 1, 'same email, any case');
assert.equal(rows.filter(r => r.title === 'Zed').length, 2, 'artists are not merged');
const sessions = mergeByClient([
  { key: 'Session:s1', id: 's1', section: 'finish', kind: 'Session', record: true, title: 'Olive', booking: { id: 's1' }, since: ago(900) },
  { key: 'Session:s2', id: 's2', section: 'finish', kind: 'Session', record: true, title: 'Olive', booking: { id: 's2' }, since: ago(500) },
  { key: 'Deposit unpaid:s2', id: 's2', section: 'money', kind: 'Deposit unpaid', title: 'Olive', booking: { id: 's2' }, since: ago(600) },
], [{ id: 's1', requester_email: 'olive@x.test' }, { id: 's2', requester_email: 'olive@x.test' }]);
assert.equal(sessions.length, 2, 'two sessions to record stay two rows');
assert.deepEqual(sessions.find(r => r.id === 's2').also.map(a => a.kind), ['Deposit unpaid'], 'with their own booking’s jobs');
console.log('one row per client ok');

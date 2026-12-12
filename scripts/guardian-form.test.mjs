// node scripts/guardian-form.test.mjs — the parent or guardian questions on client forms.
import assert from 'node:assert/strict';
import { guardianFieldsOf, answersToSend, missingGuardianAnswer, clientFields } from '../lib/guardianForm.mjs';

const t = {
  requires_minor_guardian: true,
  guardian_fields: [
    { id: 'gh', type: 'heading', label: 'About you', required: true },
    { id: 'g1', type: 'yesno', label: 'Do you agree?', required: true },
    { id: 'g2', type: 'text', label: 'Notes' },
  ],
};
assert.equal(guardianFieldsOf(t, true).length, 3);
assert.equal(guardianFieldsOf(t, false).length, 0, 'adults are not asked');
assert.equal(guardianFieldsOf({ ...t, requires_minor_guardian: false }, true).length, 0, 'form without a guardian');
assert.equal(guardianFieldsOf({ ...t, requires_minor_guardian: false }, true, true).length, 3, 'booking form asks every minor');
assert.equal(guardianFieldsOf({ requires_minor_guardian: true }, true).length, 0, 'older form without guardian_fields');

assert.equal(missingGuardianAnswer(t, {}, true)?.id, 'g1', 'headings are never required');
assert.equal(missingGuardianAnswer(t, { g1: 'Yes' }, true), null);
assert.equal(missingGuardianAnswer(t, {}, false), null);

assert.deepEqual(answersToSend(t, { c: 'x', g1: 'Yes' }, true), { c: 'x', g1: 'Yes' });
assert.deepEqual(answersToSend(t, { c: 'x', g1: 'Yes' }, false), { c: 'x' }, 'answers typed before the date of birth changed are dropped');
// Minors-only questions in the form itself.
const m = { requires_minor_guardian: true, fields: [{ id: 'a', type: 'text' }, { id: 'kid', type: 'text', minors_only: true }] };
assert.deepEqual(clientFields(m, true).map(f => f.id), ['a', 'kid']);
assert.deepEqual(clientFields(m, false).map(f => f.id), ['a'], 'adults are not asked');
assert.deepEqual(clientFields({ ...m, requires_minor_guardian: false }, true).map(f => f.id), ['a'], 'form not accepting minors');
assert.deepEqual(clientFields({ ...m, requires_minor_guardian: false }, true, true).map(f => f.id), ['a', 'kid'], 'booking form asks every minor');
assert.deepEqual(answersToSend(m, { a: '1', kid: '2' }, false), { a: '1' });
assert.deepEqual(answersToSend(m, { a: '1', kid: '2' }, true), { a: '1', kid: '2' });
console.log('guardian-form ok');

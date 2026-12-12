// node scripts/guardian-form.test.mjs — the parent or guardian questions on client forms.
import assert from 'node:assert/strict';
import { guardianFieldsOf, answersToSend, missingGuardianAnswer } from '../lib/guardianForm.mjs';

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
console.log('guardian-form ok');

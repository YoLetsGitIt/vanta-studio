// The studio's own parent or guardian questions (consent_templates.guardian_fields):
// asked, with the fixed guardian details, only when the client is under 18 and the form
// needs a guardian. Their answers go in the form's answers by field ID.

/** The guardian questions this client is asked on a form: none for adults. */
// always: the page asks every minor for a guardian (the booking and walk-in form).
export function guardianFieldsOf(template, isMinor, always = false) {
  if (!isMinor || !(always || template?.requires_minor_guardian)) return [];
  return Array.isArray(template.guardian_fields) ? template.guardian_fields : [];
}

/** The answers to send: guardian answers only when the guardian part was asked. */
export function answersToSend(template, answers, isMinor, always = false) {
  const out = { ...(answers ?? {}) };
  if (guardianFieldsOf(template, isMinor, always).length) return out;
  for (const f of template?.guardian_fields ?? []) delete out[f.id];
  return out;
}

/** The first required guardian question left blank, or null. */
export function missingGuardianAnswer(template, answers, isMinor, always = false) {
  return guardianFieldsOf(template, isMinor, always).find(f =>
    f.required && f.type !== 'heading' && f.type !== 'paragraph' && !(answers ?? {})[f.id]) ?? null;
}

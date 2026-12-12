// The studio's own parent or guardian questions (consent_templates.guardian_fields):
// asked, with the fixed guardian details, only when the client is under 18 and the form
// needs a guardian. Their answers go in the form's answers by field ID.

/** The guardian questions this client is asked on a form: none for adults. */
// always: the page asks every minor for a guardian (the booking and walk-in form).
export function guardianFieldsOf(template, isMinor, always = false) {
  if (!isMinor || !(always || template?.requires_minor_guardian)) return [];
  return Array.isArray(template.guardian_fields) ? template.guardian_fields : [];
}

/** Whether this client gets the under-18 parts of a form (parent details, minors-only questions). */
export function asksMinorParts(template, isMinor, always = false) {
  return !!isMinor && !!(always || template?.requires_minor_guardian);
}

/** The form's questions this client is asked: "For minors only" ones only in the under-18 flow. */
export function clientFields(template, isMinor, always = false) {
  const minorParts = asksMinorParts(template, isMinor, always);
  return (template?.fields ?? []).filter(f => !f.minors_only || minorParts);
}

/** The answers to send: none for questions this client wasn't asked. */
export function answersToSend(template, answers, isMinor, always = false) {
  const out = { ...(answers ?? {}) };
  if (asksMinorParts(template, isMinor, always)) return out;
  for (const f of [...(template?.guardian_fields ?? []), ...(template?.fields ?? []).filter(x => x.minors_only)]) delete out[f.id];
  return out;
}

/** The first required guardian question left blank, or null. */
export function missingGuardianAnswer(template, answers, isMinor, always = false) {
  return guardianFieldsOf(template, isMinor, always).find(f =>
    f.required && f.type !== 'heading' && f.type !== 'paragraph' && !(answers ?? {})[f.id]) ?? null;
}

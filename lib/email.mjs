// One email check for every Studio form, the same rule as the backend's
// models.ValidEmail: name@domain.tld, no spaces, a dotted domain of letters, digits
// or hyphens, and a top-level domain of 2+ letters. The browser's own type="email"
// check lets "jane@gmail" through; this doesn't.
import { msg, tr } from './form-i18n.mjs';

// English; show it with tr(EMAIL_ERROR).
export const EMAIL_ERROR = msg('Enter a valid email address, like jane@example.com.');

const LOCAL = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

export function validEmail(value) {
  const s = String(value ?? '').trim();
  if (!s || s.length > 254) return false;
  const at = s.lastIndexOf('@');
  if (at < 1) return false;
  const local = s.slice(0, at), domain = s.slice(at + 1).toLowerCase();
  if (local.length > 64 || !LOCAL.test(local)) return false;
  const labels = domain.split('.');
  if (labels.length < 2 || !labels.every(l => LABEL.test(l))) return false;
  return /^[a-z]{2,}$/.test(labels[labels.length - 1]);
}

// The message for an email field: '' when it's fine (or blank and optional).
export function emailProblem(value, { required = false } = {}) {
  const s = String(value ?? '').trim();
  if (!s) return required ? tr('Enter your email address.') : '';
  return validEmail(s) ? '' : tr(EMAIL_ERROR);
}

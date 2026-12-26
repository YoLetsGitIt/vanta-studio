// How long something has been waiting on the studio, and how urgent that makes it.
// Plain module so the node tests can import it (scripts/needs-action.test.mjs).

const HOUR = 3600000;
const DAY = 24 * HOUR;

// "35 min", "5 h", "3 days", "4 weeks", "3 months" (durations are written "5 h" across Studio). Empty when the start isn't known.
export function ageLabel(since, now = Date.now()) {
  const t = since ? new Date(since).getTime() : NaN;
  if (!Number.isFinite(t)) return '';
  const ms = Math.max(0, now - t);
  if (ms < HOUR) return `${Math.max(1, Math.floor(ms / 60000))} min`;
  if (ms < DAY) return `${Math.floor(ms / HOUR)} h`;
  const days = Math.floor(ms / DAY);
  if (days < 14) return `${days} ${days === 1 ? 'day' : 'days'}`;
  if (days < 60) return `${Math.floor(days / 7)} weeks`;
  const months = Math.floor(days / 30);
  return `${months} months`;
}

// When something turns amber, then red, by section (hours waiting).
const LIMITS = {
  reply: [24, 72],      // clients expect an answer within a day
  finish: [24, 7 * 24], // record the payment the same day; a week late holds up payouts
  money: [48, 7 * 24],
};

// 'calm' | 'warning' | 'danger'
export function urgency(section, since, now = Date.now()) {
  const t = since ? new Date(since).getTime() : NaN;
  if (!Number.isFinite(t)) return 'calm';
  const hours = (now - t) / HOUR;
  const [amber, red] = LIMITS[section] ?? LIMITS.money;
  return hours >= red ? 'danger' : hours >= amber ? 'warning' : 'calm';
}

// Sessions this old are probably no-shows or test bookings: offer to clear them in one go.
export const OLD_SESSION_DAYS = 30;
export function oldSessions(items, now = Date.now()) {
  return items.filter(i => i.section === 'finish' && i.kind === 'Session' && i.since && now - new Date(i.since).getTime() >= OLD_SESSION_DAYS * DAY);
}

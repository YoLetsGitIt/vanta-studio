// One-sentence descriptions of a studio's settings, for SettingsSummary.

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function clock(hhmm) {
  const [h, m] = String(hhmm || '00:00').split(':').map(Number);
  const suffix = h >= 12 ? 'pm' : 'am';
  const hour = h % 12 || 12;
  return m ? `${hour}:${String(m).padStart(2, '0')}${suffix}` : `${hour}${suffix}`;
}

// hours: 7 rows, Monday first. "Open Tue–Sat, 10am–6pm" or "Mon–Fri 9am–5pm · Sat 10am–4pm".
export function hoursSummary(hours) {
  const open = (hours ?? []).map((d, i) => ({ ...d, i })).filter(d => !d.is_closed);
  if (!open.length) return 'Closed every day. Clients can’t book until you add your hours.';
  const groups = [];
  for (const d of open) {
    const span = `${clock(d.open_time)}–${clock(d.close_time)}`;
    const last = groups[groups.length - 1];
    if (last && last.span === span && last.to === d.i - 1) last.to = d.i;
    else groups.push({ from: d.i, to: d.i, span });
  }
  const days = g => (g.from === g.to ? DAYS[g.from] : `${DAYS[g.from]}–${DAYS[g.to]}`);
  if (groups.length === 1) return `Open ${days(groups[0])}, ${groups[0].span}.`;
  return `Open ${groups.map(g => `${days(g)} ${g.span}`).join(' · ')}.`;
}

export function stationsSummary(stations) {
  const active = (stations ?? []).filter(st => st.is_active !== false);
  if (!active.length) return 'No stations yet.';
  const names = active.map(st => st.name).filter(Boolean);
  return `${active.length} ${active.length === 1 ? 'station' : 'stations'}${names.length ? `: ${names.slice(0, 4).join(', ')}${names.length > 4 ? ` and ${names.length - 4} more` : ''}` : ''}.`;
}

const pct = v => { const n = Number.parseFloat(v); return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0; };

export function commissionSummary(studioCut, ownCut) {
  const a = pct(studioCut), b = pct(ownCut);
  if (a === b) return `The studio keeps ${a}% of every booking; the artist gets ${100 - a}%.`;
  return `The studio keeps ${a}% of studio bookings and walk-ins, and ${b}% of artists’ own and app bookings. The artist gets the rest.`;
}

const NOTICE = { 24: '24 hours', 48: '48 hours', 72: '3 days', 168: '7 days' };
const notice = h => NOTICE[h] ?? `${h} hours`;

export function policiesSummary({ depositRefundable, cancelWindow, rescheduleNotice }) {
  const cancel = depositRefundable
    ? `Clients get their deposit back if they cancel at least ${notice(cancelWindow)} before.`
    : 'You keep the deposit if a client cancels.';
  const move = rescheduleNotice < 0
    ? 'They can’t move a booking themselves.'
    : `They can move a booking once, up to ${notice(rescheduleNotice || 72)} before.`;
  return `${cancel} ${move}`;
}

export function remindersSummary({ sendReminder7d, sendReminder3d, sendReminder24h }) {
  const picked = [sendReminder7d && '7 days', sendReminder3d && '3 days', sendReminder24h && '24 hours'].filter(Boolean);
  if (!picked.length) return 'Clients get a booking confirmation email, and no reminders.';
  return `Clients get a booking confirmation, then a reminder ${picked.join(' and ')} before.`;
}

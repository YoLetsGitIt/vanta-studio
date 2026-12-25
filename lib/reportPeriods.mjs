// Reports' periods in plain words, each with the period it's compared with.
// Weeks start on Monday. A period still under way (This week, This month, This year) is
// compared with the same days of the one before, so a Tuesday isn't measured against a
// whole week. Dates are 'YYYY-MM-DD' in the studio's local calendar.

export const PERIODS = [
  { key: 'this_week', label: 'This week' },
  { key: 'last_week', label: 'Last week' },
  { key: 'this_month', label: 'This month' },
  { key: 'last_month', label: 'Last month' },
  { key: 'this_year', label: 'This year' },
  { key: 'custom', label: 'Custom' },
];

const pad = n => String(n).padStart(2, '0');
export const isoDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const monday = d => addDays(d, -((d.getDay() + 6) % 7));
const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
// The same day number in another month, kept inside that month (31 Mar → 28 Feb).
const sameDayIn = (year, month, day) => new Date(year, month, Math.min(day, new Date(year, month + 1, 0).getDate()));

// { start, end, prevStart, prevEnd, vs } for a period; custom needs start and end.
export function periodRange(key, today = new Date(), custom = {}) {
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const r = (start, end, prevStart, prevEnd, vs) => ({ start: isoDay(start), end: isoDay(end), prevStart: isoDay(prevStart), prevEnd: isoDay(prevEnd), vs });
  switch (key) {
    case 'this_week': {
      const s = monday(t);
      return r(s, t, addDays(s, -7), addDays(t, -7), 'vs last week');
    }
    case 'last_week': {
      const s = addDays(monday(t), -7);
      return r(s, addDays(s, 6), addDays(s, -7), addDays(s, -1), 'vs the week before');
    }
    case 'this_month': {
      const s = new Date(t.getFullYear(), t.getMonth(), 1);
      return r(s, t, new Date(t.getFullYear(), t.getMonth() - 1, 1), sameDayIn(t.getFullYear(), t.getMonth() - 1, t.getDate()), 'vs last month');
    }
    case 'last_month': {
      const s = new Date(t.getFullYear(), t.getMonth() - 1, 1);
      const e = new Date(t.getFullYear(), t.getMonth(), 0);
      return r(s, e, new Date(t.getFullYear(), t.getMonth() - 2, 1), new Date(t.getFullYear(), t.getMonth() - 1, 0), 'vs the month before');
    }
    case 'this_year': {
      const s = new Date(t.getFullYear(), 0, 1);
      return r(s, t, new Date(t.getFullYear() - 1, 0, 1), sameDayIn(t.getFullYear() - 1, t.getMonth(), t.getDate()), 'vs last year');
    }
    default: {
      const start = custom.start || isoDay(addDays(t, -6));
      const end = custom.end || isoDay(t);
      const len = daysBetween(start, end) + 1;
      const prevEnd = addDays(parse(start), -1);
      return { start, end, prevStart: isoDay(addDays(prevEnd, -(len - 1))), prevEnd: isoDay(prevEnd), vs: `vs the ${len} ${len === 1 ? 'day' : 'days'} before` };
    }
  }
}

// How a figure moved: { text, tone } where tone is 'good', 'bad' or null (no change, or
// nothing to compare). lowerIsBetter for no-shows and cancellations.
export function change(now, before, vs, { lowerIsBetter = false } = {}) {
  const a = Number(now) || 0, b = Number(before) || 0;
  if (before == null) return null;
  if (Math.abs(a - b) < 0.005) return { text: `Same ${vs.replace(/^vs /, 'as ')}`, tone: null, dir: 0 };
  const up = a > b;
  const tone = up !== lowerIsBetter ? 'good' : 'bad';
  if (b === 0) return { text: `Up from 0 ${vs}`, tone, dir: 1 };
  const pct = Math.round(Math.abs(a - b) / b * 100);
  return { text: `${up ? '↑' : '↓'} ${pct < 1 ? '<1' : pct}% ${vs}`, tone, dir: up ? 1 : -1 };
}

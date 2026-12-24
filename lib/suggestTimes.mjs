// Times to suggest in "Offer times": the artist's next open starts that fit the session
// length, one per day, from tomorrow. When the client said when they're free, times in
// their availability come first; if those don't give enough (a long custom piece may not
// fit their windows), the artist's other open times fill the rest.
//
// hoursFor(date 'YYYY-MM-DD') → the artist's hours here that day [{ start_time, end_time }]
// busy: [{ start, end }] (ISO strings or Dates), clientWindows: [{ day_of_week, start_time, end_time }]
// Returns [{ date, time, inClientTimes }] sorted by time.
import { overlapSpans } from './artist-days.mjs';

const pad = n => String(n).padStart(2, '0');
const toDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toHHMM = mins => `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`;
const minutesOf = hhmm => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + (m || 0); };
const endOf = hhmm => (String(hhmm).slice(0, 5) === '23:59' ? 1440 : minutesOf(hhmm));

// The first start in the spans with room for the whole session and no busy overlap.
function firstFit(date, spans, duration, busy, step) {
  const midnight = new Date(`${date}T00:00:00`).getTime();
  for (const span of spans) {
    for (let s = Math.ceil(span.start / step) * step; s + duration <= span.end; s += step) {
      const a = midnight + s * 60000, b = a + duration * 60000;
      if (!busy.some(x => x.s < b && x.e > a)) return s;
    }
  }
  return null;
}

export function suggestOpenTimes({ hoursFor, duration = 60, busy = [], clientWindows = [], earliestDate = '', count = 3, days = 42, step = 30, now = new Date() } = {}) {
  if (typeof hoursFor !== 'function' || !(duration > 0)) return [];
  const blocks = busy.map(x => ({ s: new Date(x.start).getTime(), e: new Date(x.end).getTime() })).filter(x => x.e > x.s);
  const preferred = [], other = [];
  const day = new Date(now); day.setHours(0, 0, 0, 0); day.setDate(day.getDate() + 1);
  for (let i = 0; i < days && preferred.length < count; i++, day.setDate(day.getDate() + 1)) {
    const date = toDate(day);
    if (earliestDate && date < earliestDate) continue;
    const hours = (hoursFor(date) ?? []).map(h => ({ start: minutesOf(h.start_time), end: endOf(h.end_time) })).filter(h => h.end > h.start);
    if (!hours.length) continue;
    const client = clientWindows.filter(w => w.day_of_week === day.getDay());
    if (client.length) {
      const both = overlapSpans(hoursFor(date), client);
      const s = firstFit(date, both, duration, blocks, step);
      if (s != null) { preferred.push({ date, time: toHHMM(s), inClientTimes: true }); continue; }
    }
    if (other.length < count) {
      const s = firstFit(date, hours, duration, blocks, step);
      if (s != null) other.push({ date, time: toHHMM(s), inClientTimes: false });
    }
  }
  const chosen = clientWindows.length ? [...preferred, ...other].slice(0, count) : other.slice(0, count);
  return chosen.sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));
}

// Every start time on one date (every `step` minutes) that fits the session inside the
// artist's hours without touching a busy time, and hasn't passed. → ['10:00', '10:30', …]
export function freeStartsOn({ date, hours = [], busy = [], duration = 60, step = 30, now = new Date() } = {}) {
  if (!date || !(duration > 0)) return [];
  const midnight = new Date(`${date}T00:00:00`).getTime();
  const blocks = busy.map(x => ({ s: new Date(x.start).getTime(), e: new Date(x.end).getTime() })).filter(x => x.e > x.s);
  const out = [];
  for (const h of hours) {
    const start = minutesOf(h.start_time), end = endOf(h.end_time);
    for (let s = Math.ceil(start / step) * step; s + duration <= end; s += step) {
      const a = midnight + s * 60000, b = a + duration * 60000;
      if (a <= now.getTime() || blocks.some(x => x.s < b && x.e > a)) continue;
      out.push(toHHMM(s));
    }
  }
  return [...new Set(out)].sort();
}

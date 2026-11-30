// Why an appointment's time is unusual, for a warning (it can still be booked): the studio
// is closed then, or the artist isn't working. Pure, so it's easy to test.
import { artistHoursOn } from './artist-days.mjs';

const mins = value => { const [h, m] = String(value ?? '').split(':').map(Number); return h * 60 + (m || 0); };
const endMins = value => (/^23:59/.test(String(value)) ? 1440 : mins(value));
const DAYS = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];

// hours: the studio's that day ({ open_time, close_time, is_closed }) or null if not set.
export function studioHoursWarning({ hours, start, duration = 0, clock }) {
  if (!hours) return null;
  if (hours.is_closed) return 'The studio is closed on this day.';
  if (!start) return null;
  const from = mins(start), to = from + duration;
  const open = mins(hours.open_time), close = endMins(hours.close_time);
  if (from < open || from >= close || to > close) return `Outside the studio’s hours (${clock(hours.open_time)} – ${clock(hours.close_time)}).`;
  return null;
}

// schedule, overrides: GET /artists/{id}/work-schedule. An artist who has set no hours at
// all gets no warning: nobody knows when they work.
export function artistHoursWarning({ name, schedule = [], overrides = [], studioId = '', date, start, duration = 0, clock }) {
  if (!date) return null;
  const override = overrides.find(row => String(row.date ?? '').slice(0, 10) === date);
  if (!schedule.length && !override) return null;
  const who = name || 'This artist';
  if (override?.is_blocked) return `${who} has this day off.`;
  const [anywhere] = artistHoursOn(schedule, overrides, '', date);
  if (!anywhere) return `${who} doesn’t work on ${DAYS[new Date(`${date}T00:00:00`).getDay()]}.`;
  const [here] = artistHoursOn(schedule, overrides, studioId, date);
  if (!here) return `${who} works at another studio this day.`;
  if (!start) return null;
  const from = mins(start), to = from + duration;
  if (from < mins(here.start_time) || to > endMins(here.end_time)) return `Outside ${who}’s hours (${clock(here.start_time)} – ${clock(here.end_time)}).`;
  return null;
}

// The hours a day's calendar shows: 8 am to 8 pm, stretched to fit its bookings.
export function dayHourRange(entries = [], from = 8, to = 20) {
  let start = from, end = to;
  for (const e of entries) {
    if (!e.chosenTime) continue;
    const at = new Date(e.chosenTime);
    const begin = at.getHours() * 60 + at.getMinutes();
    start = Math.min(start, Math.floor(begin / 60));
    end = Math.max(end, Math.min(24, Math.ceil((begin + (e.durationMins ?? 60)) / 60)));
  }
  return { start, end };
}

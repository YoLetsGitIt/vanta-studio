// Weekly availability windows: { day_of_week: 0-6 (0 = Sunday), start_time: 'HH:mm', end_time: 'HH:mm' }.

import { msg } from './form-i18n.mjs';

// Monday first, the way studios read a week.
// English names; the client forms show them with tr(name).
export const WEEK_DAYS = [
  { dow: 1, short: msg('Mon'), long: msg('Monday') },
  { dow: 2, short: msg('Tue'), long: msg('Tuesday') },
  { dow: 3, short: msg('Wed'), long: msg('Wednesday') },
  { dow: 4, short: msg('Thu'), long: msg('Thursday') },
  { dow: 5, short: msg('Fri'), long: msg('Friday') },
  { dow: 6, short: msg('Sat'), long: msg('Saturday') },
  { dow: 0, short: msg('Sun'), long: msg('Sunday') },
];

export function formatTime(hhmm) {
  if (!hhmm) return '';
  if (hhmm === '23:59') return 'midnight';
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'pm' : 'am';
  const h12 = h % 12 || 12;
  return m ? `${h12}:${String(m).padStart(2, '0')}${suffix}` : `${h12}${suffix}`;
}

// [{ day: 'Tuesday', times: '10am – 5pm, 7pm – 9pm' }, …] in Monday-first order.
export function describeAvailability(windows) {
  if (!Array.isArray(windows) || windows.length === 0) return [];
  return WEEK_DAYS
    .map(({ dow, long }) => {
      const times = windows
        .filter(w => w.day_of_week === dow)
        .sort((a, b) => a.start_time.localeCompare(b.start_time))
        .map(w => `${formatTime(w.start_time)} – ${formatTime(w.end_time)}`);
      return times.length ? { day: long, times: times.join(', ') } : null;
    })
    .filter(Boolean);
}

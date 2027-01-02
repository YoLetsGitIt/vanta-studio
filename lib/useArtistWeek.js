'use client';

// What the week calendars (Offer times, Edit booking) show about an artist: their weekly
// hours at this studio, their hours on each actual date (days off, changed hours and days at
// another studio applied, six months ahead), and when they're busy in the week shown:
// bookings here ("Booked") and at other studios or in Google Calendar ("Busy", time only).
// A booking being moved doesn't count against itself (excludeBookingId).
import { useCallback, useEffect, useState } from 'react';
import { getArtistWorkSchedule, getArtistBusy, getStudioScheduleRange } from '@/lib/api';
import { artistHoursOn } from '@/lib/artist-days.mjs';

const pad = n => String(n).padStart(2, '0');
const toDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function useArtistWeek({ artistId, studioId = '', weekStart, excludeBookingId }) {
  // null = loading.
  const [artistHours, setArtistHours] = useState(null);
  const [artistWeek, setArtistWeek] = useState({ schedule: [], overrides: [] });
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    if (!artistId) { setArtistHours(null); setArtistWeek({ schedule: [], overrides: [] }); return undefined; }
    let active = true;
    const from = new Date(), to = new Date(); to.setDate(to.getDate() + 183);
    getArtistWorkSchedule(artistId, toDate(from), toDate(to))
      .then(d => {
        if (!active) return;
        const rows = (d.schedule ?? []).filter(r => !studioId || !r.studio_id || r.studio_id === studioId);
        setArtistHours(rows.map(r => ({ day_of_week: r.day_of_week, start_time: String(r.start_time).slice(0, 5), end_time: String(r.end_time).slice(0, 5) })));
        setArtistWeek({ schedule: d.schedule ?? [], overrides: d.overrides ?? [] });
      })
      .catch(() => { if (active) { setArtistHours([]); setArtistWeek({ schedule: [], overrides: [] }); } });
    return () => { active = false; };
  }, [artistId, studioId]);

  // The artist's hours at this studio on a date, as windows for that day.
  const artistHoursFor = useCallback(date => {
    if (!date) return [];
    const dow = new Date(`${date}T00:00:00`).getDay();
    return artistHoursOn(artistWeek.schedule, artistWeek.overrides, studioId, date).map(h => ({ day_of_week: dow, ...h }));
  }, [artistWeek, studioId]);

  const weekTime = weekStart.getTime();
  useEffect(() => {
    if (!artistId) { setBusy(null); return undefined; }
    let active = true;
    setBusy(null);
    const start = new Date(weekTime);
    const to = new Date(start); to.setDate(to.getDate() + 7);
    const sorted = list => list.sort((a, b) => new Date(a.start) - new Date(b.start));
    getArtistBusy(artistId, start.toISOString(), to.toISOString(), excludeBookingId)
      .then(d => {
        if (!active) return;
        setBusy(sorted((d.busy ?? []).map((b, i) => ({ start: b.start, end: b.end, here: !!b.here, kind: b.kind || 'booking', id: b.booking_id || `busy-${i}` }))));
      })
      // An older server without the busy times: this studio's bookings only.
      .catch(() => {
        const last = new Date(start); last.setDate(last.getDate() + 6);
        return getStudioScheduleRange(toDate(start), toDate(last)).then(d => {
          if (!active) return;
          setBusy(sorted((d.entries ?? [])
            .filter(e => String(e.artistId) === String(artistId) && e.chosenTime && e.bookingId !== excludeBookingId && e.status !== 'cancelled')
            .map(e => ({ start: e.chosenTime, end: new Date(new Date(e.chosenTime).getTime() + (e.durationMins ?? 60) * 60000).toISOString(), here: true, kind: 'booking', id: e.bookingId }))));
        });
      })
      .catch(() => { if (active) setBusy([]); });
    return () => { active = false; };
  }, [artistId, excludeBookingId, weekTime]);

  return { artistHours, artistWeek, artistHoursFor, busy };
}

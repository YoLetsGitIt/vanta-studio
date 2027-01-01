'use client';

// The artist's free start times on the chosen day, as buttons: tap one to use it. Their
// hours at this studio that date, minus their bookings (here and elsewhere) and calendar.
import { useEffect, useState } from 'react';
import { getArtistBusy, getArtistWorkSchedule } from '@/lib/api';
import { artistHoursOn } from '@/lib/artist-days.mjs';
import { freeStartsOn } from '@/lib/suggestTimes.mjs';
import { formatTime } from '@/lib/availability';
import { formatDuration } from '@/lib/format';

const SHOWN = 8;

export default function FreeTimes({ artistId, date, duration, studioId = '', excludeBookingId = '', value, onPick }) {
  const [data, setData] = useState(null); // { key, hours, busy }
  const key = artistId && date ? `${artistId}|${date}|${excludeBookingId}` : '';
  const [all, setAll] = useState(false);
  useEffect(() => {
    if (!key) { setData(null); return undefined; }
    let live = true;
    const from = new Date(`${date}T00:00:00`), to = new Date(from); to.setDate(to.getDate() + 1);
    Promise.all([
      getArtistWorkSchedule(artistId, date, date).catch(() => ({ schedule: [], overrides: [] })),
      getArtistBusy(artistId, from.toISOString(), to.toISOString(), excludeBookingId).catch(() => ({ busy: [] })),
    ]).then(([work, busy]) => {
      if (!live) return;
      setData({ key, hours: artistHoursOn(work.schedule ?? [], work.overrides ?? [], studioId, date), busy: busy.busy ?? [] });
      setAll(false);
    });
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!key || !data || data.key !== key) return null;
  const starts = freeStartsOn({ date, hours: data.hours, busy: data.busy, duration });
  const shown = all ? starts : starts.slice(0, SHOWN);
  return (
    <div style={s.wrap}>
      <span id="free-times-label" style={s.label}>
        {!data.hours.length ? 'Not working here that day' : starts.length ? `Free for ${formatDuration(duration)}` : 'No free time that day'}
      </span>
      {starts.length > 0 && (
        <div role="group" aria-labelledby="free-times-label" style={s.chips}>
          {shown.map(t => (
            <button key={t} type="button" aria-pressed={value === t} onClick={() => onPick(t)} className="studio-free-time" style={{ ...s.chip, ...(value === t ? s.on : null) }}>
              {formatTime(t)}
            </button>
          ))}
          {starts.length > SHOWN && !all && <button type="button" onClick={() => setAll(true)} style={s.more}>+{starts.length - SHOWN} more</button>}
        </div>
      )}
    </div>
  );
}

const s = {
  wrap: { display: 'grid', gap: 6 },
  label: { fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)' },
  chips: { display: 'flex', flexWrap: 'wrap', gap: 6 },
  chip: { minHeight: 36, padding: '6px 12px', borderRadius: 999, borderWidth: '1px', borderStyle: 'solid', borderColor: 'var(--border)', background: 'var(--bg-input)', color: 'var(--text)', font: 'inherit', fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer' },
  on: { background: 'var(--accent)', color: 'var(--accent-contrast)', borderColor: 'var(--accent)' },
  more: { minHeight: 36, padding: '6px 10px', border: 0, background: 'none', color: 'var(--text-muted)', font: 'inherit', fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: 3 },
};

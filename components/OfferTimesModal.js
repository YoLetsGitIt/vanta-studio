'use client';

// "Offer times": the studio's one reply to a request. It sets the price and length and
// picks up to three times (suggested from the artist's next open times, in the client's
// availability when they gave it). The client is emailed a link to choose one; choosing
// books it (or asks for the deposit first, and paying confirms it). If none suit, the
// client says when they're free and the request comes back for new times.
import { useEffect, useRef, useState } from 'react';
import { bookingActions } from '@/lib/bookingActions';
import { hasArtist } from '@/lib/format';
import { getStudioArtists, checkOfferTimes, getArtistWorkSchedule, getStudioScheduleRange, getArtistBusy, offerRescheduleTimes } from '@/lib/api';
import { describeAvailability, formatTime } from '@/lib/availability';
import { showError } from '@/lib/feedback';
import Dialog from '@/components/ui/Dialog';
import Button from '@/components/ui/Button';
import Field, { Input, Select } from '@/components/ui/Field';
import OfferWeekView, { mondayOf } from '@/components/OfferWeekView';
import { artistHoursOn, overlapSpans } from '@/lib/artist-days.mjs';
import { TypeChips, lengthLabel, useTypePricing, withLength } from '@/components/TypePricing';
import { suggestOpenTimes } from '@/lib/suggestTimes.mjs';

const pad = n => String(n).padStart(2, '0');
const DURATIONS = [30, 60, 90, 120, 180, 240, 300, 360, 480];
const MAX_TIMES = 3;
const NO_ARTISTS = [];
const toDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toTime = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const minutes = hhmm => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + (m || 0); };

// The next few days (from tomorrow) that fall in the client's availability, at the window's start.
function suggestTimes(windows, count) {
  const out = [];
  if (!Array.isArray(windows) || !windows.length) return out;
  for (let i = 1; i <= 28 && out.length < count; i++) {
    const day = new Date(); day.setDate(day.getDate() + i);
    const w = windows.filter(x => x.day_of_week === day.getDay()).sort((a, b) => a.start_time.localeCompare(b.start_time))[0];
    if (w) out.push({ date: toDate(day), time: w.start_time.slice(0, 5) });
  }
  return out;
}

// True when the slot sits inside one of the client's weekly windows.
function withinAvailability(windows, date, time, duration) {
  if (!Array.isArray(windows) || !windows.length || !date || !time) return true;
  const dow = new Date(`${date}T00:00:00`).getDay();
  const start = minutes(time), end = start + duration;
  return windows.some(w => w.day_of_week === dow && minutes(w.start_time) <= start && end <= (w.end_time === '23:59' ? 1440 : minutes(w.end_time)));
}

// reschedule: offering new times for a booking whose client asked to move it. Same calendar,
// free times and checks; the artist and length stay as booked, and there's no price or deposit.
export default function OfferTimesModal({ booking, offer = null, artists: givenArtists = NO_ARTISTS, depositsReady = false, reschedule = false, onClose, onOffered }) {
  const [artists, setArtists] = useState(givenArtists);
  useEffect(() => {
    if (givenArtists.length) { setArtists(givenArtists); return; }
    getStudioArtists('approved').then(d => setArtists(d.artists ?? [])).catch(() => {});
  }, [givenArtists]);
  const windows = booking?.availability_windows ?? [];
  const availability = describeAvailability(windows);
  const bookingArtistId = offer?.artist_id ?? booking?.artist_id ?? booking?.artistId;

  const [artistId, setArtistId] = useState('');
  const [rows, setRows] = useState(() => {
    if (offer?.times?.length) return offer.times.map(t => { const d = new Date(t); return { date: toDate(d), time: toTime(d) }; });
    // Until an artist is chosen: the client's next free day, if they gave availability.
    const suggested = suggestTimes(windows, 1);
    return suggested.length ? suggested : [{ date: '', time: '11:00' }];
  });
  // Until the studio changes a time, the options follow the artist's open times (and move
  // with the artist and length). An existing offer is the studio's own choice.
  const touched = useRef(Boolean(offer?.times?.length));
  const [suggested, setSuggested] = useState(false);
  // Week shown in the calendar: the week of the first option, or this week.
  const [weekStart, setWeekStart] = useState(() => mondayOf(rows[0]?.date ? new Date(`${rows[0].date}T00:00:00`) : new Date()));
  const [duration, setDuration] = useState(60);
  const [quote, setQuote] = useState('');
  const [deposit, setDeposit] = useState(false);
  const [depositAmount, setDepositAmount] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    const known = hasArtist(bookingArtistId) && artists.some(a => String(a.artistId ?? a.artist_id ?? a.id) === String(bookingArtistId));
    // The request's artist, or the only artist at the studio.
    const only = artists.length === 1 ? String(artists[0].artistId ?? artists[0].artist_id ?? artists[0].id) : '';
    // A reschedule keeps the booked artist, whether or not they're in the list.
    setArtistId(current => current || (reschedule && hasArtist(bookingArtistId) ? String(bookingArtistId) : known ? String(bookingArtistId) : only));
  }, [bookingArtistId, artists, reschedule]);
  useEffect(() => {
    setDuration(offer?.duration_minutes ?? booking?.proposed_duration_minutes ?? booking?.duration_minutes ?? 60);
    const q = offer?.estimated_quote ?? booking?.estimated_quote;
    setQuote(q ? String(q) : '');
    const dep = offer ? offer.deposit_amount : booking?.deposit_amount;
    if (dep) { setDeposit(true); setDepositAmount(String(dep)); }
  }, [booking, offer]);

  // The chosen artist's weekly hours at this studio and their bookings over the next
  // four weeks, shown beside the client's availability. null = loading.
  const [artistHours, setArtistHours] = useState(null);
  // The full weekly schedule (every studio) and date overrides (days off, changed hours,
  // a day at another studio) for the next six months: the calendar shows the artist's
  // hours here on each actual date.
  const [artistWeek, setArtistWeek] = useState({ schedule: [], overrides: [] });
  const [artistBookings, setArtistBookings] = useState(null);
  const studioId = booking?.studio_id ?? '';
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
  const artistHoursFor = date => {
    if (!date) return [];
    const dow = new Date(`${date}T00:00:00`).getDay();
    return artistHoursOn(artistWeek.schedule, artistWeek.overrides, studioId, date).map(h => ({ day_of_week: dow, ...h }));
  };
  // When the artist is busy that week: bookings here ("Booked"), and bookings at other
  // studios or Google Calendar events ("Busy", time only). [{ start, end, here, kind, id }]
  useEffect(() => {
    if (!artistId) { setArtistBookings(null); return undefined; }
    let active = true;
    setArtistBookings(null);
    const to = new Date(weekStart); to.setDate(to.getDate() + 7);
    const sorted = list => list.sort((a, b) => new Date(a.start) - new Date(b.start));
    getArtistBusy(artistId, weekStart.toISOString(), to.toISOString(), booking?.id)
      .then(d => {
        if (!active) return;
        setArtistBookings(sorted((d.busy ?? []).map((b, i) => ({ start: b.start, end: b.end, here: !!b.here, kind: b.kind || 'booking', id: b.booking_id || `busy-${i}` }))));
      })
      // An older server without the busy times: this studio's bookings only.
      .catch(() => {
        const last = new Date(weekStart); last.setDate(last.getDate() + 6);
        return getStudioScheduleRange(toDate(weekStart), toDate(last)).then(d => {
          if (!active) return;
          setArtistBookings(sorted((d.entries ?? [])
            .filter(e => String(e.artistId) === String(artistId) && e.chosenTime && e.bookingId !== booking?.id && e.status !== 'cancelled')
            .map(e => ({ start: e.chosenTime, end: new Date(new Date(e.chosenTime).getTime() + (e.durationMins ?? 60) * 60000).toISOString(), here: true, kind: 'booking', id: e.bookingId }))));
        });
      })
      .catch(() => { if (active) setArtistBookings([]); });
    return () => { active = false; };
  }, [artistId, booking?.id, weekStart.getTime()]); // eslint-disable-line react-hooks/exhaustive-deps

  // The artist's busy times over the next six weeks, for suggesting open times. null = loading.
  const [rangeBusy, setRangeBusy] = useState(null);
  useEffect(() => {
    if (!artistId || touched.current) { setRangeBusy(null); return undefined; }
    let active = true;
    setRangeBusy(null);
    const from = new Date(), to = new Date(); to.setDate(to.getDate() + 43);
    getArtistBusy(artistId, from.toISOString(), to.toISOString(), booking?.id)
      .then(d => { if (active) setRangeBusy((d.busy ?? []).map(b => ({ start: b.start, end: b.end }))); })
      .catch(() => { if (active) setRangeBusy([]); }); // the live check below still catches clashes
    return () => { active = false; };
  }, [artistId, booking?.id]);
  const earliestDate = booking?.earliest_date ? String(booking.earliest_date).slice(0, 10) : '';
  const openTimes = artistId && artistHours !== null && rangeBusy !== null
    ? suggestOpenTimes({ hoursFor: artistHoursFor, duration, busy: rangeBusy, clientWindows: windows, earliestDate, count: MAX_TIMES })
    : [];
  const openKey = openTimes.map(s => `${s.date}T${s.time}`).join(',');
  useEffect(() => {
    if (touched.current || !openTimes.length) return;
    setRows(openTimes.map(({ date, time }) => ({ date, time })));
    setWeekStart(mondayOf(new Date(`${openTimes[0].date}T00:00:00`)));
    setSuggested(true);
  }, [openKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const touch = () => { touched.current = true; setSuggested(false); };

  // The first date from today when the artist (here) and the client are both free, for
  // jumping to it when the week shown has none. Looks six months ahead.
  const findShared = from => {
    if (!windows.length || !(artistWeek.schedule.length || artistWeek.overrides.length)) return null;
    const day = new Date(Math.max(from.getTime(), Date.now())); day.setHours(0, 0, 0, 0);
    for (let i = 0; i < 183; i++, day.setDate(day.getDate() + 1)) {
      const date = toDate(day);
      if (overlapSpans(artistHoursFor(date), windows.filter(w => w.day_of_week === day.getDay())).some(span => span.end - span.start >= duration)) return date;
    }
    return null;
  };
  const artistHoursList = describeAvailability(artistHours ?? []);
  const clientDays = new Set(windows.map(w => w.day_of_week));
  const bothFree = new Set((artistHours ?? []).filter(h => clientDays.has(h.day_of_week)).map(h => h.day_of_week));
  const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  const setRow = (i, patch) => {
    touch();
    setRows(list => list.map((row, j) => (j === i ? { ...row, ...patch } : row)));
    // Show the week of a date typed into an option.
    if (patch.date) setWeekStart(mondayOf(new Date(`${patch.date}T00:00:00`)));
  };
  function addRow() {
    touch();
    setRows(list => {
      if (list.length >= MAX_TIMES) return list;
      const taken = new Set(list.map(r => r.date));
      const next = [...openTimes, ...suggestTimes(windows, 10)].find(s => !taken.has(s.date));
      return [...list, next ?? { date: '', time: list.at(-1)?.time || '11:00' }];
    });
  }

  // Removing the last option leaves an empty one to fill in (there's always at least one).
  function removeRow(i) {
    touch();
    setRows(list => (list.length > 1 ? list.filter((_, j) => j !== i) : [{ date: '', time: list[0]?.time || '11:00' }]));
  }

  // Tapping the calendar fills the first option without a date, or adds one (up to three).
  function pickFromWeek(date, time) {
    touch();
    setRows(list => {
      const empty = list.findIndex(r => !r.date);
      if (empty >= 0) return list.map((r, j) => (j === empty ? { date, time } : r));
      return list.length < MAX_TIMES ? [...list, { date, time }] : list;
    });
  }

  const pricing = useTypePricing({ booking, artistId, duration, setDuration, setQuote, setDeposit, setDepositAmount, depositsReady });
  // A request made for an appointment type: start from its length, price and deposit.
  const typeApplied = useRef(false);
  useEffect(() => {
    if (typeApplied.current || offer || booking?.estimated_quote || booking?.proposed_duration_minutes) return;
    const type = booking?.appointment_type_id ? pricing.byId[booking.appointment_type_id] : null;
    if (!type) return;
    typeApplied.current = true;
    pricing.apply(type);
  }, [pricing.byId, booking?.appointment_type_id]); // eslint-disable-line react-hooks/exhaustive-deps
  const quoteNum = quote ? Number(quote) : null;
  const depositNum = deposit && depositAmount ? Number(depositAmount) : null;
  const depositInvalid = deposit && (!depositNum || depositNum <= 0 || (quoteNum > 0 && depositNum > quoteNum));
  const slots = rows.map(r => (r.date && r.time ? new Date(`${r.date}T${r.time}:00`) : null));
  const keys = slots.map(d => d?.getTime());
  const duplicate = i => keys[i] != null && keys.indexOf(keys[i]) !== i;
  const past = i => slots[i] && slots[i].getTime() <= Date.now();

  // Live check: is the artist free at each time? Same rule the server applies on send.
  // artistFree maps a slot's timestamp to { state: 'checking' | 'free' | 'taken', message }.
  const [artistFree, setArtistFree] = useState({});
  const checkable = slots.map((d, i) => (d && !past(i) && !duplicate(i) ? d : null));
  const checkKey = `${artistId}|${duration}|${checkable.map(d => d?.getTime() ?? '').join(',')}`;
  useEffect(() => {
    const times = checkable.filter(Boolean);
    if (!artistId || !times.length || !booking?.id) { setArtistFree({}); return undefined; }
    setArtistFree(prev => Object.fromEntries(times.map(d => [d.getTime(), prev[d.getTime()]?.state ? { ...prev[d.getTime()], state: 'checking' } : { state: 'checking' }])));
    let active = true;
    const timer = setTimeout(() => {
      checkOfferTimes(booking.id, { artistId, durationMinutes: duration, times: times.map(d => d.toISOString()) })
        .then(results => {
          if (!active) return;
          setArtistFree(Object.fromEntries(times.map((d, i) => [d.getTime(), results[i]?.available === false
            ? { state: 'taken', message: results[i].message || 'The artist isn’t free then.' }
            : { state: 'free' }])));
        })
        // If the check fails, the server still checks when sending.
        .catch(() => { if (active) setArtistFree({}); });
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [checkKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const taken = i => artistFree[keys[i]]?.state === 'taken';
  // Say what's stopping the send instead of leaving the button greyed out unexplained.
  const blocker = !artistId ? 'Choose an artist to send these times.'
    : !slots.every(Boolean) ? 'Add a date and start time for each option.'
    : slots.some((_, i) => duplicate(i)) ? 'Two options are the same time.'
    : slots.some((_, i) => past(i)) ? 'One of the times has already passed.'
    : slots.some((_, i) => taken(i)) ? 'The artist isn’t free at one of these times. Change it before sending.'
    : !reschedule && depositInvalid ? (quoteNum > 0 && depositNum > quoteNum ? 'The deposit can’t be more than the price.' : 'Enter the deposit amount.')
    : '';
  const ready = !blocker;

  async function submit() {
    if (saving || !ready) return;
    setErrorMessage('');
    setSaving(true);
    try {
      if (reschedule) {
        const times = slots.map(d => d.toISOString());
        await offerRescheduleTimes(booking.id, times);
        await onOffered?.(booking.id, { times });
        onClose();
        return;
      }
      const result = await bookingActions.offerTimes(booking.id, {
        artistId, times: slots.map(d => d.toISOString()), durationMinutes: duration,
        estimatedQuote: quoteNum, depositRequired: deposit, depositAmount: depositNum,
      });
      await pricing.saveType(booking.id);
      await onOffered?.(booking.id, result);
      onClose();
    } catch (error) {
      setErrorMessage(error?.message || 'Could not send these times. Please try again.');
      showError(error);
    } finally {
      setSaving(false);
    }
  }

  const clientName = booking?.requester_name || 'the client';
  // Google Calendar events aren't checked by the server (they only warn): an option in one.
  const calendarBusy = row => {
    if (!row.date || !row.time) return false;
    const start = new Date(`${row.date}T${row.time}:00`).getTime(), end = start + duration * 60000;
    return (artistBookings ?? []).some(b => b.kind === 'calendar' && new Date(b.start).getTime() < end && new Date(b.end).getTime() > start);
  };
  const artistName = artists.find(a => String(a.artistId ?? a.artist_id ?? a.id) === String(artistId))?.name;
  return (
    <Dialog
      title={reschedule ? 'Offer new times' : offer ? 'Change offered times' : 'Offer times'}
      description={reschedule
        ? `Pick up to three times. ${clientName} gets them by email and picks one. Moving it uses up their one free reschedule; the deposit moves with it.`
        : `Set the length and price, and pick up to three times. ${clientName} gets one email and picks a time${deposit ? ', then pays the deposit to confirm' : ', which books it'}. If none suit, they can tell you when they’re free.`}
      onClose={onClose}
      dismissDisabled={saving}
      maxWidth={680}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button disabled={!ready} loading={saving} loadingLabel="Sending…" onClick={submit}>
            {rows.length > 1 ? `Send ${rows.length} times` : 'Send time'}
          </Button>
        </>
      )}
    >
      <fieldset disabled={saving} style={{ display: 'grid', gap: 'var(--space-4)', margin: 0, padding: 0, border: 0, minWidth: 0 }}>
        {/* The length sets how big each option is on the calendar, so it sits up here. */}
        <div style={o.pair}>
          <Field label="Artist" required>
            <Select value={artistId} onChange={e => setArtistId(e.target.value)} aria-label="Artist" disabled={reschedule}>
              <option value="">Choose an artist</option>
              {reschedule && artistId && !artists.some(a => String(a.artistId ?? a.artist_id ?? a.id) === artistId) && <option value={artistId}>{booking?.artist_name || 'The booked artist'}</option>}
              {artists.map(artist => {
                const id = artist.artistId ?? artist.artist_id ?? artist.id;
                return <option key={id} value={id}>{artist.name}</option>;
              })}
            </Select>
          </Field>
          <Field label="Duration">
            <Select value={duration} onChange={e => setDuration(Number(e.target.value))} aria-label="Duration" disabled={reschedule}>
              {withLength(DURATIONS, duration).map(m => <option key={m} value={m}>{lengthLabel(m)}</option>)}
            </Select>
          </Field>
        </div>
        {!reschedule && <TypeChips pricing={pricing} />}
        {artistId ? (
          <OfferWeekView
            weekStart={weekStart}
            onWeekChange={setWeekStart}
            clientWindows={windows}
            artistHours={artistHours ?? []}
            artistHoursFor={artistHoursFor}
            busy={artistBookings ?? []}
            findShared={findShared}
            artistName={artistName}
            clientName={clientName === 'the client' ? 'the client' : clientName.split(' ')[0]}
            options={rows}
            duration={duration}
            onPick={pickFromWeek}
            onMove={(i, date, time) => setRow(i, { date, time })}
            onRemove={removeRow}
            canPick={rows.some(r => !r.date) || rows.length < MAX_TIMES}
          />
        ) : (
          <p style={o.choose}>Choose an artist to see their availability and {clientName === 'the client' ? 'the client’s' : `${clientName.split(' ')[0]}’s`} side by side.</p>
        )}
        {/* The same information as text, for screen readers. */}
        <div className="sr-only">
          {availability.length > 0 && (
            <section aria-label="Client's weekly availability">
              {availability.map(a => <p key={a.day}>{a.day}: {a.times}</p>)}
            </section>
          )}
          {artistId && (
            <section aria-label="Artist's availability">
              {artistHoursList.map(a => <p key={a.day}>{a.day}: {a.times}{bothFree.has(DAY_NAMES.indexOf(a.day)) ? ', both free' : ''}</p>)}
              {(artistBookings ?? []).map(e => {
                const start = new Date(e.start), end = new Date(e.end);
                return <p key={e.id}>{e.here ? 'Booked' : 'Busy'} {start.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' })}, {formatTime(toTime(start))} – {formatTime(toTime(end))}</p>;
              })}
            </section>
          )}
        </div>
        <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
          {suggested && (
            <p role="status" style={o.suggested}>
              {windows.length
                ? `${artistName || 'The artist'}’s next open times for ${lengthLabel(duration).toLowerCase()}, in ${clientName === 'the client' ? 'the client’s' : `${clientName.split(' ')[0]}’s`} availability where it fits. Change any of them on the calendar.`
                : `${artistName || 'The artist'}’s next open times for ${lengthLabel(duration).toLowerCase()}. Change any of them on the calendar.`}
            </p>
          )}
          {rows.map((row, i) => {
            const outside = !withinAvailability(windows, row.date, row.time, duration);
            const live = artistFree[keys[i]];
            // Hours on that date: a day off or a day at another studio counts as outside them.
            const dayHours = artistHoursFor(row.date);
            const offHours = (artistWeek.schedule.length > 0 || artistWeek.overrides.length > 0) && !!row.date && !!row.time
              && (dayHours.length === 0 || !withinAvailability(dayHours, row.date, row.time, duration));
            const note = duplicate(i) ? 'Same as another option.' : past(i) ? 'This time has passed.' : live?.state === 'taken' ? live.message
              : outside && offHours ? 'Outside their availability and the artist’s hours.' : outside ? 'Outside their availability.' : offHours ? 'Outside the artist’s hours.' : null;
            const danger = duplicate(i) || past(i) || live?.state === 'taken';
            return (
              <div key={i} style={o.option}>
                <div style={o.optionRow}>
                  {/* The same number as the option on the calendar. */}
                  <span style={o.badge} aria-hidden="true">{i + 1}</span>
                  <span className="sr-only">Option {i + 1}</span>
                  <Input type="date" value={row.date} onChange={e => setRow(i, { date: e.target.value })} aria-label={`Option ${i + 1} date`} />
                  <Input type="time" step="900" value={row.time} onChange={e => setRow(i, { time: e.target.value })} aria-label={`Option ${i + 1} start time`} />
                  {rows.length > 1 ? (
                    <button type="button" className="offer-remove" style={o.remove} onClick={() => removeRow(i)} aria-label={`Remove option ${i + 1}`} title="Remove">
                      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="m3.5 3.5 7 7m0-7-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
                    </button>
                  ) : <span aria-hidden="true" />}
                </div>
                {note && <span role={danger ? 'alert' : undefined} style={{ ...o.note, color: danger ? 'var(--color-danger)' : 'var(--color-warning, #e0a84f)' }}>{note}</span>}
                {!note && calendarBusy(row) && <span style={{ ...o.note, color: 'var(--color-warning, #e0a84f)' }}>Their calendar shows them busy then.</span>}
                {!note && !calendarBusy(row) && live?.state === 'free' && <span style={{ ...o.note, color: 'var(--color-success)' }}>✓ Artist is free</span>}
                {!note && live?.state === 'checking' && <span style={{ ...o.note, color: 'var(--text-muted)' }}>Checking the artist’s schedule…</span>}
              </div>
            );
          })}
          {rows.length < MAX_TIMES && (
            <Button variant="secondary" size="sm" onClick={addRow} style={{ justifySelf: 'start' }}>+ Add another time</Button>
          )}
        </div>

        {!reschedule && (<>
        <Field label="Price" hint={pricing.hint || 'Shown to the client as an estimate.'}>
          <Input type="number" inputMode="decimal" min="0" step="0.01" value={quote} onChange={e => { setQuote(e.target.value); pricing.quoteTyped(); }} placeholder="e.g. 350" aria-label="Price" />
        </Field>
        {depositsReady ? (
          <>
            <label style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', minHeight: 44, cursor: 'pointer', fontSize: '0.875rem', color: 'var(--text-muted)' }}>
              <input type="checkbox" checked={deposit} onChange={e => setDeposit(e.target.checked)} style={{ accentColor: 'var(--accent)', width: 18, height: 18 }} />
              Require a deposit to lock it in
            </label>
            {deposit && (
              <Field label="Deposit amount ($)" hint={depositInvalid && quoteNum > 0 && depositNum > quoteNum ? 'The deposit can’t be more than the price.' : 'After choosing a time the client pays this to confirm.'}>
                <Input type="number" inputMode="decimal" min="0" step="0.01" value={depositAmount} onChange={e => setDepositAmount(e.target.value)} placeholder="0.00" aria-label="Deposit amount" />
              </Field>
            )}
          </>
        ) : (
          <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-ghost)' }}>To ask for a deposit, add Stripe, PayID or bank transfer in Settings → Payments.</p>
        )}
        </>)}
      </fieldset>
      {blocker && <p role="status" style={{ margin: 'var(--space-3) 0 0', color: 'var(--color-warning, #e0a84f)', fontSize: '0.875rem' }}>{blocker}</p>}
      {errorMessage && <p role="alert" style={{ margin: 'var(--space-3) 0 0', color: 'var(--color-danger)', fontSize: '0.875rem' }}>{errorMessage}</p>}
    </Dialog>
  );
}

const o = {
  choose: { margin: 0, padding: '12px 14px', borderRadius: 10, background: 'var(--bg-input)', border: '1px dashed var(--border)', fontSize: '0.875rem', color: 'var(--text-muted)' },
  availability: { display: 'grid', gap: 2, alignContent: 'start', padding: '10px 12px', borderRadius: 10, background: 'var(--bg-input)', border: '1px solid var(--border)', fontSize: '0.875rem', color: 'var(--text-muted)' },
  availabilityTitle: { fontSize: '0.75rem', fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--text-secondary)', marginBottom: 2 },
  availabilityRow: { lineHeight: 1.5 },
  pair: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 'var(--space-3)' },
  option: { display: 'grid', gap: 6 },
  optionRow: { display: 'grid', gridTemplateColumns: '26px minmax(0, 1.3fr) minmax(0, 1fr) 36px', alignItems: 'center', gap: 'var(--space-2, 8px)' },
  badge: { width: 26, height: 26, borderRadius: 6, display: 'grid', placeItems: 'center', background: 'var(--accent)', color: 'var(--accent-contrast)', fontSize: '0.8rem', fontWeight: 800 },
  remove: { width: 36, height: 36, display: 'grid', placeItems: 'center', background: 'none', border: 0, borderRadius: 8, padding: 0, color: 'var(--text-muted)', cursor: 'pointer', fontFamily: 'inherit' },
  note: { fontSize: '0.8125rem', paddingLeft: 34 },
  suggested: { margin: 0, fontSize: '0.8125rem', color: 'var(--text-muted)' },
};

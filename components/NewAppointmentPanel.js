'use client';

import DateOfBirthInput from '@/components/ui/DateOfBirthInput';
import { useState, useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { createManualBooking, generateConsentLink, getStudioSchedule } from '@/lib/api';
import { useStationAvailability } from '@/lib/useStationAvailability';
import { useNewAppointmentData } from '@/lib/useNewAppointmentData';
import { DEPOSIT_METHODS } from '@/components/MarkDepositReceivedButton';
import { invalidatePrefix } from '@/lib/cache';
import { formatDob, ageFromDob } from '@/lib/format';
import { useLanguage } from '@/lib/i18n';
import { requestConfirmation, showError, showFeedback } from '@/lib/feedback';
import { bookingActions } from '@/lib/bookingActions';
import { formatTypeLength, offeredBy, priceBasis, priceFor, useAppointmentTypes, useArtistRates } from '@/lib/appointmentTypes';
import Button from '@/components/ui/Button';
import styles from './NewAppointmentPanel.module.css';

const DURATION_OPTIONS = [
  { label: '30 min', value: 30 },
  { label: '1 hr',   value: 60 },
  { label: '1.5 hr', value: 90 },
  { label: '2 hr',   value: 120 },
  { label: '2.5 hr', value: 150 },
  { label: '3 hr',   value: 180 },
  { label: '4 hr',   value: 240 },
  { label: '5 hr',   value: 300 },
  { label: '6 hr',   value: 360 },
  { label: '8 hr',   value: 480 },
];

function nextAppointmentSlot() {
  const d = new Date();
  d.setMinutes(d.getMinutes() >= 30 ? 60 : 30, 0, 0);
  return { date: d.toLocaleDateString('en-CA'), time: d.toTimeString().slice(0, 5) };
}

function getDefaultSizeUnit() {
  if (typeof navigator === 'undefined') return 'cm';
  try {
    const region = new Intl.Locale(navigator.language).region ?? '';
    return ['US', 'LR', 'MM'].includes(region) ? 'in' : 'cm';
  } catch {
    return 'cm';
  }
}

const selectStyle = {
  background: 'var(--appointment-input, var(--bg-input))',
  border: '1px solid var(--border-strong)',
  borderRadius: 9, padding: '0.65rem 0.75rem', minHeight: 44,
  fontSize: '0.875rem', color: 'var(--text)',
  width: '100%', boxSizing: 'border-box', colorScheme: 'inherit', cursor: 'pointer',
};

// Converts "HH:MM" (24h) ↔ {h12, minute, ampm} for display
function parse24(val) {
  const [hStr, mStr] = (val || '09:00').split(':');
  const h24 = parseInt(hStr, 10);
  return {
    h12: h24 === 0 ? 12 : h24 > 12 ? h24 - 12 : h24,
    minute: mStr || '00',
    ampm: h24 >= 12 ? 'PM' : 'AM',
  };
}

function to24(h12, minute, ampm) {
  let h = h12 % 12;
  if (ampm === 'PM') h += 12;
  return String(h).padStart(2, '0') + ':' + minute;
}

function TimeSelect({ value, onChange, label }) {
  const { h12, minute, ampm } = parse24(value);
  const hours = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  const minutes = ['00', '15', '30', '45'];
  return (
    <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
      <select
        aria-label={`${label} hour`}
        style={{ ...selectStyle, flex: 1 }}
        value={h12}
        onChange={e => onChange(to24(Number(e.target.value), minute, ampm))}
      >
        {hours.map(h => <option key={h} value={h}>{h}</option>)}
      </select>
      <span style={{ color: 'var(--text-ghost)', fontSize: '1rem', flexShrink: 0 }}>:</span>
      <select
        aria-label={`${label} minutes`}
        style={{ ...selectStyle, flex: 1 }}
        value={minute}
        onChange={e => onChange(to24(h12, e.target.value, ampm))}
      >
        {minutes.map(m => <option key={m} value={m}>{m}</option>)}
      </select>
      <select
        aria-label={`${label} AM or PM`}
        style={{ ...selectStyle, flex: 1 }}
        value={ampm}
        onChange={e => onChange(to24(h12, minute, e.target.value))}
      >
        <option value="AM">AM</option>
        <option value="PM">PM</option>
      </select>
    </div>
  );
}

// One step of the form. Only the step to do now is open; finished steps fold into a line
// saying what was chosen, and upcoming steps show just their heading. Any folded step opens
// when clicked. A step stays open while someone is typing in it.
function FormSection({ id, step, title, state, done, summary, missing = [], expanded, onToggle, onTyping, onPicked, children }) {
  const stateClass = state === 'active' ? styles.stepActive : state === 'done' ? styles.stepDone : styles.stepUpcoming;
  const canToggle = true;
  const unfinished = !done && missing.length > 0;
  const cross = unfinished && (
    <span className={styles.missingIcon} role="img" aria-label="Not finished">
      <svg viewBox="0 0 16 16" width="10" height="10" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
    </span>
  );
  const tick = done && (
    <span className={styles.doneTick} role="img" aria-label="Complete">
      <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path className={styles.tickPath} d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </span>
  );
  const heading = (
    <>
      <span className={styles.sectionHeadText}>
        <h2 id={id} className={styles.sectionTitle}>{title}</h2>
        {!expanded && unfinished && <span className={styles.sectionMissing}>Missing {missing.join(', ')}</span>}
        {!expanded && !unfinished && summary && <span className={styles.sectionSummary}>{summary}</span>}
      </span>
      <span className={styles.sectionHeadEnd}>
        {/* Open by hand: the tick turns into a fold arrow. Payment stays open on its own,
            so it keeps its tick beside the arrow. */}
        {canToggle && expanded && step === 'payment' && tick}
        {canToggle && expanded ? (
          <span className={styles.collapseIcon} aria-hidden="true">
            <svg viewBox="0 0 16 16" width="12" height="12"><path d="M4 10l4-4 4 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </span>
        ) : (tick || cross)}
      </span>
    </>
  );
  const typing = event => event.target.matches?.('input:not([type=checkbox]):not([type=radio]), textarea');
  return (
    <section
      className={`${styles.section} ${stateClass} ${expanded ? styles.open : styles.folded} ${!expanded && unfinished ? styles.unfinished : ''}`}
      aria-labelledby={id} data-step={step} aria-current={state === 'active' ? 'step' : undefined}
      onFocus={event => { if (typing(event)) onTyping(step); }}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) onTyping(null, step); }}
      onClickCapture={event => { if (event.target.closest?.('[role=radio]')) onPicked(step); }}
    >
      {canToggle
        ? <button type="button" className={styles.sectionHead} aria-expanded={expanded} aria-label={`${expanded ? 'Fold' : 'Open'} ${typeof title === 'string' ? title : ''}`.trim()} onClick={onToggle}>{heading}</button>
        : <div className={styles.sectionHead}>{heading}</div>}
      <div className={styles.sectionBody} inert={!expanded}>
        <div className={styles.sectionInner}>{children}</div>
      </div>
    </section>
  );
}

// "1999-09-09" → "27 yrs", or null without a valid date of birth.
function ageOf(dob) {
  const age = ageFromDob(dob);
  return age == null ? null : `${age} yrs`;
}

// "09:00:00" → "9:00 am"
function clockLabel(value) {
  const [h, m] = String(value ?? '').split(':').map(Number);
  if (!Number.isFinite(h)) return value ?? '';
  const at = new Date(2000, 0, 1, h, m || 0);
  return at.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' });
}

const PANEL_SLIDE_MS = 250;
const PANEL_SLIDE = `transform ${PANEL_SLIDE_MS}ms cubic-bezier(0.4,0,0.2,1)`;

export default function NewAppointmentPanel({ open, onClose, onCreated, initialBookingType = 'personal', initialSlot = null }) {
  const { t } = useLanguage();
  const router = useRouter();
  const panelRef = useRef(null);
  const closeButtonRef = useRef(null);
  const previouslyFocusedRef = useRef(null);
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);

  // ── Client
  const [smsOptIn, setSMSOptIn] = useState(false);
  const [clientMode, setClientMode] = useState('search');
  const [clientSearch, setClientSearch] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const [selectedClient, setSelectedClient] = useState(null);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientDob, setClientDob] = useState('');

  // ── Booking
  const [artistId, setArtistId] = useState('');
  const [bookingDate, setBookingDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [durationMins, setDurationMins] = useState(0); // 0 until the studio picks one
  const [stationId, setStationId] = useState('');
  // The schedule is pre-filled with the next free slot, so it only counts as done once the
  // studio sets or changes something there (or picked the time by clicking the calendar).
  const [scheduleTouched, setScheduleTouched] = useState(false);

  // ── Details
  const [size, setSize] = useState('');
  const [sizeUnit, setSizeUnit] = useState(getDefaultSizeUnit);
  const [appointmentType, setAppointmentType] = useState(null); // 'tattoo' | 'piercing', chosen by the studio
  // One of the studio's own appointment types (Settings): fills in length, price and deposit.
  const { active: allPresets } = useAppointmentTypes();
  // The chosen artist's types (their own and the shared ones they do).
  const presetKind = appointmentType === 'piercing' || appointmentType === 'tattoo' ? appointmentType : null;
  const presets = offeredBy(allPresets, artistId, presetKind);
  const { byArtist: artistRates } = useArtistRates();
  // While true, the price follows the type and the artist's rate; typing a price stops it.
  const [priceFromRate, setPriceFromRate] = useState(false);
  const [presetId, setPresetId] = useState(null);
  // Another artist (or a piercing instead of a tattoo) the picked type isn't for: unpick it (what it filled in stays).
  useEffect(() => {
    if (presetId && !offeredBy(allPresets, artistId, presetKind).some(type => type.id === presetId)) setPresetId(null);
  }, [artistId, presetKind]); // eslint-disable-line react-hooks/exhaustive-deps
  const isPiercing = appointmentType === 'piercing';
  const [retouch, setRetouch] = useState(false);

  // ── Pricing
  const [finalPrice, setFinalPrice] = useState('');
  const [depositAmount, setDepositAmount] = useState('');
  const [depositMode, setDepositMode] = useState(null); // 'none' | 'later' | 'paid'; nothing chosen means no deposit
  const [depositMethod, setDepositMethod] = useState(null); // how an already-paid deposit was paid
  const [daySchedule, setDaySchedule] = useState([]);
  const [scheduleError, setScheduleError] = useState('');

  // Distinct analytics sources: studio appointment, walk-in, or artist personal.
  const [bookingType, setBookingType] = useState(null); // 'studio' | 'walkin' | 'personal'

  // ── Notes
  const [notes, setNotes] = useState('');

  // ── Remote data
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const { artists, stations: allStations, hours: studioHours, clients: pastClients, stripeConnected, loading, error: loadError, retry } = useNewAppointmentData(open);
  // A piercing can only go to an artist who does piercings.
  const doesPiercing = a => !a.serviceType || a.serviceType === 'piercing' || a.serviceType === 'both';
  const artistChoices = isPiercing ? artists.filter(doesPiercing) : artists;
  const noPiercers = isPiercing && artists.length > 0 && artistChoices.length === 0;

  useEffect(() => {
    if (!open) return;
    const slot = nextAppointmentSlot();
    setBookingDate(initialSlot?.date || slot.date);
    setStartTime(initialSlot?.time || slot.time);
    setArtistId(initialSlot?.artistId || '');
    setStationId(initialSlot?.stationId || '');
    setScheduleTouched(Boolean(initialSlot?.date && initialSlot?.time));
    setPaymentFolded(false);
    setFoldTried([]);
    setBookingType(null);
  }, [open, initialBookingType, initialSlot?.date, initialSlot?.time, initialSlot?.artistId, initialSlot?.stationId]);

  // Clear a saved validation/API error once the user changes the fields that
  // produced it. Current validationError remains derived and updates instantly.
  useEffect(() => {
    if (error) setError('');
  }, [clientMode, selectedClient, firstName, lastName, clientEmail, clientPhone, artistId, bookingDate, startTime, durationMins, stationId, finalPrice, depositAmount, depositMode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Build ISO timestamp for time-slot overlap check.
  const chosenTimeISO = bookingDate && startTime
    ? new Date(`${bookingDate}T${startTime}:00`).toISOString()
    : '';

  const { stations: availableStations, loading: stationsLoading, error: stationAvailabilityError } = useStationAvailability({
    date: bookingDate,
    startTime: chosenTimeISO,
    durationMins,
    fallback: allStations,
  });

  useEffect(() => {
    if (!open || !bookingDate) { setScheduleError(''); return; }
    let cancelled = false;
    setScheduleError('');
    getStudioSchedule(bookingDate)
      .then(data => { if (!cancelled) setDaySchedule(data.entries ?? []); })
      .catch(() => { if (!cancelled) { setDaySchedule([]); setScheduleError('Live artist availability could not be checked.'); } });
    return () => { cancelled = true; };
  }, [open, bookingDate, artistId, startTime, durationMins]);

  // Reset station selection whenever date/time/duration changes.
  useEffect(() => {
    const options = availableStations ?? [];
    if (options.length > 0 && !options.some(station => station.id === stationId)) setStationId(options[0].id);
    if (options.length === 0) setStationId('');
  }, [availableStations]); // eslint-disable-line react-hooks/exhaustive-deps

  const filteredClients = useMemo(() => {
    const q = clientSearch.toLowerCase();
    if (!q) return [];
    return pastClients.filter(c =>
      (c.name || '').toLowerCase().includes(q) ||
      (c.email || '').toLowerCase().includes(q) ||
      (c.phone || '').includes(q)
    ).slice(0, 6);
  }, [clientSearch, pastClients]);

  function pickClient(c) {
    setSMSOptIn(false);
    const parts = c.name.trim().split(/\s+/);
    setFirstName(parts[0] || '');
    setLastName(parts.slice(1).join(' '));
    setClientEmail(c.email || '');
    setClientPhone(c.phone || '');
    setClientDob(c.dob || '');
    setClientSearch('');
    setShowDropdown(false);
    setSelectedClient(c);
    // Choosing a client finishes this step, so fold it even if it was opened by hand.
    setTypingStep(current => (current === 'client' ? null : current));
    setOpenStep(current => (current === 'client' ? null : current));
  }

  function clearSelectedClient() {
    setSMSOptIn(false);
    setSelectedClient(null);
    setFirstName(''); setLastName(''); setClientEmail(''); setClientPhone(''); setClientDob('');
    setClientSearch('');
  }

  // Studio hours for selected date
  const dayHours = useMemo(() => {
    if (!bookingDate || !studioHours.length) return null;
    const d = new Date(bookingDate + 'T12:00:00');
    const studioDay = (d.getDay() + 6) % 7; // JS Sun=0 → studio Mon=0…Sun=6
    return studioHours.find(h => h.day_of_week === studioDay)
      ?? studioHours[studioDay]
      ?? null;
  }, [bookingDate, studioHours]);

  const timeError = (() => {
    if (!studioHours.length || !dayHours) return null;
    if (dayHours.is_closed) return t('nap_err_closed');
    if (!startTime) return null;
    const [sh, sm] = startTime.split(':').map(Number);
    const startMins = sh * 60 + sm;
    const endMins = startMins + (durationMins || 0);
    const [oh, om] = dayHours.open_time.split(':').map(Number);
    const [ch, cm] = dayHours.close_time.split(':').map(Number);
    if (startMins < oh * 60 + om) return `${t('nap_err_opens_at')} ${clockLabel(dayHours.open_time)} ${t('nap_err_too_early')}`;
    if (durationMins && endMins > ch * 60 + cm) return `${t('nap_err_ends_after')} (${clockLabel(dayHours.close_time)}).`;
    return null;
  })();

  const clientName = clientMode === 'search'
    ? (selectedClient?.name || '')
    : [firstName.trim(), lastName.trim()].filter(Boolean).join(' ');
  const emailInvalid = !!clientEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail.trim());
  const phoneInvalid = !!clientPhone.trim() && clientPhone.replace(/\D/g, '').length < 7;
  const quote = Number(finalPrice || 0);
  const deposit = Number(depositAmount || 0);
  const depositEnabled = depositMode === 'later' || depositMode === 'paid';
  const depositInvalid = depositEnabled && (deposit <= 0 || (quote > 0 && deposit > quote));
  const chosenDateTime = bookingDate && startTime ? new Date(`${bookingDate}T${startTime}:00`) : null;
  const dateInPast = chosenDateTime && Number.isFinite(chosenDateTime.getTime()) && chosenDateTime.getTime() < Date.now();
  const artistConflict = useMemo(() => {
    if (!artistId || !chosenDateTime || !durationMins) return null;
    const start = chosenDateTime.getTime();
    const end = start + durationMins * 60000;
    return daySchedule.find(entry => {
      if ((entry.artistId ?? entry.artist_id) !== artistId || !entry.chosenTime) return false;
      const otherStart = new Date(entry.chosenTime).getTime();
      const otherEnd = otherStart + (entry.durationMins ?? 60) * 60000;
      return otherStart < end && otherEnd > start;
    }) ?? null;
  }, [artistId, chosenDateTime?.getTime(), durationMins, daySchedule]); // eslint-disable-line react-hooks/exhaustive-deps
  const validationError = timeError
    || (emailInvalid ? 'Enter a valid client email address.' : '')
    || (phoneInvalid ? 'Enter a valid client phone number.' : '')
    || (artistConflict ? 'This artist already has an appointment at that time.' : '')
    || (depositInvalid ? (deposit <= 0 ? 'Enter a deposit amount.' : 'The deposit cannot be greater than the quoted price.') : '');
  const missingRequirement = !bookingType ? 'Choose a booking type.'
    : !clientName ? t('nap_err_client')
    : !appointmentType ? 'Choose tattoo or piercing.'
    : !artistId ? t('nap_err_artist')
    : !bookingDate || !startTime ? t('nap_err_datetime')
    : !durationMins ? 'Choose how long the appointment is.'
    : !stationId ? 'Select an available station.'
    : !(quote > 0) ? 'Enter an estimated price.'
    : depositMode === 'paid' && !depositMethod ? 'Choose how the deposit was paid.'
    : '';
  const disabledReason = loadError || validationError || missingRequirement;
  const sectionDone = {
    type: Boolean(bookingType),
    client: clientMode === 'search'
      ? Boolean(selectedClient)
      : Boolean(firstName.trim() && lastName.trim() && (clientEmail.trim() || clientPhone.trim())) && !emailInvalid && !phoneInvalid,
    appointment: Boolean(appointmentType && artistId) && !artistConflict,
    schedule: scheduleTouched && Boolean(bookingDate && startTime && durationMins && stationId) && !timeError && !artistConflict,
    // Ticked once there's a price; the deposit choice is optional.
    payment: quote > 0 && !depositInvalid && (depositMode !== 'paid' || Boolean(depositMethod)),
  };
  // What each step still needs. Shown (with an amber cross) only after someone folds the
  // step before it's finished.
  const stepMissing = {
    type: [!bookingType && 'booking type'].filter(Boolean),
    client: clientMode === 'search'
      ? [!selectedClient && 'client']
      : [
          !firstName.trim() && 'first name', !lastName.trim() && 'last name',
          !clientEmail.trim() && !clientPhone.trim() && 'email or phone',
          emailInvalid && 'a valid email', phoneInvalid && 'a valid phone',
        ].filter(Boolean),
    appointment: [!appointmentType && 'tattoo or piercing', !artistId && 'artist', artistConflict && 'a free artist'].filter(Boolean),
    schedule: [!bookingDate && 'date', !startTime && 'time', !durationMins && 'duration', !stationId && 'station', timeError && 'a valid time'].filter(Boolean),
    payment: [!(quote > 0) && 'estimated price', depositInvalid && 'deposit amount', depositMode === 'paid' && !depositMethod && 'how the deposit was paid'].filter(Boolean),
  };
  for (const key of Object.keys(stepMissing)) stepMissing[key] = stepMissing[key].filter(Boolean);
  const canSubmit = !disabledReason;
  // Payment is required for every booking type and opens once the schedule is done.
  const paymentVisible = sectionDone.schedule;
  const activeStep = ['type', 'client', 'appointment', 'schedule', ...(paymentVisible ? ['payment'] : [])].find(step => !sectionDone[step]) ?? null;
  const stepState = step => (step === activeStep ? 'active' : sectionDone[step] ? 'done' : 'upcoming');
  // Steps opened by hand, and the step being typed in, stay open alongside the current one.
  const [openStep, setOpenStep] = useState(null);
  const [typingStep, setTypingStep] = useState(null);
  // Payment has no clear end, so it never folds by itself: it stays open until folded by hand.
  const [paymentFolded, setPaymentFolded] = useState(false);
  const [foldedActive, setFoldedActive] = useState(null); // the current step, folded by hand
  const [foldTried, setFoldTried] = useState([]); // steps folded before they were finished
  const isOpen = step => (step === activeStep && foldedActive !== step) || step === openStep || step === typingStep || (step === 'payment' && paymentVisible && !paymentFolded);
  const [pickedStep, setPickedStep] = useState(null);
  useEffect(() => {
    if (!pickedStep) return;
    if (pickedStep !== 'payment' && pickedStep === openStep && pickedStep !== activeStep && sectionDone[pickedStep]) setOpenStep(null);
    setPickedStep(null);
  }, [pickedStep]); // eslint-disable-line react-hooks/exhaustive-deps
  const foldTriedFor = step => (foldTried.includes(step) ? stepMissing[step] : []);
  function toggleStep(step) {
    if (step === 'payment') {
      if (!paymentFolded && !sectionDone.payment) setFoldTried(list => (list.includes(step) ? list : [...list, step]));
      setPaymentFolded(folded => !folded); setOpenStep(null); return;
    }
    if (isOpen(step)) {
      // Folding a filled-in schedule counts as checking it.
      if (step === 'schedule' && bookingDate && startTime && durationMins && stationId) setScheduleTouched(true);
      else if (!sectionDone[step]) setFoldTried(list => (list.includes(step) ? list : [...list, step]));
      if (step === activeStep) setFoldedActive(step);
      setOpenStep(current => (current === step ? null : current));
      if (typingStep === step) setTypingStep(null);
    } else if (step === activeStep) setFoldedActive(null);
    else setOpenStep(step);
  }
  const trackTyping = (step, leaving) => setTypingStep(current => (step ? step : current === leaving ? null : current));
  const artistName = artists.find(artist => (artist.artistId ?? artist.artist_id ?? artist.id) === artistId)?.name;
  const stationName = (availableStations ?? allStations).find(station => station.id === stationId)?.name;
  const durationName = DURATION_OPTIONS.find(option => option.value === durationMins)?.label ?? (durationMins ? formatTypeLength(durationMins) : null);
  const preset = presets.find(type => type.id === presetId) ?? null;
  // The preset's length is offered even when it isn't one of the usual lengths.
  const durationOptions = durationMins && !DURATION_OPTIONS.some(o => o.value === durationMins)
    ? [...DURATION_OPTIONS, { value: durationMins, label: formatTypeLength(durationMins) }].sort((a, b) => a.value - b.value)
    : DURATION_OPTIONS;
  function pickPreset(type) {
    if (presetId === type.id) { setPresetId(null); return; } // the filled-in values stay
    setPresetId(type.id);
    setDurationMins(type.duration_minutes);
    setPriceFromRate(Boolean(type.price_basis));
    if (!type.price_basis && type.price != null) setFinalPrice(String(type.price));
    if (type.deposit > 0) { setDepositAmount(String(type.deposit)); if (!depositMode || depositMode === 'none') setDepositMode('later'); }
  }
  const presetBasis = priceBasis(preset?.price_basis);
  const ratePrice = preset && artistId ? priceFor(preset, artistRates[artistId], durationMins) : null;
  useEffect(() => {
    if (priceFromRate && ratePrice != null) setFinalPrice(String(ratePrice));
  }, [priceFromRate, ratePrice]);
  const rateHint = !presetBasis || !priceFromRate ? null
    : !artistId ? `Priced from the artist’s ${presetBasis.label.toLowerCase()} once you choose an artist.`
    : ratePrice == null ? `${artistName ?? 'This artist'} has no ${presetBasis.label.toLowerCase()} set. Add it in Settings → Appointment types, or enter a price.`
    : presetBasis.value === 'hourly' ? `${artistName}’s hourly rate, $${Number(artistRates[artistId].hourly_rate).toLocaleString('en-AU')} × ${formatTypeLength(durationMins)}.`
    : `${artistName}’s ${presetBasis.label.toLowerCase()}.`;
  const stepSummary = {
    type: { studio: 'Studio', walkin: 'Walk-in', personal: 'Personal' }[bookingType],
    client: clientName ? [clientName, ageOf(clientMode === 'search' ? selectedClient?.dob : clientDob), clientMode === 'search' ? (selectedClient?.email || selectedClient?.phone) : (clientEmail.trim() || clientPhone.trim())].filter(Boolean).join(' · ') : null,
    appointment: [appointmentType && (isPiercing ? 'Piercing' : 'Tattoo'), artistName].filter(Boolean).join(' · ') || null,
    schedule: sectionDone.schedule ? [preset?.name, chosenDateTime?.toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }), durationName, stationName].filter(Boolean).join(' · ') : null,
    payment: depositMode ? [{ none: 'No deposit', later: stripeConnected ? 'Deposit to collect' : 'Deposit due later', paid: `Deposit paid${depositMethod ? ` by ${DEPOSIT_METHODS.find(m => m.value === depositMethod)?.phrase}` : ''}` }[depositMode] + (depositEnabled && deposit > 0 ? ` $${deposit.toFixed(2)}` : ''), quote > 0 ? `$${quote.toFixed(2)} quoted` : null].filter(Boolean).join(' · ') : null,
  };
  const essentialsComplete = Boolean(clientName && artistId && bookingDate && startTime && durationMins && stationId && !timeError && !artistConflict);
  // The station is picked automatically and the artist can come from the clicked slot, so
  // neither counts as an edit on its own.
  const dirty = Boolean(selectedClient || firstName || lastName || clientEmail || clientPhone || clientDob || (artistId && artistId !== (initialSlot?.artistId || '')) || appointmentType || size || retouch || finalPrice || depositAmount || depositMode || notes || bookingType || presetId);
  dirtyRef.current = dirty;
  const bodyRef = useRef(null);
  const lastStep = useRef(activeStep);
  useEffect(() => {
    const previous = lastStep.current;
    lastStep.current = activeStep;
    if (previous !== activeStep) { setOpenStep(null); setFoldedActive(null); }
    if (!open || !activeStep || !previous || previous === activeStep) return;
    const typing = document.activeElement?.matches?.('input:not([type=checkbox]):not([type=radio]), textarea');
    if (typing) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    bodyRef.current?.querySelector(`[data-step="${activeStep}"]`)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' });
  }, [activeStep, open]);
  savingRef.current = saving;

  // Switching to piercing drops an artist who doesn't do them.
  useEffect(() => {
    if (!isPiercing || !artistId) return;
    if (!artistChoices.some(a => String(a.artistId ?? a.artist_id ?? a.id) === String(artistId))) setArtistId('');
  }, [isPiercing, artistId, artists]); // eslint-disable-line react-hooks/exhaustive-deps

  function resetForm() {
    setClientMode('search');
    setClientSearch('');
    setSelectedClient(null);
    setFirstName(''); setLastName(''); setClientEmail(''); setClientPhone(''); setClientDob('');
    setArtistId('');
    const slot = nextAppointmentSlot();
    setBookingDate(slot.date);
    setStartTime(slot.time);
    setDurationMins(0);
    setStationId(''); setScheduleTouched(false); setPaymentFolded(false); setFoldTried([]);
    setSize(''); setSizeUnit('cm'); setRetouch(false); setAppointmentType(null);
    setFinalPrice(''); setDepositAmount(''); setDepositMode(null); setDepositMethod(null);
    setBookingType(null); setPresetId(null); setPriceFromRate(false);
    setNotes(''); setError('');
  }

  // The form empties once the panel has slid away, so it doesn't jump on the way out.
  // Opening again before then empties it straight away, ready for the new appointment.
  useEffect(() => {
    if (open) return undefined;
    let done = false;
    const timer = setTimeout(() => { done = true; resetForm(); }, PANEL_SLIDE_MS);
    return () => { clearTimeout(timer); if (!done) resetForm(); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleClose() {
    if (savingRef.current) return;
    if (dirtyRef.current) {
      const confirmed = await requestConfirmation({
        title: 'Discard this appointment?',
        message: 'The details entered in this appointment will be lost.',
        confirmLabel: 'Discard appointment',
        danger: true,
      });
      if (!confirmed) return;
    }
    onClose();
  }

  useEffect(() => {
    if (!open) return;
    previouslyFocusedRef.current = document.activeElement;
    closeButtonRef.current?.focus();
    function onKeyDown(event) {
      if (document.querySelector('dialog:modal')) return;
      if (event.key === 'Escape') { event.preventDefault(); handleClose(); return; }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const focusable = [...panelRef.current.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [href], [tabindex]:not([tabindex="-1"])')].filter(element => element.getClientRects().length > 0);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previouslyFocusedRef.current?.focus?.();
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleSubmit(e) {
    e.preventDefault();
    if (disabledReason) { setError(disabledReason); return; }
    // A past time is allowed (back-filling a session), but only on purpose.
    if (dateInPast) {
      const when = chosenDateTime.toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
      const go = await requestConfirmation({
        title: 'This appointment has already passed',
        message: `${when} is in the past. Do you want to create this appointment anyway?`,
        confirmLabel: 'Create anyway',
      });
      if (!go) return;
    }
    setSaving(true); setError('');
    try {
      const chosenTime = new Date(`${bookingDate}T${startTime}:00`).toISOString();
      const fp = parseFloat(finalPrice) || 0;
      const da = parseFloat(depositAmount) || 0;
      const body = {
        artist_id: artistId,
        requester_name: clientName,
        chosen_time: chosenTime,
        duration_minutes: durationMins,
        deposit_required: depositEnabled && da > 0,
      };
      if (isPiercing) body.session_type = 'piercing';
      else if (retouch) body.session_type = 'retouch';
      if (!isPiercing && size.trim()) { body.size = size.trim(); body.size_unit = sizeUnit; }
      if (clientEmail.trim()) body.requester_email = clientEmail.trim();
      if (clientPhone.trim()) body.requester_phone = clientPhone.trim();
      body.sms_reminder_opt_in = clientMode === 'manual' && smsOptIn && !!clientPhone.trim();
      if (clientDob.trim()) body.dob = clientDob.trim();
      if (stationId) body.station_id = stationId;
      if (fp > 0) body.estimated_quote = fp;
      if (depositEnabled && da > 0) body.deposit_amount = da;
      if (depositMode === 'paid') { body.deposit_paid = true; body.deposit_method = depositMethod; }
      if (notes.trim()) body.notes = notes.trim();
      if (presetId) body.appointment_type_id = presetId;
      body.source = bookingType;
      const createdBooking = await createManualBooking(body);
      const bookingId = createdBooking?.id;
      const requesterEmail = clientEmail.trim();
      const requesterDob = clientDob.trim();
      const shouldSendDepositLink = Boolean(bookingId && requesterEmail && depositEnabled && depositMode === 'later' && da > 0 && stripeConnected);
      const sendDepositLink = () => bookingActions.sendSelectionLink(bookingId, {
        expiresHours: 168,
        depositRequired: true,
        depositAmount: da,
        durationMinutes: durationMins,
        estimatedQuote: fp || null,
        artistId,
      });
      let depositLinkSent = false;
      let depositLinkError = null;
      if (shouldSendDepositLink) {
        try {
          await sendDepositLink();
          depositLinkSent = true;
        } catch (sendError) {
          depositLinkError = sendError;
        }
      }
      invalidatePrefix('bookings:');
      invalidatePrefix('schedule:');
      window.dispatchEvent(new CustomEvent('booking-created'));
      onCreated?.();
      onClose();
      const actions = [{
        label: 'View booking',
        onClick: () => router.push(`/dashboard/appointments?status=${depositEnabled && depositMode === 'later' ? 'awaiting_payment' : 'confirmed'}${bookingId ? `&booking=${encodeURIComponent(bookingId)}` : ''}`),
      }];
      if (depositLinkError) {
        actions.push({
          label: 'Retry deposit link',
          onClick: async () => {
            try {
              await sendDepositLink();
              showFeedback('Deposit payment link sent.', 'success');
            } catch (sendError) { showError(sendError); }
          },
        });
      }
      if (requesterEmail) {
        actions.push({
          label: 'Send consent form',
          onClick: async () => {
            try {
              await generateConsentLink(requesterEmail, undefined, requesterDob || undefined);
              showFeedback('Consent form sent.', 'success');
            } catch (sendError) { showError(sendError); }
          },
        });
      }
      const successMessage = depositLinkSent
        ? 'Appointment created and deposit payment link sent.'
        : depositLinkError
          ? `Appointment created, but the deposit link could not be sent: ${depositLinkError.message}`
          : 'Appointment created successfully.';
      showFeedback(successMessage, 'success', actions);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div
        onClick={handleClose}
        aria-hidden="true"
        style={{ ...bd.backdrop, opacity: open ? 1 : 0, pointerEvents: open ? 'auto' : 'none' }}
      />
      <div className={`studio-appointment-panel ${styles.panel}`} ref={panelRef} role="dialog" aria-modal="true" aria-hidden={!open} aria-labelledby="new-appointment-title" style={{ ...bd.panel, transform: open ? 'translateX(0)' : 'translateX(100%)', visibility: open ? 'visible' : 'hidden', transition: open ? PANEL_SLIDE : `${PANEL_SLIDE}, visibility 0s linear ${PANEL_SLIDE_MS}ms` }}>

        <div style={bd.header}>
          <span id="new-appointment-title" style={bd.title}>{t('nap_title')}</span>
          <button ref={closeButtonRef} type="button" onClick={handleClose} style={bd.closeBtn} aria-label="Close new appointment">✕</button>
        </div>

        {loading ? (
          <div style={bd.loadingWrap} role="status"><div style={bd.loadingDot} /><span style={bd.srOnly}>Loading appointment details</span></div>
        ) : loadError ? (
          <div role="alert" style={bd.loadErrorWrap}>
            <strong>Appointment details couldn&apos;t be loaded</strong>
            <span style={bd.loadErrorText}>{loadError}</span>
            <button type="button" style={bd.retryBtn} onClick={retry}>Try again</button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={bd.form}>
            <div ref={bodyRef} className={styles.body}>
              {/* ── BOOKING TYPE ── */}
              <FormSection id="booking-type-label" step="type" title={t('nap_booking_type')} state={stepState('type')} done={sectionDone.type} summary={stepSummary.type} missing={foldTriedFor('type')} expanded={isOpen('type')} onToggle={() => toggleStep('type')} onTyping={trackTyping} onPicked={setPickedStep}>
                <div className={styles.choices} role="radiogroup" aria-labelledby="booking-type-label" aria-describedby={bookingType ? 'booking-type-description' : undefined}>
                  {[
                    ['studio', t('nap_type_studio'), 'Studio appointment'],
                    ['walkin', 'Walk-in', 'Walk-in'],
                    ['personal', t('nap_type_personal'), 'Personal appointment'],
                  ].map(([value, label, accessibleLabel]) => (
                    <button key={value} type="button" role="radio" aria-label={accessibleLabel} aria-checked={bookingType === value} onClick={() => setBookingType(value)}><span aria-hidden="true" className={styles.radio} />{label}</button>
                  ))}
                </div>
                <p id="booking-type-description" style={bd.hint}>{
                  bookingType === 'walkin' ? 'Client arrived without a planned booking.'
                    : bookingType === 'studio' ? 'Planned and booked by the studio.'
                    : bookingType === 'personal' ? 'Client brought in by the artist.'
                    : 'Studio: booked by the studio · Walk-in: arrived without booking · Personal: the artist’s own client.'
                }</p>
              </FormSection>

              {/* ── CLIENT ── */}
              <FormSection id="client-section-title" step="client" title={t('nap_client')} state={stepState('client')} done={sectionDone.client} summary={stepSummary.client} missing={foldTriedFor('client')} expanded={isOpen('client')} onToggle={() => toggleStep('client')} onTyping={trackTyping} onPicked={setPickedStep}>

                <div className={styles.segmented} role="group" aria-label="Client">
                  <button
                    type="button"
                    aria-pressed={clientMode === 'search'}
                    onClick={() => { setClientMode('search'); setFirstName(''); setLastName(''); setClientEmail(''); setClientPhone(''); }}
                  >
                    {t('nap_search_existing')}
                  </button>
                  <button
                    type="button"
                    aria-pressed={clientMode === 'manual'}
                    onClick={() => { setClientMode('manual'); setSelectedClient(null); }}
                  >
                    {t('nap_new_client')}
                  </button>
                </div>

                {clientMode === 'search' ? (
                  selectedClient ? (
                    <div>
                    <div style={bd.selectedClientCard}>
                      <div style={{ minWidth: 0 }}>
                        <span style={bd.selectedClientName}>{selectedClient.name}</span>
                        <span style={bd.selectedClientSub}>
                          {[selectedClient.email, selectedClient.phone, selectedClient.dob ? `${formatDob(selectedClient.dob)}${ageOf(selectedClient.dob) ? ` (${ageOf(selectedClient.dob)})` : ''}` : null].filter(Boolean).join(' · ')}
                        </span>
                      </div>
                      <button type="button" style={bd.deselectBtn} onClick={clearSelectedClient} aria-label="Remove selected client">✕</button>
                    </div>
                    {(selectedClient.allergies || selectedClient.pain_tolerance || selectedClient.notes) && (
                      <div role="note" style={bd.clientWarning}>
                        <strong>Client context</strong>
                        {selectedClient.allergies && <span>Allergies: {selectedClient.allergies}</span>}
                        {selectedClient.pain_tolerance && <span>Pain tolerance: {selectedClient.pain_tolerance}</span>}
                        {selectedClient.notes && <span>Notes: {selectedClient.notes}</span>}
                      </div>
                    )}
                    </div>
                  ) : (
                    <div style={{ position: 'relative' }} onBlur={event => {
                      if (!event.currentTarget.contains(event.relatedTarget)) setShowDropdown(false);
                    }}>
                      <input
                        style={bd.input}
                        type="search"
                        aria-label="Search existing clients"
                        aria-expanded={showDropdown && filteredClients.length > 0}
                        aria-controls="new-appointment-client-results"
                        placeholder={t('clients_search')}
                        value={clientSearch}
                        onChange={e => { setClientSearch(e.target.value); setShowDropdown(true); }}
                        onFocus={() => setShowDropdown(true)}
                        autoComplete="off"
                      />
                      {showDropdown && filteredClients.length > 0 && (
                        <div id="new-appointment-client-results" role="group" aria-label="Matching clients" style={bd.dropdown}>
                          {filteredClients.map((c, i) => (
                            <button key={c.id ?? c.email ?? `${c.name}-${i}`} type="button" style={bd.dropdownItem} onClick={() => pickClient(c)}>
                              <span style={bd.dropdownName}>{c.name}</span>
                              <span style={bd.dropdownSub}>{[c.email, c.phone, ageOf(c.dob)].filter(Boolean).join(' · ')}</span>
                            </button>
                          ))}
                        </div>
                      )}
                      {clientSearch && filteredClients.length === 0 && (
                        <div style={bd.noResults}>
                          {t('nap_no_matches')}{' '}
                          <button type="button" style={bd.linkBtn} onClick={() => setClientMode('manual')}>
                            {t('nap_enter_manually')}
                          </button>
                        </div>
                      )}
                    </div>
                  )
                ) : (
                  <>
                    <div className={styles.fieldRow}>
                      <div style={bd.field}>
                        <label htmlFor="new-appointment-first-name" style={bd.label}>{t('nap_first_name')}</label>
                        <input
                          style={bd.input}
                          id="new-appointment-first-name" value={firstName}
                          onChange={e => setFirstName(e.target.value)}
                          placeholder={t('nap_first_name')}
                          autoFocus
                        />
                      </div>
                      <div style={bd.field}>
                        <label htmlFor="new-appointment-last-name" style={bd.label}>{t('nap_last_name')}</label>
                        <input
                          style={bd.input}
                          id="new-appointment-last-name" value={lastName}
                          onChange={e => setLastName(e.target.value)}
                          placeholder={t('nap_last_name')}
                        />
                      </div>
                    </div>
                    <div style={bd.field}>
                      <label htmlFor="new-appointment-dob" style={bd.label}>{t('clients_dob')}</label>
                      <DateOfBirthInput style={bd.input} id="new-appointment-dob" required={false} value={clientDob} onChange={setClientDob} />
                    </div>
                    <div className={styles.fieldRow}>
                      <div style={bd.field}>
                        <label htmlFor="new-appointment-email" style={bd.label}>{t('sched_email')}</label>
                        <input
                          style={bd.input}
                          type="email"
                          aria-invalid={emailInvalid}
                          id="new-appointment-email" value={clientEmail}
                          onChange={e => setClientEmail(e.target.value)}
                          placeholder="email@example.com"
                        />
                      </div>
                      <div style={bd.field}>
                        <label htmlFor="new-appointment-phone" style={bd.label}>{t('sched_phone')}</label>
                        <input
                          style={bd.input}
                          type="tel"
                          aria-invalid={phoneInvalid}
                          id="new-appointment-phone" value={clientPhone}
                          onChange={e => { setClientPhone(e.target.value); setSMSOptIn(false); }}
                          placeholder="+1 555 0100"
                        />
                      </div>
                    </div>
                  </>
                )}

                {clientMode === 'manual' && <label className={styles.smsConsent}>
                  <input type="checkbox" checked={smsOptIn} disabled={!clientPhone.trim() || saving}
                    onChange={e => setSMSOptIn(e.target.checked)} style={{ accentColor: 'var(--accent)' }} />
                  <span>I have the client’s permission to send one SMS reminder for this appointment. <span className={styles.consentHint}>Included at no extra charge.</span></span>
                </label>}
              </FormSection>

              <FormSection id="appointment-section-title" step="appointment" title={t('nap_appointment')} state={stepState('appointment')} done={sectionDone.appointment} summary={stepSummary.appointment} missing={foldTriedFor('appointment')} expanded={isOpen('appointment')} onToggle={() => toggleStep('appointment')} onTyping={trackTyping} onPicked={setPickedStep}>
                <div className={styles.fieldRow}>
                  <div style={bd.field}>
                    <span id="new-appointment-type" style={bd.label}>Service</span>
                    <div className={styles.choices} role="radiogroup" aria-labelledby="new-appointment-type">
                      {[['tattoo', 'Tattoo'], ['piercing', 'Piercing']].map(([value, label]) => (
                        <button key={value} type="button" role="radio" aria-checked={appointmentType === value} onClick={() => setAppointmentType(value)}><span aria-hidden="true" className={styles.radio} />{label}</button>
                      ))}
                    </div>
                  </div>
                  <div style={bd.field}>
                    <label htmlFor="new-appointment-artist" style={bd.label}>{t('bdp_artist')}</label>
                    <select id="new-appointment-artist" style={bd.select} value={artistId} onChange={e => setArtistId(e.target.value)} required>
                      <option value="">{t('nap_select_artist')}</option>
                      {artistChoices.map(a => (
                        <option key={a.artistId ?? a.artist_id ?? a.id} value={a.artistId ?? a.artist_id ?? a.id}>{a.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
                {artists.length === 0 && <p role="alert" style={bd.inlineError}>Add or approve an artist before creating an appointment.</p>}
                {noPiercers && <p role="alert" style={bd.inlineError}>None of your artists do piercings yet.</p>}
                {allStations.length === 0 && <p role="alert" style={bd.inlineError}>No active station was found. Reload the studio or add a station in Settings before creating an appointment.</p>}
              </FormSection>

              <FormSection id="schedule-section-title" step="schedule" title={t('nav_schedule')} state={stepState('schedule')} done={sectionDone.schedule} summary={stepSummary.schedule} missing={foldTriedFor('schedule')} expanded={isOpen('schedule')} onToggle={() => toggleStep('schedule')} onTyping={trackTyping} onPicked={setPickedStep}>
                {presets.length > 0 && (
                  <div className={styles.presetBox}>
                    <div className={styles.presetHead}>
                      <span id="new-appointment-preset" className={styles.presetTitle}>Quick fill</span>
                      <span id="new-appointment-preset-hint" className={styles.presetHint}>Optional · fills in length, price and deposit</span>
                    </div>
                    <div className={styles.presets} role="radiogroup" aria-labelledby="new-appointment-preset" aria-describedby="new-appointment-preset-hint">
                      {presets.map(type => (
                        <button key={type.id} type="button" role="radio" aria-checked={presetId === type.id} onClick={() => pickPreset(type)} style={{ '--type-color': type.color }}>
                          <span className={styles.presetName}>{type.name}</span>
                          <span className={styles.presetMeta}>{[formatTypeLength(type.duration_minutes), (() => { const p = artistId ? priceFor(type, artistRates[artistId], type.duration_minutes) : null; return p != null ? `$${p.toLocaleString('en-AU')}` : type.price_basis ? priceBasis(type.price_basis).short : type.price != null ? `$${Number(type.price).toLocaleString('en-AU')}` : null; })()].filter(Boolean).join(' · ')}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className={styles.fieldRow}>
                  <div style={bd.field}>
                    <label htmlFor="new-appointment-date" style={bd.label}>{t('sched_date')}</label>
                    <input style={bd.input} type="date" id="new-appointment-date" value={bookingDate} onChange={e => { setBookingDate(e.target.value); setScheduleTouched(true); }} required />
                  </div>
                  <div style={bd.field}>
                    <span style={bd.label}>{t('nap_start_time')}</span>
                    <TimeSelect value={startTime} onChange={value => { setStartTime(value); setScheduleTouched(true); }} label={t('nap_start_time')} />
                  </div>
                </div>
                <div className={styles.fieldRow}>
                  <div style={bd.field}>
                    <label htmlFor="new-appointment-duration" style={bd.label}>{t('bdp_duration')}</label>
                    <select style={bd.select} id="new-appointment-duration" value={durationMins || ''} required onChange={e => { setDurationMins(Number(e.target.value) || 0); setScheduleTouched(true); }}>
                      <option value="" disabled>Select duration…</option>
                      {durationOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                    </select>
                  </div>
                  {bookingDate && startTime && allStations.length > 0 && (
                    <div style={bd.field}>
                      <label htmlFor="new-appointment-station" style={bd.label}>{t('bdp_station')}</label>
                      <select id="new-appointment-station" disabled={!!timeError || stationsLoading} style={bd.select} value={stationId} onChange={e => { setStationId(e.target.value); setScheduleTouched(true); }}>
                        <option value="">{stationsLoading ? t('nap_checking') : t('nap_no_station')}</option>
                        {(availableStations ?? allStations).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    </div>
                  )}
                </div>
                {availableStations !== null && availableStations.length === 0 && <p style={bd.inlineError}>{t('nap_no_stations_date')}</p>}
                {stationAvailabilityError && <p role="alert" style={bd.inlineError}>Live station availability could not be checked. The booking will be verified when you create it.</p>}
                {timeError ? (
                  <div style={bd.timeWarning}>
                    <span style={bd.timeWarningIcon}>⚠</span>
                    {timeError}
                  </div>
                ) : dayHours && !dayHours.is_closed ? (
                  <p style={bd.hint}>{t('nap_studio_open')} {clockLabel(dayHours.open_time)} – {clockLabel(dayHours.close_time)}</p>
                ) : bookingDate && !studioHours.length ? (
                  <p style={bd.hint}>{t('nap_no_hours_hint')}</p>
                ) : null}
                {dateInPast && <div role="status" style={bd.timeWarning}><span style={bd.timeWarningIcon}>⚠</span>This time has already passed.</div>}
                {artistConflict && <div role="alert" style={bd.timeWarning}><span style={bd.timeWarningIcon}>⚠</span>This artist already has an appointment that overlaps this time.</div>}
                {scheduleError && <p role="status" style={bd.availabilityNotice}>{scheduleError} The server will verify it when you create the appointment.</p>}
              </FormSection>

              {paymentVisible && <>
                {/* ── PRICING ── */}
                <FormSection id="payment-section-title" step="payment" title={t('bdp_payment')} state={stepState('payment')} done={sectionDone.payment} summary={stepSummary.payment} missing={foldTriedFor('payment')} expanded={isOpen('payment')} onToggle={() => toggleStep('payment')} onTyping={trackTyping} onPicked={setPickedStep}>
                  {/* Price first, then the deposit (amount appears once a deposit is chosen). */}
                  <div className={styles.fieldRow}>
                    <div style={bd.field}>
                      <label htmlFor="new-appointment-estimate" style={bd.label}>Estimated price</label>
                      <div style={bd.prefixWrap}>
                        <span style={bd.prefix}>$</span>
                        <input style={{ ...bd.input, paddingLeft: '1.75rem' }} type="number" min="0" step="0.01" id="new-appointment-estimate" value={finalPrice} onChange={e => { setFinalPrice(e.target.value); setPriceFromRate(false); }} placeholder="0.00" />
                      </div>
                      {rateHint && <span style={bd.hint}>{rateHint}</span>}
                    </div>
                  </div>
                  <div style={bd.field}>
                    <span id="deposit-mode-label" style={bd.label}>Deposit</span>
                    <div className={styles.choices} role="radiogroup" aria-labelledby="deposit-mode-label">
                      {[
                        ['none', 'No deposit'],
                        ['later', stripeConnected ? 'Collect later' : 'Due later'],
                        ['paid', 'Already paid'],
                      ].map(([value, label]) => <button key={value} type="button" role="radio" aria-checked={depositMode === value} onClick={() => setDepositMode(value)}><span aria-hidden="true" className={styles.radio} />{label}</button>)}
                    </div>
                  </div>
                  <div className={styles.fieldRow}>
                    {depositEnabled && (
                      <div style={bd.field}>
                        <label htmlFor="new-appointment-deposit" style={bd.label}>Deposit amount</label>
                        <div style={bd.prefixWrap}>
                          <span style={bd.prefix}>$</span>
                          <input style={{ ...bd.input, paddingLeft: '1.75rem' }} type="number" min="0" step="0.01" id="new-appointment-deposit" value={depositAmount} aria-invalid={depositInvalid} onChange={e => setDepositAmount(e.target.value)} placeholder="0.00" />
                        </div>
                      </div>
                    )}
                  </div>
                  {depositEnabled && <>
                    {depositMode === 'later' && <span style={bd.hint}>{stripeConnected ? 'This will appear as an unpaid deposit to collect.' : 'Record the external payment when it is received.'}</span>}
                    {depositMode === 'paid' && (
                      <div style={bd.field}>
                        <span id="deposit-method-label" style={bd.label}>Paid by</span>
                        <div className={styles.choices} role="radiogroup" aria-labelledby="deposit-method-label">
                          {DEPOSIT_METHODS.map(m => (
                            <button key={m.value} type="button" role="radio" aria-checked={depositMethod === m.value} onClick={() => setDepositMethod(m.value)}>
                              <span aria-hidden="true" className={styles.radio} />{m.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </>}
                </FormSection>

                <details className={styles.additionalDetails}>
                  <summary><span>{t('nap_additional_details')}</span><span className={styles.optionalBadge}>{t('optional')}</span></summary>
                  <div className={styles.additionalBody}>
                    {!isPiercing && <>
                      <label style={bd.checkRow}>
                        <input type="checkbox" checked={retouch} onChange={e => setRetouch(e.target.checked)} style={bd.checkbox} />
                        <span>{t('nap_retouch')}</span>
                      </label>
                      <div style={bd.field}>
                        <label htmlFor="new-appointment-size" style={bd.label}>{t('bdp_size')}</label>
                        <div style={{ display: 'flex', gap: '0.4rem' }}>
                          <input
                            style={{ ...bd.input, flex: 1 }}
                            type="number" min="0" step="0.1"
                            id="new-appointment-size" value={size}
                            onChange={e => setSize(e.target.value)}
                            placeholder="e.g. 10"
                          />
                          <div className={styles.segmented} style={{ flexShrink: 0, minWidth: 104 }} role="group" aria-label="Size unit">
                            {['cm', 'in'].map(u => (
                              <button
                                key={u} type="button" aria-pressed={sizeUnit === u}
                                onClick={() => setSizeUnit(u)}
                              >
                                {u}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </>}
                    <div style={bd.field}>
                      <label style={bd.label} htmlFor="new-appointment-notes">{t('bdp_notes')}</label>
                      <textarea
                        id="new-appointment-notes"
                        style={{ ...bd.input, minHeight: 72, resize: 'vertical' }}
                        value={notes}
                        onChange={e => setNotes(e.target.value)}
                        placeholder={t('nap_notes_placeholder')}
                      />
                    </div>
                  </div>
                </details>
              </>}

            </div>
            <div className={styles.footer}>
              {essentialsComplete && (
                <div className={styles.summary}>
                  <div className={styles.summaryHeading}>
                    <strong>{clientName}</strong>
                    {quote > 0 && <strong>${quote.toFixed(2)}</strong>}
                  </div>
                  <span>{[
                    !appointmentType ? null : isPiercing ? 'Piercing' : retouch ? 'Retouch' : 'Tattoo',
                    artists.find(artist => (artist.artistId ?? artist.artist_id ?? artist.id) === artistId)?.name,
                    chosenDateTime?.toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }),
                    durationMins ? `${durationMins} min` : null,
                    (availableStations ?? allStations).find(station => station.id === stationId)?.name,
                  ].filter(Boolean).join(' · ')}</span>
                </div>
              )}

              {error && error !== disabledReason && <p role="alert" style={bd.errorText}>{error}</p>}

              <Button
                type="submit"
                loading={saving}
                loadingLabel={t('sched_creating')}
                fullWidth
                className={canSubmit ? styles.readyButton : ''}
                disabled={!canSubmit}
                title={!canSubmit ? disabledReason : undefined}
                aria-describedby={!canSubmit ? 'new-appointment-disabled-reason' : undefined}
              >
                {t('nap_create')}
              </Button>
              {!canSubmit && <span id="new-appointment-disabled-reason" style={bd.disabledReason}>{disabledReason}</span>}

            </div>
          </form>
        )}
      </div>
    </>
  );
}

const bd = {
  backdrop: {
    position: 'fixed', inset: 0, zIndex: 40,
    background: 'rgba(0,0,0,0.5)',
    transition: 'opacity 0.2s',
  },
  panel: {
    position: 'fixed', top: 0, right: 0, bottom: 0, zIndex: 41,
    width: 560, maxWidth: '100vw',
    background: 'var(--bg-sidebar)',
    borderLeft: '1px solid var(--border)',
    display: 'flex', flexDirection: 'column',
  },
  header: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '1.25rem 1.5rem',
    borderBottom: '1px solid var(--border-faint)',
    flexShrink: 0,
  },
  title: { fontSize: '1.25rem', fontWeight: 700, color: 'var(--text)' },
  closeBtn: {
    background: 'var(--bg-chip)', border: 'none', borderRadius: 6,
    width: 36, height: 36, color: 'var(--text-muted)',
    fontSize: '0.75rem', cursor: 'pointer',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  loadingWrap: { flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' },
  loadingDot: { width: 8, height: 8, borderRadius: '50%', background: 'var(--bg-chip)' },
  srOnly: { position: 'absolute', width: 1, height: 1, padding: 0, margin: -1, overflow: 'hidden', clip: 'rect(0,0,0,0)', whiteSpace: 'nowrap', border: 0 },
  loadErrorWrap: { margin: '1.5rem', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.55rem', border: '1px solid rgba(224,96,96,0.38)', borderRadius: 10, color: 'var(--text)' },
  loadErrorText: { color: 'var(--text-muted)', fontSize: '0.82rem', lineHeight: 1.5 },
  retryBtn: { alignSelf: 'flex-start', border: 0, borderRadius: 8, padding: '0.55rem 0.8rem', background: 'var(--accent)', color: 'var(--accent-contrast)', fontWeight: 700, cursor: 'pointer' },
  form: {
    flex: 1, minHeight: 0, overflow: 'hidden',
    display: 'flex', flexDirection: 'column',
  },
  field: { display: 'flex', flexDirection: 'column', gap: '0.5rem', minWidth: 0 },
  label: { fontSize: '0.8rem', fontWeight: 500, color: 'var(--text-dim)' },
  input: {
    background: 'var(--appointment-input, var(--bg-input))',
    border: '1px solid var(--border-strong)',
    borderRadius: 9, padding: '0.65rem 0.75rem', minHeight: 44,
    fontSize: '0.875rem', color: 'var(--text)',
    width: '100%', boxSizing: 'border-box', colorScheme: 'inherit',
  },
  select: {
    background: 'var(--appointment-input, var(--bg-input))',
    border: '1px solid var(--border-strong)',
    borderRadius: 9, padding: '0.65rem 0.75rem', minHeight: 44,
    fontSize: '0.875rem', color: 'var(--text)',
    width: '100%', boxSizing: 'border-box', colorScheme: 'inherit', cursor: 'pointer',
  },
  dropdown: {
    position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 50,
    background: 'var(--bg-modal)', border: '1px solid var(--border)',
    borderRadius: 8, overflow: 'hidden', marginTop: 4,
    boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
  },
  dropdownItem: {
    display: 'flex', flexDirection: 'column', gap: 2,
    width: '100%', textAlign: 'left', background: 'none', border: 'none',
    padding: '0.65rem 0.85rem', cursor: 'pointer',
    borderBottom: '1px solid var(--border-faint)',
  },
  dropdownName: { fontSize: '0.875rem', color: 'var(--text)', fontWeight: 500 },
  dropdownSub: { fontSize: '0.75rem', color: 'var(--text-faint)' },
  noResults: {
    fontSize: '0.8rem', color: 'var(--text-secondary)',
    paddingTop: '0.35rem',
  },
  selectedClientCard: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem',
    background: 'var(--appointment-input, var(--bg-input))', border: '1px solid var(--border)',
    borderRadius: 8, padding: '0.65rem 0.85rem',
  },
  selectedClientName: { display: 'block', fontSize: '0.875rem', color: 'var(--text)', fontWeight: 500 },
  selectedClientSub: { display: 'block', fontSize: '0.75rem', color: 'var(--text-faint)', marginTop: 2 },
  clientWarning: { display: 'flex', flexDirection: 'column', gap: 4, marginTop: '0.55rem', padding: '0.65rem 0.75rem', borderRadius: 8, border: '1px solid rgba(245,158,58,0.25)', background: 'rgba(245,158,58,0.08)', color: 'var(--text-muted)', fontSize: '0.74rem' },
  deselectBtn: {
    background: 'none', border: 'none', flexShrink: 0,
    color: 'var(--text-secondary)', fontSize: '0.8rem', cursor: 'pointer', padding: '0.15rem',
  },
  hint: { margin: 0, fontSize: '0.75rem', lineHeight: 1.5, color: 'var(--text-secondary)' },
  inlineError: { margin: 0, fontSize: '0.78rem', color: '#ff8c5a' },
  availabilityNotice: { margin: 0, fontSize: '0.74rem', color: 'var(--text-ghost)', lineHeight: 1.45 },
  timeWarning: {
    display: 'flex', alignItems: 'center', gap: '0.5rem',
    background: 'rgba(255,140,90,0.1)', border: '1px solid rgba(255,140,90,0.25)',
    borderRadius: 9, padding: '0.65rem 0.75rem', minHeight: 44,
    fontSize: '0.82rem', color: '#ff8c5a', fontWeight: 500,
  },
  timeWarningIcon: { fontSize: '0.85rem', flexShrink: 0 },
  prefixWrap: { position: 'relative' },
  prefix: {
    position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)',
    fontSize: '0.875rem', color: 'var(--text-secondary)', pointerEvents: 'none',
  },
  suffix: {
    position: 'absolute', right: '0.75rem', top: '50%', transform: 'translateY(-50%)',
    fontSize: '0.875rem', color: 'var(--text-secondary)', pointerEvents: 'none',
  },
  checkRow: {
    display: 'flex', alignItems: 'center', gap: '0.5rem',
    fontSize: '0.85rem', fontWeight: 500, color: 'var(--text)',
    cursor: 'pointer',
  },
  checkbox: { width: 16, height: 16, accentColor: 'var(--accent)', cursor: 'pointer' },
  linkBtn: {
    background: 'none', border: 'none',
    color: 'var(--accent)', fontSize: '0.8rem', cursor: 'pointer', padding: 0,
  },
  errorText: { margin: '0.5rem 0 0', fontSize: '0.8rem', color: '#ff6b6b' },
  disabledReason: { marginTop: '0.45rem', textAlign: 'center', color: 'var(--text-ghost)', fontSize: '0.73rem' },

};

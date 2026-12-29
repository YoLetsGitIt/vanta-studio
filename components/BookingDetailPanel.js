'use client';

import { cancelDeposit } from '@/components/CancelDepositButton';
import { usePaymentRecording } from '@/lib/usePaymentRecording';
import MarkDepositReceivedButton, { depositMethodLabel } from '@/components/MarkDepositReceivedButton';
import BookTimeModal from '@/components/BookTimeModal';
import OfferTimesModal from '@/components/OfferTimesModal';
import AssignArtistModal from '@/components/AssignArtistModal';
import ChangeArtistModal from '@/components/ChangeArtistModal';
import SendQuoteModal from '@/components/SendQuoteModal';
import EditBookingModal from '@/components/EditBookingModal';
import CompleteBookingModal from '@/components/CompleteBookingModal';
import { depositOf, recordedSplits } from '@/components/PaymentStep';
import { paymentLabel } from '@/components/PaymentMethodPicker';
import { useBookingManagement } from '@/lib/bookingManagement';
import { useConsentDelivery } from '@/lib/consentDelivery';
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import PhotoViewerModal from '@/components/PhotoViewerModal';
import FirstTip from '@/components/FirstTip';
import { setBookingQuote, setBookingAppointmentType, getStations, getStudioArtists, getClientConsents, getNotes, addNote, deleteNote, getBookingConsentSubmissions, getClientConsentSubmissions, getStudioClients, getStudioClient, generateConsentLink, getStudioBookingPayment, getBookingWorkPhotos, recordStudioBookingPayment, getDepositReceipt, getDepositStatus, getOfferedTimes, listConsentTemplates, requestAvailability, dismissRescheduleRequest, approveRescheduleRequest, offerRescheduleTimes, markRefundSent } from '@/lib/api';
import { useStationAvailability } from '@/lib/useStationAvailability';
import { statusColors, statusLabel, capitalise as cap, displayStatusOf } from '@/lib/status';
import { formatDob as fmtDob, hasArtist, ageFromDob, formatPhone, formatMoney, formatDuration } from '@/lib/format';
import { getCached, setCached } from '@/lib/cache';
import { useLanguage } from '@/lib/i18n';
import { showError, showFeedback } from '@/lib/feedback';
import { bookingActions } from '@/lib/bookingActions';
import { walkInLength } from '@/lib/walkin-length.mjs';
import { normalizeBookingSource } from '@/lib/bookingType';
import { bookingKind, useAppointmentTypes, formatTypeLength, offeredBy, priceBasis, sessionKindLabel } from '@/lib/appointmentTypes';
import { forgetBookings, prefetchFinishTypes } from '@/lib/bookingCache';
import Button, { CloseButton, IconButton } from '@/components/ui/Button';
import MarketingConsent from '@/components/MarketingConsent';
import { Pill, Section, Fact, SkeletonBar, DetailSkeleton, PanelBackdrop, detailStyles } from '@/components/ui/DetailParts';
import ConsentSubmissionCard, { ConsentFlagNotice } from '@/components/ConsentSubmissionCard';
import { describeAvailability } from '@/lib/availability';
import panelLayout from '@/components/ui/DetailPanelLayout.module.css';
import { createPortal } from 'react-dom';
const paidMoney = n => `$${Number(n).toLocaleString('en-AU', { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;


// What the email provider says happened to the offer email.
const OFFER_EMAIL_STATUS = {
  queued: { label: 'Sending' },
  scheduled: { label: 'Sending' },
  sent: { label: 'Sent, not yet delivered' },
  delivered: { label: 'Delivered' },
  opened: { label: 'Opened' },
  clicked: { label: 'Opened' },
  delivery_delayed: { label: 'Delivery delayed', problem: true },
  bounced: { label: 'Bounced: check the email address', problem: true },
  complained: { label: 'Marked as spam by the client', problem: true },
  suppressed: { label: 'Not delivered: this address previously bounced or reported spam', problem: true },
  failed: { label: 'Failed to send', problem: true },
};

// "Today", "Tomorrow", "In 3 days", "Yesterday", "5 days ago" (calendar days).
function relativeDay(date) {
  const day = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((day(date) - day(new Date())) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff > 1 && diff < 60) return `In ${diff} days`;
  if (diff < -1 && diff > -60) return `${-diff} days ago`;
  return null;
}

// The studio's artists (any status, so past artists still show), fetched once per visit
// for their profile photos.
let studioArtistsRequest = null;
function loadStudioArtists() {
  if (!studioArtistsRequest) {
    studioArtistsRequest = getStudioArtists().then(d => d.artists ?? []).catch(() => { studioArtistsRequest = null; return []; });
  }
  return studioArtistsRequest;
}

function fmtDate(iso) {
  if (!iso) return null;
  return new Date(iso).toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' });
}

// "28 Oct, 2:23 pm", with the year only when it isn't this year.
function shortWhen(date) {
  const thisYear = date.getFullYear() === new Date().getFullYear();
  const day = date.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', ...(thisYear ? {} : { year: 'numeric' }) });
  return `${day}, ${date.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}`;
}

function parseStyles(raw) {
  if (!raw) return [];
  try { const v = JSON.parse(raw); return Array.isArray(v) ? v : []; }
  catch { return []; }
}

// ─────────────────────────────────────────────────────────────────────────────

export default function BookingDetailPanel({
  booking,      // full API booking object (snake_case) — may be null while loading
  entry,        // optional: schedule grid entry (camelCase) for immediate display while booking loads
  allBookings,  // optional: all loaded bookings for client history section
  loading,      // optional: booking is still fetching
  actionLoading,
  onClose,
  onAccept,     // optional fn(stationId)
  onReject,     // optional fn()
  onCancel,     // optional fn()
  onComplete,   // optional fn()
  onNoShow,     // optional fn()
  onSendLink,   // optional fn() — for pending bookings
  onConfirm,    // optional fn() — for requires_confirmation bookings
  onReassign,   // optional fn() — for requires_confirmation bookings
  bookTimeArtists, // optional: studio artists — shows "Book a time" on requests
  depositsReady = false, // the studio can collect deposits (Stripe, PayID or bank)
  onBooked,     // optional fn(bookingId) — after "Book a time"
  autoNext = null, // a token: run the next step once the booking has loaded (Needs action buttons)
  embedded = false, // sits inside another surface: fills it, with no backdrop
  onLeave,      // optional fn() — when embedded, close the surface too before going to another page
}) {
  const router = useRouter();
  const { t } = useLanguage();

  // ── Station picker state ───────────────────────────────────────────────────
  const [stationStep,  setStationStep]  = useState(false);
  const [stationError, setStationError] = useState('');
  const [bookTimeOpen, setBookTimeOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [changeArtistOpen, setChangeArtistOpen] = useState(false); // a finished session's real artist
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  // Phones: whether More details is open, for this booking only.
  const [more, setMore] = useState({ booking: null, open: false });
  // Phones get their own short layout: one summary list, the rest under More details.
  const isPhone = useIsPhone();
  const [actionsOpen, setActionsOpen] = useState(false);
  useEffect(() => {
    if (!actionsOpen) return;
    const close = e => { if (e.key === 'Escape') { e.stopPropagation(); setActionsOpen(false); } };
    window.addEventListener('keydown', close, true);
    return () => window.removeEventListener('keydown', close, true);
  }, [actionsOpen]);
  const [resending, setResending] = useState(false);
  const [changeSaving, setChangeSaving] = useState(false); // closing a reschedule request / marking a refund sent
  // Offering the client times to choose from (up to three), as local date + time.
  const [moveOfferOpen, setMoveOfferOpen] = useState(false);
  const [offerSlots, setOfferSlots] = useState([{ date: '', time: '' }, { date: '', time: '' }, { date: '', time: '' }]);
  const [offerOpen, setOfferOpen] = useState(false);
  const [offer, setOffer] = useState(null); // { booking, data } — times the studio offered the client
  const bookingManagement = useBookingManagement();
  const consentDelivery = useConsentDelivery(); // 'auto' | 'manual' | 'in_studio'

  // ── Payment recording status ───────────────────────────────────────────────
  const [paymentSplits, setPaymentSplits] = useState(null); // null = not loaded
  const [recordOpen, setRecordOpen] = useState(false);
  const [recordSaving, setRecordSaving] = useState(false);
  // What the studio just recorded, shown before the next refresh.
  const [paidOverride, setPaidOverride] = useState(null); // { booking, total, methods }
  // Settings → Payments: who records payments. With 'either', one recording is enough.
  const recordingRule = usePaymentRecording();

  // ── Studio notes state (notes table, entity_type='booking') ────────────────
  const [studioNotes, setStudioNotes] = useState(null); // null = loading
  const [noteInput,   setNoteInput]   = useState('');
  const [noteAdding,  setNoteAdding]  = useState(false);

  // ── Consent state ──────────────────────────────────────────────────────────
  const [consent,              setConsent]              = useState(null);
  const [consentVersion,       setConsentVersion]       = useState('1');
  const [consentLoading,       setConsentLoading]       = useState(false);
  const [linkGeneratingId,     setLinkGeneratingId]     = useState(null);
  const [linkSentId,           setLinkSentId]           = useState(null);
  const [consentTemplates,     setConsentTemplates]     = useState([]);

  // ── Contact-book profile (allergies / preferences / pain tolerance) ─────────
  const [clientProfile, setClientProfile] = useState(null);
  const [stationName,   setStationName]   = useState(null);
  const [studioArtists, setStudioArtists] = useState(null);
  // The studio's booking type for this booking (its colour on the schedule).
  const { active: activeTypes, byId: typesById } = useAppointmentTypes();
  const [typeOverride, setTypeOverride] = useState(null); // { booking, id }
  const [quoteOverride, setQuoteOverride] = useState(null); // { booking, value }: repriced by a type
  const [typeSaving, setTypeSaving] = useState(false);
  const [artistPhotoFailed, setArtistPhotoFailed] = useState(false);

  // ── Consent submissions (new template system) ──────────────────────────────
  const [consentSubmissions,  setConsentSubmissions]  = useState([]);
  const [showOlderForms, setShowOlderForms] = useState(false);
  const [submissionsLoading,  setSubmissionsLoading]  = useState(false);

  // ── Normalise fields from booking (priority) with entry as fallback ────────
  const [cancelledDepositId, setCancelledDepositId] = useState(null);
  const depositCancelled = cancelledDepositId === (booking?.id ?? entry?.bookingId);
  // Set after "Mark deposit received" so the panel updates before the next refresh.
  const [receivedDeposit, setReceivedDeposit] = useState(null);
  const depositReceived = receivedDeposit?.id === (booking?.id ?? entry?.bookingId) ? receivedDeposit : null;
  const b           = booking ?? entry ?? {};
  const bookingId   = booking?.id     ?? entry?.bookingId;
  const clientName  = booking?.requester_name    ?? entry?.clientName    ?? '—';
  const email       = booking?.requester_email   ?? entry?.requesterEmail ?? null;
  const phone       = booking?.requester_phone   ?? entry?.phone          ?? null;
  const dob         = booking?.dob               ?? null;
  const artistId    = booking?.artist_id          ?? entry?.artistId   ?? null;
  const artistName  = booking?.artist_name        ?? entry?.artistName ?? null;
  const appointmentTypeId = typeOverride && typeOverride.booking === bookingId
    ? typeOverride.id
    : booking?.appointment_type_id ?? entry?.appointmentTypeId ?? null;
  // Artist photo: from the artists the page already has, otherwise the studio's list.
  const artistPhoto = artistId
    ? [...(bookTimeArtists ?? []), ...(studioArtists ?? [])].find(a => a.artistId === artistId || a.id === artistId)?.profileImage ?? null
    : null;
  useEffect(() => {
    if (!artistId || studioArtists || (bookTimeArtists ?? []).some(a => (a.artistId === artistId || a.id === artistId) && a.profileImage)) return;
    let live = true;
    loadStudioArtists().then(list => { if (live) setStudioArtists(list); });
    return () => { live = false; };
  }, [artistId, studioArtists, bookTimeArtists]);
  useEffect(() => { setArtistPhotoFailed(false); }, [artistPhoto]);
  const sessionType = booking?.session_type      ?? entry?.sessionType    ?? null;
  const placement   = booking?.body_location     ?? entry?.placement      ?? null;
  const sizeRaw     = booking?.size              ?? entry?.size           ?? null;
  const sizeUnit    = booking?.size_unit         ?? null;
  // Old entries store combined "10cm"; new entries store numeric size + separate size_unit.
  const size        = sizeRaw && sizeUnit && /^[\d.]+$/.test(sizeRaw) ? `${sizeRaw} ${sizeUnit}` : sizeRaw;
  const color       = booking?.color             ?? null;
  const design      = booking?.design_details    ?? entry?.designDetails  ?? null;
  const notes       = booking?.additional_notes  ?? entry?.notes          ?? null;
  const availability = describeAvailability(booking?.availability_windows);
  const earliestDate = booking?.earliest_date
    ? new Date(`${String(booking.earliest_date).slice(0, 10)}T12:00:00`).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
    : null;
  const refImages   = booking?.reference_images  ?? [];
  // quoteOverride is null until a type reprices it, and bookingId is undefined until the
  // booking loads, so check both (null?.booking === undefined would otherwise match).
  const quote       = (quoteOverride && quoteOverride.booking === bookingId ? quoteOverride.value : null) ?? booking?.estimated_quote ?? entry?.estimatedQuote ?? null;
  const duration    = booking?.proposed_duration_minutes ?? entry?.durationMins ?? null;
  const chosenTime  = booking?.chosen_time       ?? entry?.chosenTime     ?? null;
  const proposedTime = booking?.proposed_time_primary    ?? null;
  const rawStatus   = booking?.status ?? entry?.status ?? null;
  const status      = (depositCancelled && rawStatus === 'awaiting_payment') || (depositReceived?.status === 'confirmed') ? 'confirmed' : rawStatus;
  const depositRequired   = !depositCancelled && (booking?.deposit_required ?? false);
  const depositAmount     = depositCancelled ? null : booking?.deposit_amount ?? null;
  const depositPaidAt     = booking?.deposit_paid_at     ?? depositReceived?.at ?? null;
  const depositConfirmedAt = booking?.deposit_confirmed_at ?? depositReceived?.at ?? null;
  const depositPaid       = !!depositPaidAt || !!(entry?.depositPaid);
  const paid              = paidOverride?.booking === bookingId ? paidOverride : null;
  const finalPrice        = paid?.total ?? booking?.final_price ?? null;
  const paymentMethod     = paid?.methods ?? booking?.payment_method ?? null;
  const outcomeAt         = booking?.outcome_recorded_at ?? null;
  const aftercareInstructions = booking?.aftercare_instructions ?? null;
  // A client's own reason from the cancel page; the old placeholder code isn't a reason.
  const cancelReason      = booking?.cancellation_reason && booking.cancellation_reason !== 'client_requested' ? booking.cancellation_reason : null;
  const source            = booking?.source              ?? null;
  const stationId         = booking?.station_id          ?? entry?.stationId   ?? null;
  const createdAt              = booking?.created_at                   ?? entry?.createdAt ?? null;
  const updatedAt              = booking?.updated_at                   ?? null;
  const holdExpiresAt          = booking?.hold_expires_at              ?? null;
  const selectionTokenExpiresAt = booking?.selection_token_expires_at  ?? null;

  // Under the 5-status model a no-show is stored as status='completed' with
  // outcome='no_show', so "completed" visuals must exclude no-shows explicitly.
  const isNoShow      = status === 'completed' && booking?.outcome === 'no_show';
  const isCompleted   = status === 'completed';
  const showCompleted = isCompleted && !isNoShow;

  const today      = new Date().toLocaleDateString('en-CA');
  const chosenDate = chosenTime ? chosenTime.slice(0, 10) : null;
  const isFutureConfirmed = status === 'confirmed' && chosenDate && chosenDate > today;
  const canAccept         = false; // Accept removed for pending/awaiting_payment — use Send Link flow
  const canComplete       = status === 'confirmed' && chosenDate && chosenDate <= today;
  // Finish session opens on the booking types: fetch them while the booking is being read,
  // so the form comes up whole when it's tapped.
  const finishable = Boolean(canComplete && onComplete && bookingId);
  useEffect(() => { if (finishable) prefetchFinishTypes(bookingId); }, [finishable, bookingId]);
  const canReject         = status === 'pending' || status === 'awaiting_payment';
  // "Artists confirm" studios: the studio assigns a request to an artist, who sends the
  // client times, a quote and the session length from the app. No "choose a time" link.
  const isStudioRequest   = normalizeBookingSource(booking?.source ?? entry?.source) === 'studio';
  const artistSendsTimes  = bookingManagement === 'artist' && isStudioRequest;
  // Studio requests follow the studio's flow (send a quote / assign an artist, then times);
  // the "choose a time" link is for other bookings.
  const canSendLink       = (status === 'pending' || status === 'awaiting_payment') && !isStudioRequest;
  const canAcceptReject   = canAccept || canReject; // kept for layout gate
  const canConfirm        = status === 'requires_confirmation';
  // A booked appointment (not finished or cancelled) can have its time, length, artist
  // and station changed.
  const canEdit           = Boolean(booking?.chosen_time) && ['confirmed', 'requires_confirmation', 'awaiting_payment'].includes(rawStatus) && !isCompleted;
  // When the studio confirms booking times (Settings → Booking requests), it can book any open
  // request straight into a time, without the artist.
  const canBookTime       = bookingManagement === 'studio' && Boolean(bookTimeArtists) && ['pending', 'awaiting_payment', 'requires_confirmation'].includes(status) && !booking?.deposit_paid_at && !booking?.deposit_confirmed_at;

  // The studio answers a request in one reply: price, length and up to three times (with
  // or without the client's availability). Other bookings without availability get the
  // "choose a time" link.
  const hasAvailabilityWindows = Array.isArray(booking?.availability_windows) && booking.availability_windows.length > 0;
  // A deep link can render before either the summary or full booking has loaded.
  // Two missing IDs must not count as a match for an offer or receipt.
  const currentOffer      = bookingId && offer?.booking === bookingId ? offer.data : null;
  // Also replaces an unanswered "choose a time" link (awaiting payment, no time yet).
  const canOfferTimes     = bookingManagement === 'studio' && Boolean(bookTimeArtists)
    && (hasAvailabilityWindows || (isStudioRequest && Boolean(booking?.requester_email)))
    && (status === 'pending' || (status === 'awaiting_payment' && !chosenTime));
  const canAssignArtist   = artistSendsTimes && status === 'pending' && !hasArtist(artistId) && Boolean(bookTimeArtists);
  const waitingOnArtist   = artistSendsTimes && status === 'pending' && hasArtist(artistId);
  // No weekly availability yet: the client is (or will be) asked for it by email.
  const availabilityRequest = booking?.availability_request ?? null;
  const waitingOnAvailability = status === 'pending' && isStudioRequest && !hasAvailabilityWindows && Boolean(availabilityRequest?.requested_at) && !availabilityRequest?.received_at;
  // None of the offered times suited, and the client said when they're free instead.
  const offerTurnedDown = status === 'pending' && Boolean(availabilityRequest?.after_offer) && Boolean(availabilityRequest?.received_at);
  const canSendQuote      = bookingManagement === 'studio' && isStudioRequest && status === 'pending' && !hasAvailabilityWindows && Boolean(booking?.requester_email);
  const clientFirst       = (booking?.requester_name ?? entry?.clientName ?? 'The client').split(' ')[0];
  // Cancellations and reschedules: an open request for a new time, and a deposit the
  // studio has to send back itself (or one that was refunded).
  const rescheduleRequest = booking?.status === 'confirmed' ? booking?.reschedule_request ?? null : null;
  const refundOwed        = booking?.deposit_refund_required === true;
  const refundedAt        = booking?.deposit_refunded_at ?? null;
  const refundOwedAmount  = formatMoney(booking?.deposit_refund_amount ?? booking?.deposit_amount ?? 0);

  // "In progress" during the session, "To finish" once its end time has passed, "No-show".
  const displayStatus = isNoShow ? 'no_show'
    : displayStatusOf({ status, outcome: booking?.outcome, chosen_time: chosenTime, proposed_duration_minutes: booking?.proposed_duration_minutes, length_open: booking?.length_open }) ?? status;
  const sc = statusColors(displayStatus);

  // ── Station availability (pre-fetched so the picker is instant on Accept) ──
  const apptTime = chosenTime ?? proposedTime ?? '';
  const apptDate = apptTime ? apptTime.slice(0, 10) : '';
  const { stations: availableStations, loading: stationsLoading } = useStationAvailability({
    date: apptDate,
    startTime: apptTime,
    durationMins: duration ?? 60,
    excludeBookingId: bookingId ?? '',
  });

  // ── Load payment split recordings for completed bookings ─────────────────
  useEffect(() => {
    if (!bookingId || !isCompleted) { setPaymentSplits(null); return; }
    getStudioBookingPayment(bookingId)
      .then(d => setPaymentSplits(d.all_splits ?? d.splits ?? []))
      .catch(() => setPaymentSplits([]));
  }, [bookingId, isCompleted]);

  // ── Photos of the finished work (the artist adds them in the app) ─────────
  const [workPhotos, setWorkPhotos] = useState(null); // { booking, photos }
  useEffect(() => {
    if (!bookingId || !showCompleted) { setWorkPhotos(null); return; }
    let live = true;
    getBookingWorkPhotos(bookingId)
      .then(photos => { if (live) setWorkPhotos({ booking: bookingId, photos }); })
      .catch(() => { if (live) setWorkPhotos(null); });
    return () => { live = false; };
  }, [bookingId, showCompleted, updatedAt]);
  const finishedPhotos = bookingId && workPhotos?.booking === bookingId ? workPhotos.photos : [];
  const [viewingPhoto, setViewingPhoto] = useState(null); // index open in the photo viewer
  useEffect(() => { setViewingPhoto(null); }, [bookingId]);

  // ── Times the studio offered, while the client chooses ─────────────────────
  useEffect(() => {
    // Offered times wait in Awaiting payment until the client picks one.
    const waiting = status === 'pending' || (status === 'awaiting_payment' && !chosenTime);
    if (!bookingId || !waiting || !bookingManagement) { setOffer(null); return; }
    let live = true;
    getOfferedTimes(bookingId)
      .then(data => { if (live) setOffer({ booking: bookingId, data }); })
      .catch(() => { if (live) setOffer(null); });
    return () => { live = false; };
  }, [bookingId, status, chosenTime, bookingManagement]);

  // ── How a manually recorded deposit was paid (PayID, bank transfer, cash) ──
  const [depositReceipt, setDepositReceipt] = useState(null);
  useEffect(() => {
    if (!bookingId || !depositPaidAt) { setDepositReceipt(null); return; }
    if (depositReceived?.method) { setDepositReceipt({ booking: bookingId, method: depositReceived.method }); return; }
    let live = true;
    getDepositReceipt(bookingId)
      .then(r => { if (live) setDepositReceipt({ booking: bookingId, method: r?.method ?? null }); })
      .catch(() => { if (live) setDepositReceipt(null); });
    return () => { live = false; };
  }, [bookingId, depositPaidAt, depositReceived?.method]);
  const depositPaidVia = bookingId && depositReceipt?.booking === bookingId ? depositMethodLabel(depositReceipt.method) : null;
  // Paid with no PayID / bank / cash record means it was paid through Vanta, with the platform fee.
  const paidByStripe = Boolean(depositPaidAt && depositReceipt?.booking === bookingId && !depositReceipt.method);

  // The client says they paid by PayID / bank transfer: the studio checks it arrived.
  const [depositClaim, setDepositClaim] = useState(null);
  useEffect(() => {
    if (!bookingId || !depositRequired || depositConfirmedAt) { setDepositClaim(null); return; }
    let live = true;
    getDepositStatus(bookingId)
      .then(d => { if (live) setDepositClaim(d.client_claim ? { booking: bookingId, ...d.client_claim } : null); })
      .catch(() => { if (live) setDepositClaim(null); });
    return () => { live = false; };
  }, [bookingId, depositRequired, depositConfirmedAt]);
  const clientSaysPaid = depositClaim?.booking === bookingId && !depositConfirmedAt ? depositClaim : null;

  // ── Load studio notes for this booking ─────────────────────────────────────
  useEffect(() => {
    if (!bookingId) { setStudioNotes([]); return; }
    setStudioNotes(null);
    getNotes('booking', bookingId)
      .then(d => setStudioNotes(d.notes ?? []))
      .catch(() => setStudioNotes([]));
  }, [bookingId]);

  async function handleAddNote() {
    if (!noteInput.trim() || !bookingId) return;
    setNoteAdding(true);
    try {
      const d = await addNote('booking', bookingId, noteInput.trim());
      setStudioNotes(prev => [d.note, ...(prev ?? [])]);
      setNoteInput('');
    } catch (error) { showError(error); }
    finally { setNoteAdding(false); }
  }

  async function handleDeleteNote(id) {
    try {
      await deleteNote(id);
      setStudioNotes(prev => (prev ?? []).filter(n => n.id !== id));
    } catch (error) { showError(error); }
  }

  // ── Load consent templates (once) ─────────────────────────────────────────
  useEffect(() => {
    const cached = getCached('consent:templates');
    if (cached) { setConsentTemplates(cached); return; }
    listConsentTemplates().then(d => { const list = d.templates ?? []; setCached('consent:templates', list); setConsentTemplates(list); }).catch(() => {});
  }, []);

  // ── Consent ────────────────────────────────────────────────────────────────
  useEffect(() => {
    setConsent(null);
    setConsentVersion('1');
    if (!email) return;
    setConsentLoading(true);
    getClientConsents([email])
      .then(data => {
        setConsent((data.consents ?? {})[email] ?? null);
        setConsentVersion(data.current_version ?? '1');
      })
      .catch(() => {})
      .finally(() => setConsentLoading(false));
  }, [email]);

  // Consent is per booking: only forms signed for this booking count (loaded below), not
  // forms the client signed for other bookings.
  const consentStatus = consentSubmissions.length > 0 ? 'current' : 'none';
  const consentLabel = { current: t('clients_consented'), outdated: t('clients_outdated'), none: t('clients_no_consent') }[consentStatus];

  // Match this booking's client against the contact book for their saved profile.
  useEffect(() => {
    setClientProfile(null);
    if (!email && !phone) return;
    const emailKey = email ? email.toLowerCase() : null;
    const phoneKey = phone ? phone.replace(/[^0-9+]/g, '') : null;
    const apply = (clients) => {
      const match = (clients ?? []).find(c =>
        (emailKey && c.email && c.email.toLowerCase() === emailKey) ||
        (phoneKey && c.phone && c.phone.replace(/[^0-9+]/g, '') === phoneKey)
      );
      setClientProfile(match ?? null);
    };
    const cached = getCached('clients:contacts');
    if (cached) { apply(cached); return; }
    getStudioClients()
      .then(d => { const c = d.clients ?? []; setCached('clients:contacts', c); apply(c); })
      .catch(() => {});
  }, [email, phone]);

  // ── Resolve assigned station name from its id ──────────────────────────────
  useEffect(() => {
    setStationName(entry?.stationName ?? null);
    if (!stationId) return;
    if (entry?.stationName) return;
    const apply = (stations) => {
      const st = (stations ?? []).find(s => s.id === stationId);
      if (st) setStationName(st.name);
    };
    const cached = getCached('stations:all');
    if (cached) { apply(cached); return; }
    getStations()
      .then(d => { const s = d.stations ?? []; setCached('stations:all', s); apply(s); })
      .catch(() => {});
  }, [stationId, entry?.stationName]);

  // Date of birth from the booking, or else from the client's saved profile.
  const clientDob         = dob || clientProfile?.dob || null;
  // Book again: New booking with this client (and their artist) filled in.
  function bookAgain() {
    const client = { id: booking?.client_id ?? null, name: clientName, email: email ?? '', phone: phone ?? '', dob: clientDob ? String(clientDob).slice(0, 10) : '' };
    onClose?.();
    window.dispatchEvent(new CustomEvent('vanta:open-new-appointment', { detail: { slot: { client, artistId: hasArtist(booking?.artist_id) ? booking.artist_id : '' } } }));
  }
  const clientAge         = ageFromDob(clientDob ? String(clientDob).slice(0, 10) : null);
  const designPreferences = parseStyles(clientProfile?.design_preferences);
  const allergies         = clientProfile?.allergies || null;
  const painTolerance     = clientProfile?.pain_tolerance || null;

  async function changeAppointmentType(typeId) {
    if (!bookingId) return;
    const previous = appointmentTypeId;
    setTypeOverride({ booking: bookingId, id: typeId });
    setTypeSaving(true);
    try {
      const next = typeId ? typesById[typeId] : null;
      const result = await setBookingAppointmentType(bookingId, typeId, { reprice: Boolean(next?.price_basis) });
      if (result?.estimated_quote != null && result.estimated_quote !== quote) {
        setQuoteOverride({ booking: bookingId, value: result.estimated_quote });
        showFeedback(`Price updated to $${Number(result.estimated_quote).toLocaleString('en-AU')} from ${artistName ? `${artistName.split(' ')[0]}’s` : 'the artist’s'} ${priceBasis(next.price_basis).label.toLowerCase()}`, 'success');
      }
      forgetBookings();
      window.dispatchEvent(new Event('booking-created')); // the schedule recolours
    } catch (error) {
      setTypeOverride({ booking: bookingId, id: previous });
      showError(error);
    } finally { setTypeSaving(false); }
  }

  async function handleSendConsentLink(templateId) {
    if (!email) return;
    setLinkGeneratingId(templateId);
    try {
      // '__inline__' is the sentinel for the compact booking-panel send button;
      // resolve to the first template if one exists, otherwise send without.
      const actualId = templateId === '__inline__'
        ? (consentTemplates[0]?.id || undefined)
        : (templateId || undefined);
      const sent = await generateConsentLink(email, actualId, undefined, { bookingId });
      if (sent?.emailed !== false) setLinkSentId(templateId);
      setTimeout(() => setLinkSentId(null), 3000);
    } catch (e) { showError(e); }
    finally { setLinkGeneratingId(null); }
  }

  // Signing in the studio: the form for this booking opens here, on the studio's device.
  // Sign here: the form opens in a new tab on this device for the client to sign. The tab
  // opens inside the tap (a tab opened after waiting for the link would be blocked).
  async function openConsentHere() {
    if (!email) return;
    const tab = window.open('', '_blank');
    setLinkGeneratingId('__here__');
    try {
      const link = await generateConsentLink(email, consentTemplates[0]?.id || undefined, undefined, { bookingId, sendEmail: false });
      if (!link?.url) { tab?.close(); return; }
      if (tab) { tab.opener = null; tab.location.href = link.url; } else window.location.href = link.url;
    } catch (e) { tab?.close(); showError(e); }
    finally { setLinkGeneratingId(null); }
  }

  // ── Load consent submissions ───────────────────────────────────────────────
  // Forms signed for this booking; if none, the forms this client signed with the studio.
  // Only the newest is loaded at first; the rest when "Show earlier forms" is pressed.
  // (A backend without `limit` sends every form and no total: then nothing more to load.)
  const [consentMore, setConsentMore] = useState(null); // { total, source, complete, loading }
  useEffect(() => {
    let live = true;
    setConsentSubmissions([]);
    setConsentMore(null);
    setShowOlderForms(false);
    if (!bookingId) return;
    setSubmissionsLoading(true);
    const page = d => ({ subs: d.submissions ?? [], total: d.total ?? (d.submissions ?? []).length, complete: d.total == null });
    // Both at once rather than one after the other.
    getBookingConsentSubmissions(bookingId, 1)
      .then(async d => {
        // Only this booking's forms: consent is per booking.
        const found = { ...page(d), source: 'booking' };
        if (!live) return;
        setConsentSubmissions(found.subs);
        setConsentMore({ total: found.total, source: found.source, complete: found.complete || found.subs.length >= found.total, loading: false });
      })
      .catch(() => {})
      .finally(() => { if (live) setSubmissionsLoading(false); });
    return () => { live = false; };
  }, [bookingId, email]);

  async function toggleOlderForms() {
    if (showOlderForms || consentMore?.complete) { setShowOlderForms(v => !v); return; }
    setConsentMore(m => ({ ...m, loading: true }));
    try {
      const d = consentMore.source === 'booking' ? await getBookingConsentSubmissions(bookingId) : await getClientConsentSubmissions(email);
      setConsentSubmissions(d.submissions ?? []);
      setConsentMore(m => ({ ...m, complete: true, loading: false }));
      setShowOlderForms(true);
    } catch (error) {
      setConsentMore(m => ({ ...m, loading: false }));
      showError(error);
    }
  }

  // ── Station picker ─────────────────────────────────────────────────────────
  function handleAcceptClick() {
    if (!onAccept) return;
    if (!apptDate) { setStationError('This booking has no requested time to accept.'); return; }
    if (stationsLoading) return;
    if (!availableStations || availableStations.length === 0) {
      setStationError('No stations available at that time.');
      return;
    }
    setStationError('');
    setStationStep(true);
  }

  // ── Client history ─────────────────────────────────────────────────────────
  // The client's own booking list from the contact book, wherever the panel is opened;
  // else whatever bookings the page has loaded.
  // Only the most recent few are loaded at first (one extra, as this booking is usually
  // among them); "Show all" loads the rest.
  const HISTORY_SHOWN = 5;
  const [historyLoaded, setHistoryLoaded] = useState(null); // { key, bookings, total, complete }
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [historyLoadingAll, setHistoryLoadingAll] = useState(false);
  useEffect(() => { setShowAllHistory(false); }, [bookingId]);
  useEffect(() => {
    const key = clientProfile?.id;
    if (!key) return;
    let live = true;
    getStudioClient(key, { bookingsLimit: HISTORY_SHOWN + 1 })
      .then(d => {
        if (!live) return;
        const list = d.bookings ?? [];
        const total = d.bookings_total ?? list.length;
        setHistoryLoaded({ key, bookings: list, total, complete: list.length >= total });
      })
      .catch(() => {});
    return () => { live = false; };
  }, [clientProfile?.id]);
  const historyFromProfile = historyLoaded && historyLoaded.key === clientProfile?.id ? historyLoaded : null;
  const clientHistory = (historyFromProfile ? historyFromProfile.bookings : (allBookings ?? []).filter(bk => bk.requester_email === email))
    .filter(bk => bk.id !== bookingId)
    .sort((a, b) => new Date(b.chosen_time || b.proposed_time_primary || b.created_at || 0) - new Date(a.chosen_time || a.proposed_time_primary || a.created_at || 0));
  // How many other bookings there are in all, counting ones not loaded yet. This booking
  // is the client's own, so it's in the total unless the full list shows otherwise.
  const historyTotal = historyFromProfile && !historyFromProfile.complete
    ? Math.max(clientHistory.length, historyFromProfile.total - 1)
    : clientHistory.length;

  async function toggleAllHistory() {
    if (showAllHistory || !historyFromProfile || historyFromProfile.complete) { setShowAllHistory(v => !v); return; }
    setHistoryLoadingAll(true);
    try {
      const d = await getStudioClient(historyFromProfile.key);
      const list = d.bookings ?? [];
      setHistoryLoaded({ key: historyFromProfile.key, bookings: list, total: list.length, complete: true });
      setShowAllHistory(true);
    } catch (error) { showError(error); }
    finally { setHistoryLoadingAll(false); }
  }


  const panelStyle = embedded ? { ...p.panel, position: 'relative', top: 'auto', right: 'auto', bottom: 'auto', width: '100%', height: '100%', borderLeft: 0, boxShadow: 'none', zIndex: 'auto', background: 'var(--bg-modal)' } : p.panel;

  // The time is booked and the client has a link to pay the deposit.
  const depositLinkOut = status === 'awaiting_payment' && Boolean(chosenTime) && depositRequired && Number(depositAmount) > 0
    && !depositPaidAt && !depositConfirmedAt;
  async function resendDepositLink() {
    try {
      await bookingActions.sendSelectionLink(bookingId, {
        depositRequired: true, depositAmount: Number(depositAmount),
        durationMinutes: booking?.duration_minutes ?? booking?.proposed_duration_minutes ?? null,
        estimatedQuote: booking?.estimated_quote ?? null,
        artistId: hasArtist(artistId) ? String(artistId) : null,
      });
      showFeedback(`Sent ${(booking?.requester_name || 'the client').split(' ')[0]} the payment link again`, 'success');
      forgetBookings();
      await onBooked?.(bookingId);
    } catch (e) { showError(e); }
  }

  // Needs action's one-tap buttons: run the next step once it's known (the booking and the
  // studio's booking mode loaded), once per tap.
  const mainStep = useRef(null);
  const ranNext = useRef(null);
  useEffect(() => {
    if (!autoNext || ranNext.current === autoNext || !booking?.id || bookingManagement === null) return;
    const step = mainStep.current;
    if (!step || step.booking !== booking.id) return;
    ranNext.current = autoNext;
    step.run();
  });

  // While the full booking is fetching, show only the header + a loading state —
  // keep the detail sections hidden rather than rendering them from partial data.
  if (loading) {
    return (
      <>
      {!embedded && <PanelBackdrop onClose={onClose} />}
      <aside className={`studio-booking-detail ${panelLayout.panel}`} aria-label={`${clientName} booking details`} aria-busy="true" style={panelStyle}>
        <div className="studio-bdp-header" style={p.header}>
          <div className="studio-bdp-headtext" style={p.headerText}>
            <span style={p.title}>{clientName}</span>
            <div style={p.contact}><SkeletonBar w={isPhone ? 118 : 210} h={13} /></div>
            <div style={p.headerPills}><SkeletonBar w={92} h={26} round /><SkeletonBar w={isPhone ? 84 : 120} h={26} round /></div>
          </div>
          <CloseButton onClick={onClose} aria-label="Close booking details" />
        </div>
        <BookingSkeleton label={t('loading')} phone={isPhone} />
        {/* Phones: where the action bar will be, so nothing jumps when it loads. */}
        {isPhone && <div className="studio-bdp-actions" aria-hidden="true" style={p.actions}><SkeletonBar w={52} h={48} /><span style={{ flex: 1, display: 'flex' }}><SkeletonBar w="100%" h={48} /></span></div>}
      </aside>
      </>
    );
  }

  const moreOpen = more.booking === bookingId && more.open;
  // The studio's booking type, in its schedule colour, beside the status; change it here.
  const typeChip = bookingId && booking && (activeTypes.length > 0 || appointmentTypeId) ? (() => {
              // The studio's booking type, in its schedule colour; change it here.
              const current = appointmentTypeId ? typesById[appointmentTypeId] : null;
              // The booking's artist's types; its current one stays listed even if it's no
              // longer one of theirs (removed, or the booking moved to another artist).
              const offered = offeredBy(activeTypes, booking.artist_id, bookingKind(booking));
              const options = current && !offered.some(t => t.id === current.id) ? [current, ...offered] : offered;
              return (
                <label className="studio-type-chip" style={{ ...p.typeTag, ...p.typeChip, ...(current ? { borderColor: current.color, background: `color-mix(in srgb, ${current.color} 12%, var(--bg-card))`, color: 'var(--text)' } : {}) }}>
                  <span aria-hidden="true" style={{ ...p.typeDot, background: current?.color ?? 'transparent', border: current ? 'none' : '1.5px dashed var(--text-muted)' }} />
                  <span>{typeSaving ? 'Saving…' : current?.name ?? 'Booking type'}</span>
                  <span aria-hidden="true" style={{ fontSize: '0.7rem', opacity: 0.7 }}>▾</span>
                  <select aria-label="Booking type" value={appointmentTypeId ?? ''} disabled={typeSaving} onChange={e => changeAppointmentType(e.target.value || null)} style={p.typeSelect}>
                    <option value="">No type</option>
                    {options.map(type => <option key={type.id} value={type.id}>{type.name} ({formatTypeLength(type.duration_minutes)}){type.archived ? ' (removed)' : ''}</option>)}
                  </select>
                </label>
              );
  })() : null;
  const offeredTimes = !chosenTime && currentOffer?.times?.length ? currentOffer.times : null;
  const heroTime = chosenTime ?? (offeredTimes ? null : proposedTime) ?? null;
  const heroCaption = chosenTime ? 'Appointment' : offeredTimes ? `Times offered · waiting for ${clientName !== '—' ? clientName.split(' ')[0] : 'the client'} to choose` : proposedTime ? 'Proposed time' : 'Time to be arranged';
  const offerDuration = offeredTimes && currentOffer?.duration_minutes
    ? formatDuration(currentOffer.duration_minutes) : null;
  const heroMeta = offeredTimes
    ? [offerDuration, currentOffer?.artist_name, currentOffer?.deposit_amount ? `${formatMoney(currentOffer.deposit_amount)} deposit to confirm` : null].filter(Boolean).join(' · ')
    : null;
  const depositTone = depositConfirmedAt ? 'success' : depositPaid ? 'warning' : 'danger';
  // What happened to this booking, oldest first, from the dates the booking keeps.
  // A booking is confirmed when its deposit is confirmed, or without a deposit when the
  // client picks a time. That pick isn't recorded, so then "Confirmed" has no date.
  // MarketingConsent shows only when the client's marketing choices have loaded.
  const hasMarketing = Boolean(clientProfile && clientProfile.email_marketing_opt_in !== undefined && email && clientProfile.id);
  const firstName = clientName !== '—' ? clientName.split(' ')[0] : 'Client';
  const ended = ['cancelled', 'rejected', 'declined', 'timed_out'].includes(rawStatus);
  const wasConfirmed = ['confirmed', 'completed'].includes(rawStatus) || (ended && Boolean(booking?.confirmed_at || depositConfirmedAt));
  // Older bookings have no confirmed_at: the deposit, or the client's claim (which confirms them), dates it.
  const confirmedAt = booking?.confirmed_at ?? depositConfirmedAt ?? (wasConfirmed ? clientSaysPaid?.recorded_at : null) ?? null;
  const toMinute = at => Math.floor(new Date(at).getTime() / 60000);
  // A walk-in has no request, confirmation or upcoming appointment: it starts when the
  // client filled in the walk-in form (or when the studio added them).
  const walkIn = normalizeBookingSource(source) === 'walkin';
  const walkInFormAt = booking?.walkin_form_at ?? null;
  const timeline = [
    walkIn
      ? (walkInFormAt || createdAt) && { at: walkInFormAt || createdAt, label: walkInFormAt ? 'Filled in the walk-in form' : 'Added as a walk-in', first: true }
      : createdAt && { at: createdAt, label: t('bdp_requested_at'), first: true },
    currentOffer?.email_sent_at && { at: currentOffer.email_sent_at, label: 'Times offered' },
    status === 'awaiting_payment' && updatedAt && { at: updatedAt, label: t('bdp_link_sent') },
    clientSaysPaid?.recorded_at && { at: clientSaysPaid.recorded_at, label: `${firstName} says they paid the deposit` },
    depositPaidAt && { at: depositPaidAt, label: `Deposit paid${depositPaidVia ? ` by ${depositPaidVia}` : ''}` },
    !walkIn && confirmedAt && { at: confirmedAt, label: 'Booking confirmed' },
    !walkIn && chosenTime && !ended && { at: chosenTime, label: 'Session' },
    booking?.artist_outcome_recorded_at && { at: booking.artist_outcome_recorded_at, label: 'Artist recorded the session' },
    outcomeAt && { at: outcomeAt, label: isNoShow ? 'Marked as no show' : 'Marked complete' },
    ended && updatedAt && { at: updatedAt, label: statusLabel(rawStatus) },
  ].filter(item => item && Number.isFinite(new Date(item.at).getTime()))
    // Same minute keeps the order above (they said they paid, then it was confirmed).
    .sort((a, b) => (a.first ? -1 : b.first ? 1 : toMinute(a.at) - toMinute(b.at)));
  if (wasConfirmed && !confirmedAt && !walkIn) {
    // Undated: goes just before the appointment, or at the end.
    const at = timeline.findIndex(item => item.label === 'Session');
    timeline.splice(at < 0 ? timeline.length : at, 0, { at: null, label: 'Booking confirmed' });
  }
  const now = Date.now();
  const hasTimeline = timeline.length > 0 || (status === 'awaiting_payment' && selectionTokenExpiresAt) || (holdExpiresAt && canConfirm);

  const canViewClient = Boolean(email || (clientName && clientName !== '—'));
  function openClient() {
    const key = email || clientName;
    (onLeave ?? onClose)?.();
    router.push(`/dashboard/clients?client=${encodeURIComponent(key)}`);
  }

  // The tattoo the client asked for: what the studio prices and picks times for.
  const requestStage = ['pending', 'awaiting_payment'].includes(status) && !chosenTime;
  // On phones the summary's Session row already shows size, placement and colour.
  const phoneShowsDetails = isPhone;
  const tattooSection = (
    <>
        {/* The old session_type size bucket isn't shown (see the phone summary's Session row). */}
        {((!phoneShowsDetails && (placement || size || color)) || design || refImages.length > 0 || earliestDate || availability.length > 0) && (
          <Section title={booking?.session_type === 'piercing' ? 'Piercing' : 'Tattoo'}>
            {placement && !phoneShowsDetails && <Fact label={t('bdp_placement')}>{placement}</Fact>}
            {size && !phoneShowsDetails && <Fact label={t('bdp_size')}>{size}</Fact>}
            {color && !phoneShowsDetails && <Fact label={t('bdp_style')}>{color.replace(/^Color\b/, 'Colour')}</Fact>}
            {design      && <Fact label={t('bdp_design')} block>{design}</Fact>}
            {earliestDate && <Fact label="Earliest date">{earliestDate}</Fact>}
            {availability.length > 0 && (
              <Fact label="Weekly availability" block>
                {availability.map(a => <span key={a.day} style={{ display: 'block' }}><span style={{ fontWeight: 600 }}>{a.day}</span> · {a.times}</span>)}
              </Fact>
            )}
            {refImages.length > 0 && (
              <div>
                <span style={p.factLabel}>{t('bdp_ref_photos')}</span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.5rem' }}>
                  {refImages.map(img => (
                    <a key={img.id} href={img.signed_url} target="_blank" rel="noopener noreferrer" style={p.thumb}>
                      <img src={img.signed_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </Section>
        )}
    </>
  );

  return (
    <>
    {!embedded && <PanelBackdrop onClose={onClose} />}
    <aside className={`studio-booking-detail ${panelLayout.panel}`} aria-label={`${clientName} booking details`} data-more={moreOpen ? 'open' : undefined} style={panelStyle}>
      <div className="studio-bdp-header" style={p.header}>
        <div className="studio-bdp-headtext" style={p.headerText}>
          {/* On a phone the name is the way to the client's page (no separate View client row). */}
          {canViewClient ? (
            <button type="button" className="studio-bdp-name" onClick={openClient} aria-label={`${clientName}, view client`}
              style={{ ...p.title, background: 'none', border: 0, padding: 0, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', alignSelf: 'flex-start' }}>
              {clientName}<span className="studio-bdp-name-chevron" aria-hidden="true"> ›</span>
            </button>
          ) : <span style={p.title}>{clientName}</span>}
          {(email || phone || clientAge != null) && (
            <div className="studio-bdp-contact" style={p.contact}>
              {email && (
                <button type="button" className="studio-bdp-email" style={p.contactLink} title="Copy email" aria-label={`Copy email: ${email}`}
                  onClick={() => navigator.clipboard.writeText(email).then(() => showFeedback('Email copied.', 'success')).catch(showError)}>
                  {email}
                </button>
              )}
              {email && phone && <span className="studio-bdp-sep" aria-hidden="true" style={{ color: 'var(--text-ghost)' }}>·</span>}
              {phone && <a href={`sms:${phone}`} style={p.contactLink} title="Send a text">{formatPhone(phone)}</a>}
              {clientAge > 0 && (email || phone) && <span className="studio-bdp-sep" aria-hidden="true" style={{ color: 'var(--text-ghost)' }}>·</span>}
              {clientAge > 0 && (
                <span className="studio-bdp-age" style={{ ...p.contactLink, cursor: 'default' }} title={fmtDob(String(clientDob).slice(0, 10))}>
                  <span className="studio-bdp-dob">{fmtDob(String(clientDob).slice(0, 10))} (</span>{clientAge} yrs<span className="studio-bdp-dob">)</span>
                </span>
              )}
            </div>
          )}
          <div style={p.headerPills}>
            {status && <Pill colors={sc}>{statusLabel(displayStatus)}</Pill>}
            {/* Only an unusual source is worth a label here; studio bookings are the norm. */}
            {source && normalizeBookingSource(source) !== 'studio' && (
              // Studio, walk-in or personal: decides how the money is counted.
              <span className="studio-bdp-source" style={{ ...p.typeTag, color: 'var(--text-muted)' }} title="Booking source">
                {{ studio: 'Studio booking', walkin: 'Walk-in', personal: 'Artist’s own booking', app: 'Booked in the Vanta app', import: 'Imported booking' }[normalizeBookingSource(source)]}
              </span>
            )}
            {clientAge != null && clientAge < 18 && <Pill tone="warning">{t('bdp_minor')}</Pill>}
          </div>
        </div>
        <CloseButton onClick={onClose} aria-label="Close booking details" />
      </div>

      <div className={`studio-bdp-body ${panelLayout.body}`} style={p.body}>
        {walkIn && status !== 'completed' && <FirstTip id="first-walkin" />}
        {/* ── When / who summary ── */}
        <div className="studio-bdp-hero" style={p.hero}>
          {heroCaption !== 'Appointment' && <span style={p.heroCaption}>{heroCaption}</span>}
          {offeredTimes ? (
            <ol aria-label="Offered times" style={{ margin: '0.25rem 0', padding: 0, listStyle: 'none', display: 'grid', gap: '0.35rem' }}>
              {offeredTimes.map((time, i) => (
                <li key={time} style={{ display: 'flex', gap: '0.6rem', alignItems: 'baseline', fontSize: '1.05rem', fontWeight: 600, color: 'var(--text)' }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', minWidth: '1.1rem' }}>{i + 1}</span>{fmtDate(time)}
                </li>
              ))}
            </ol>
          ) : heroTime ? (() => {
            const start = new Date(heroTime);
            const open = walkInLength({ lengthOpen: booking?.length_open ?? entry?.lengthOpen, waiting: booking?.waiting ?? entry?.waiting, chosenTime: heroTime, openUntil: booking ? booking.open_until : entry?.openUntil, status });
            const end = duration && !open ? new Date(start.getTime() + duration * 60000) : null;
            const clock = d => d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' });
            return (
              <div style={p.heroWhen}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', minWidth: 0 }}>
                  <span style={p.heroDate}>
                    {start.toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: start.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })}
                    {!ended && relativeDay(start) && <span style={start < new Date() ? { ...p.heroRelative, ...p.heroRelativePast } : p.heroRelative}>{relativeDay(start)}</span>}
                  </span>
                  <span className="studio-bdp-hero-time" style={p.heroTime}>{open ? `${open.since ?? 'Since'} ${clock(start)}` : clock(start)}{end ? ` – ${clock(end)}` : ''}</span>
                  {open && <span style={p.hint}>{open.label}<span className="studio-bdp-explain">{open.kind === 'finalise' ? '' : open.kind === 'waiting' ? '. It starts by itself when the artist is free.' : open.kind === 'running' ? '. Its length is recorded when it’s finished.' : '.'}</span></span>}
                </div>
                {/* Edits what this card shows: the time, length, artist and station. */}
                {canEdit && (
                  <Button size="sm" variant="secondary" onClick={() => setEditOpen(true)} disabled={actionLoading}
                    aria-label="Edit time, length, artist and station" style={{ marginLeft: 'auto', flexShrink: 0, alignSelf: 'flex-start' }}>
                    Edit
                  </Button>
                )}
              </div>
            );
          })() : (
            <span style={p.heroTime}>—</span>
          )}
          {offeredTimes && (currentOffer?.email_error ? (
            <span role="alert" style={p.heroNote}>
              The email to {currentOffer.email_to || 'the client'} didn’t send: {currentOffer.email_error}. {artistSendsTimes ? 'Ask the artist to send the times again.' : 'Use Edit times to send it again.'}
            </span>
          ) : currentOffer?.email_sent_at ? (() => {
            const delivery = OFFER_EMAIL_STATUS[currentOffer.email_status];
            const sentAt = new Date(currentOffer.email_sent_at).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
            return delivery?.problem ? (
              <span role="alert" style={p.heroNote}>Emailed to {currentOffer.email_to} · {sentAt} — {delivery.label}</span>
            ) : (
              <span style={p.hint}>Emailed to {currentOffer.email_to} · {sentAt}{delivery ? ` · ${delivery.label}` : ''}</span>
            );
          })() : null)}
          {waitingOnAvailability ? (
            <span role="status" style={p.hint}>
              {bookingManagement === 'studio' ? 'Price sent' : 'Asked for availability'} {new Date(availabilityRequest.requested_at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}. Waiting for {clientFirst} to send their availability{waitingOnArtist ? `, then ${artistName || 'the artist'} sends times` : ''}.{' '}
              <button type="button" className="studio-link-button" disabled={resending} onClick={async () => {
                setResending(true);
                try { await requestAvailability(bookingId); showFeedback(`Sent ${clientFirst} the link again`, 'success'); }
                catch (e) { showError(e); } finally { setResending(false); }
              }}>{resending ? 'Sending…' : 'Resend'}</button>
            </span>
          ) : waitingOnArtist && (
            <span role="status" style={p.hint}>Waiting for {artistName || 'the artist'} to send times, a price and the session length.</span>
          )}
          {offeredTimes ? (heroMeta && <span style={p.heroMeta}>{heroMeta}</span>) : (
            <div style={p.heroPeople}>
              {hasArtist(artistId) ? (
                <span style={p.heroArtist}>
                  {artistPhoto && !artistPhotoFailed
                    ? <img src={artistPhoto} alt="" style={{ ...p.heroArtistAvatar, objectFit: 'cover', padding: 0 }} onError={() => setArtistPhotoFailed(true)} />
                    : <span aria-hidden="true" style={p.heroArtistAvatar}>{(artistName || '?').trim().charAt(0).toUpperCase()}</span>}
                  {artistName}
                </span>
              ) : (
                <span style={{ ...p.heroArtist, color: 'var(--text-muted)', fontWeight: 500 }}>{t('bdp_artist_unspecified')}</span>
              )}
              {stationName && <span style={p.heroStation}>{stationName}</span>}
              {/* The booking type sits with who and where (phones: the Session row). */}
              {!isPhone && typeChip}
            </div>
          )}
          {cancelReason && <span style={p.heroNote}>{t('bdp_cancelled_reason')}: {cancelReason}</span>}
          {rescheduleRequest && (
            <div role="status" style={p.changeBox}>
              <span style={p.changeTitle}>{clientFirst} asked for a new time</span>
              {rescheduleRequest.preferred_time && (
                <span style={p.changeText}>
                  Asked for <strong>{new Date(rescheduleRequest.preferred_time).toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</strong>
                </span>
              )}
              {rescheduleRequest.message && <span style={p.changeText}>“{rescheduleRequest.message}”</span>}
              {rescheduleRequest.offered_times?.length > 0 && (
                <span style={p.changeText}>
                  You offered {rescheduleRequest.offered_times.map(at => new Date(at).toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })).join(', ')}. Waiting for {clientFirst} to choose.
                </span>
              )}
              <span style={p.changeText}>
                Asked {new Date(rescheduleRequest.created_at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}. Moving it uses up {clientFirst}’s one free reschedule; the deposit moves with it.
              </span>
              {moveOfferOpen && (
                <div style={{ display: 'grid', gap: 8, width: '100%' }}>
                  <span style={p.changeText}>Up to three times. {clientFirst} gets them by email and picks one.</span>
                  {offerSlots.map((slot, i) => (
                    <div key={i} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 3fr) minmax(0, 2fr)', gap: 8 }}>
                      <input type="date" aria-label={`Time ${i + 1} date`} value={slot.date}
                        onChange={e => setOfferSlots(s => s.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)))}
                        style={{ minWidth: 0, padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--page)', color: 'var(--text)', font: 'inherit' }} />
                      <input type="time" step={900} aria-label={`Time ${i + 1}`} value={slot.time}
                        onChange={e => setOfferSlots(s => s.map((x, j) => (j === i ? { ...x, time: e.target.value } : x)))}
                        style={{ minWidth: 0, padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--page)', color: 'var(--text)', font: 'inherit' }} />
                    </div>
                  ))}
                </div>
              )}
              <div style={p.changeActions}>
                {rescheduleRequest.preferred_time && !moveOfferOpen && (
                  <Button size="sm" variant="primary" disabled={changeSaving} onClick={async () => {
                    setChangeSaving(true);
                    try {
                      await approveRescheduleRequest(bookingId);
                      showFeedback(`Moved. ${clientFirst} has been emailed the new time`, 'success');
                      window.dispatchEvent(new Event('vanta:attention-changed'));
                      forgetBookings();
                      await onBooked?.(bookingId);
                    } catch (e) { showError(e); } finally { setChangeSaving(false); }
                  }}>Approve {new Date(rescheduleRequest.preferred_time).toLocaleString('en-AU', { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</Button>
                )}
                {moveOfferOpen ? (
                  <>
                    <Button size="sm" variant="primary" disabled={changeSaving || !offerSlots.some(x => x.date && x.time)} onClick={async () => {
                      const times = offerSlots.filter(x => x.date && x.time).map(x => new Date(`${x.date}T${x.time}:00`).toISOString());
                      setChangeSaving(true);
                      try {
                        await offerRescheduleTimes(bookingId, times);
                        showFeedback(`Sent ${times.length === 1 ? 'the time' : `${times.length} times`} to ${clientFirst}`, 'success');
                        setMoveOfferOpen(false);
                        setOfferSlots([{ date: '', time: '' }, { date: '', time: '' }, { date: '', time: '' }]);
                        forgetBookings();
                        await onBooked?.(bookingId);
                      } catch (e) { showError(e); } finally { setChangeSaving(false); }
                    }}>Send times</Button>
                    <Button size="sm" variant="secondary" disabled={changeSaving} onClick={() => setMoveOfferOpen(false)}>Back</Button>
                  </>
                ) : (
                  <Button size="sm" variant={rescheduleRequest.preferred_time ? 'secondary' : 'primary'} disabled={changeSaving} onClick={() => setMoveOfferOpen(true)}>Offer times</Button>
                )}
                {!moveOfferOpen && <Button size="sm" variant="secondary" onClick={() => setEditOpen(true)} disabled={changeSaving}>Move booking</Button>}
                {!moveOfferOpen && <Button size="sm" variant="secondary" disabled={changeSaving} onClick={async () => {
                  setChangeSaving(true);
                  try {
                    await dismissRescheduleRequest(bookingId);
                    showFeedback(`Request closed. Let ${clientFirst} know the time can’t change`, 'success');
                    window.dispatchEvent(new Event('vanta:attention-changed'));
                    forgetBookings();
                    await onBooked?.(bookingId);
                  } catch (e) { showError(e); } finally { setChangeSaving(false); }
                }}>Can’t move it</Button>}
              </div>
            </div>
          )}
          {refundOwed && (
            <div role="alert" style={p.changeBox}>
              <span style={p.changeTitle}>Send {clientFirst} their {refundOwedAmount} deposit</span>
              <span style={p.changeText}>
                They paid it to you directly, so Vanta can’t refund it. Send it back the way they paid, then mark it sent.
              </span>
              <div style={p.changeActions}>
                <Button size="sm" variant="primary" disabled={changeSaving} onClick={async () => {
                  setChangeSaving(true);
                  try {
                    await markRefundSent(bookingId);
                    showFeedback('Refund marked as sent', 'success');
                    window.dispatchEvent(new Event('vanta:attention-changed'));
                    forgetBookings();
                    await onBooked?.(bookingId);
                  } catch (e) { showError(e); } finally { setChangeSaving(false); }
                }}>Mark refund sent</Button>
              </div>
            </div>
          )}
          {refundedAt && !refundOwed && (
            <span style={p.hint}>
              Refunded {refundOwedAmount} on {new Date(refundedAt).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })}.
            </span>
          )}
        </div>

        {isPhone && requestStage && tattooSection}
        {/* ── Payment and consent ── */}
        {(() => {
          const money = n => `$${Number(n).toLocaleString('en-AU', { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
          // What's been paid and what's left, with one status for the deposit:
          //   no deposit · due · overdue (appointment passed) · link sent · link expired ·
          //   client says paid · paid, not confirmed · paid.
          const hasDeposit = depositRequired || depositPaid;
          const paid = Boolean(depositPaidAt || depositConfirmedAt);
          const firstNm = clientName !== '—' ? clientName.split(' ')[0] : 'The client';
          const apptPassed = chosenTime && new Date(chosenTime).getTime() < Date.now();
          const depositState = !hasDeposit ? null
            : depositConfirmedAt ? 'paid'
            : depositPaid ? 'unconfirmed'
            : ended || isCompleted ? 'neverPaid'
            : clientSaysPaid ? 'claimed'
            : status === 'deposit_expired' ? 'expired'
            : status === 'awaiting_payment' ? 'link'
            : apptPassed ? 'overdue' : 'due';
          const pill = {
            paid:        { tone: 'success', text: 'Deposit paid' },
            unconfirmed: { tone: 'warning', text: 'Check payment' },
            claimed:     { tone: 'warning', text: 'Check payment' },
            expired:     { tone: 'danger',  text: 'Link expired' },
            link:        { tone: 'info',    text: 'Link sent' },
            overdue:     { tone: 'danger',  text: 'Deposit overdue' },
            due:         { tone: 'warning', text: 'Deposit due' },
            neverPaid:   { text: 'Deposit not paid' },
          }[depositState];
          const price = showCompleted && finalPrice != null ? finalPrice : quote;
          const priceLabel = showCompleted && finalPrice != null ? t('bdp_final_price') : t('bdp_quoted');
          // After the session: the final price, with what it was quoted at beside it, small.
          const wasPrice = showCompleted && finalPrice != null && quote != null && Number(quote) !== Number(finalPrice) ? quote : null;
          const was = wasPrice != null ? <span className="studio-bdp-was"> was {money(wasPrice)}</span> : null;
          // "Sold aftercare?" from Mark as Complete (not part of the price): the dollars, None
          // for not sold, nothing shown when it wasn't recorded.
          const aftercareSold = !isCompleted ? null
            : booking?.aftercare_sold === true && Number(booking?.aftercare_sold_amount) > 0 ? money(Number(booking.aftercare_sold_amount))
            : booking?.aftercare_sold === false ? t('bdp_aftercare_none') : null;
          const canEditQuote = ['confirmed', 'requires_confirmation', 'awaiting_payment'].includes(rawStatus) && !isCompleted && !showCompleted;
          // Left to pay at the appointment, once a deposit is in.
          const balance = !isCompleted && !ended && paid && quote != null && depositAmount != null && quote > depositAmount ? quote - depositAmount : null;
          // The client's booking fee, unless the studio paid it (then the client paid the deposit alone).
          const feeAbsorbed = !!booking?.deposit_fee_absorbed;
          const fee = paid && paidByStripe && depositAmount != null && !feeAbsorbed ? (Math.round(depositAmount * 0.03 * 100) + 50) / 100 : 0;
          const paidOn = paid ? new Date(depositPaidAt || depositConfirmedAt).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) : null;
          const paidHow = depositPaidVia ? `by ${depositPaidVia}` : paidByStripe ? 'through Vanta' : null;
          const note = {
            paid: [`Paid ${[paidHow, paidOn && `on ${paidOn}`].filter(Boolean).join(' ')}.`, fee ? `${firstNm} paid ${money(depositAmount + fee)}, including the ${money(fee)} platform fee.` : (paid && paidByStripe && feeAbsorbed ? `${firstNm} paid the deposit only; the studio covered the platform fee.` : null), isNoShow ? `${firstNm} didn’t show.` : null, ended ? (refundedAt ? `The booking was cancelled and ${refundOwedAmount} was refunded.` : refundOwed ? 'The booking was cancelled; the deposit needs to be sent back.' : 'The booking was cancelled and the deposit was kept under the cancellation policy.') : null].filter(Boolean).join(' '),
            unconfirmed: `Paid ${[paidHow, paidOn && `on ${paidOn}`].filter(Boolean).join(' ')}. Check it’s arrived.`,
            link: `${firstNm} has been sent a link to pay${selectionTokenExpiresAt ? `. It expires ${new Date(selectionTokenExpiresAt).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : ''}.`,
            expired: `${firstNm} didn’t pay before the payment link expired.`,
            overdue: 'The booking time has passed and the deposit wasn’t recorded.',
            claimed: clientSaysPaid ? `${firstNm} says they paid by ${clientSaysPaid.method === 'payid' ? 'PayID' : 'bank transfer'} on ${new Date(clientSaysPaid.recorded_at).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}.` : null,
            neverPaid: isNoShow ? `${firstNm} didn’t show and hadn’t paid the deposit.` : ended ? 'The booking ended before the deposit was paid.' : 'The deposit wasn’t recorded before the session was completed.',
          }[depositState];
          const canRecord = depositRequired && !paid && ['confirmed', 'awaiting_payment', 'requires_confirmation', 'deposit_expired'].includes(status);
          // Consent once the booking is confirmed (a request doesn't need it yet; walk-ins
          // sign on arrival). After the session there's nothing to send any more.
          const consentDue = walkIn || ['confirmed', 'completed'].includes(status);
          // The day of the session (walk-ins arrive on it): the client is at the desk, so they
          // sign on this device first. Until it's finished, it isn't "after the session".
          const onTheDay = !isCompleted && Boolean(chosenTime) && new Date(chosenTime).toDateString() === new Date().toDateString();
          const sessionOver = isCompleted || (Boolean(apptPassed) && !onTheDay);
          const consentRequest = booking?.consent_request ?? null;
          const showConsent = (Boolean(email) && consentDue) || consentSubmissions.length > 0;
          const sentOn = consentRequest?.sent_at ? new Date(consentRequest.sent_at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }) : null;
          // The consent state in words and the one thing to do about it, before the session.
          const consentWord = sessionOver ? 'None signed'
            : consentDelivery === 'in_studio' && !onTheDay ? 'Signs in the studio'
            : consentRequest && !consentRequest.used_at ? `Sent ${sentOn}` : 'Not signed';
          const sendLinkAct = { label: linkSentId === '__inline__' ? 'Link sent ✓' : consentRequest ? 'Resend' : 'Send link', run: () => handleSendConsentLink('__inline__'), busy: linkGeneratingId === '__inline__', done: linkSentId === '__inline__' };
          const consentAct = sessionOver || !email ? null
            : onTheDay ? { label: 'Sign here', run: openConsentHere, busy: linkGeneratingId === '__here__' }
            : consentDelivery === 'in_studio' ? { label: 'Open the form here', run: openConsentHere, busy: linkGeneratingId === '__here__' }
            : sendLinkAct;
          // On the day, sending the link is still there, second.
          const consentAlt = onTheDay && consentAct ? sendLinkAct : null;
          // After the session with nothing signed, there's nothing to do: one quiet line.
          const quietConsent = showConsent && sessionOver && !consentLoading && !submissionsLoading && consentSubmissions.length === 0;
          const consentTone = consentStatus === 'current' ? 'success' : consentStatus === 'outdated' ? 'warning' : 'danger';
          if (isPhone) {
            // Phones: one list, a row per thing that matters for the session. Each row is
            // a label and its answer; a row with something to do carries that one action.
            const sorted = [...consentSubmissions].sort((x, y) => new Date(y.submitted_at || 0) - new Date(x.submitted_at || 0));
            const consentLoadingNow = consentLoading || submissionsLoading;
            const needsForm = email && !consentLoadingNow && (consentStatus === 'none' || consentStatus === 'outdated');
            // What the session is, always on the first screen: Tattoo or Piercing, then size,
            // placement and colour when the booking has them. session_type's old size buckets
            // (small, medium, large, touch_up) are a stored default, not the studio's choice:
            // the booking type beside the status says what kind of session it is.
            const piercing = String(sessionType ?? booking?.session_type ?? '').toLowerCase() === 'piercing';
            const kind = piercing ? 'Piercing' : 'Tattoo';
            const tattooDetails = [size, placement, color && color.replace(/^Color\b/, 'Colour')].filter(Boolean).join(' · ');
            const session = [kind, tattooDetails].filter(Boolean).join(' · ');
            const Row = ({ label, children, sub, className }) => (
              <div className={`studio-bdp-row${className ? ` ${className}` : ''}`}>
                <span className="studio-bdp-row-label">{label}</span>
                <span className="studio-bdp-row-value">{children}</span>
                {sub && <span className="studio-bdp-row-sub">{sub}</span>}
              </div>
            );
            const depositWord = { paid: 'Paid', unconfirmed: 'Check it arrived', claimed: 'Client says paid', expired: 'Link expired', link: 'Link sent', overdue: 'Overdue', due: 'Due', neverPaid: 'Not paid' }[depositState];
            return (
              <div className="studio-bdp-summary">
                {!submissionsLoading && <ConsentFlagNotice submissions={sorted} />}
                {canEditQuote ? (
                  <div className="studio-bdp-row studio-bdp-row--quote">
                    <EditableQuote key={bookingId} label="Price" value={quote} money={money} disabled={actionLoading}
                      onSave={async value => {
                        await setBookingQuote(bookingId, value);
                        setQuoteOverride({ booking: bookingId, value });
                        showFeedback('Price updated', 'success');
                        forgetBookings();
                      }} />
                    {balance != null && <span className="studio-bdp-row-sub">{money(balance)} left to pay</span>}
                  </div>
                ) : (
                  <Row label={showCompleted && finalPrice != null ? 'Final price' : 'Price'} sub={balance != null ? `${money(balance)} left to pay` : null}>
                    {price != null ? <><strong>{money(price)}</strong>{was}</> : <span className="studio-bdp-muted">Not set</span>}
                  </Row>
                )}
                {aftercareSold != null && <Row label={t('bdp_aftercare_sold')}><strong>{aftercareSold}</strong></Row>}
                {hasDeposit && (
                  <Row label="Deposit" className={`studio-bdp-tone--${pill?.tone ?? 'plain'}`}
                    sub={depositState === 'claimed' && clientSaysPaid ? (
                      <span role="status">{firstNm} says they’ve paid · {clientSaysPaid.method === 'payid' ? 'PayID' : 'Bank transfer'} · {new Date(clientSaysPaid.recorded_at).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>
                    ) : depositState === 'paid' && note ? note.split('. ')[0].replace(/\.?$/, '.')
                      : depositState === 'due' || depositState === 'overdue' || depositState === 'link' ? null : note}>
                    {/* One line: the amount, its state, and Mark received when it's owed. Cancel
                        deposit is in the ••• actions at the bottom. */}
                    <span className="studio-bdp-deposit">
                      <span>{depositAmount != null ? money(depositAmount) : '—'} <span className="studio-bdp-row-state">{depositWord}</span></span>
                      {canRecord && (
                        <MarkDepositReceivedButton bookingId={bookingId} clientName={clientName !== '—' ? clientName : undefined} disabled={actionLoading}
                          label="Mark received" variant="secondary"
                          onReceived={result => setReceivedDeposit({ id: bookingId, at: new Date().toISOString(), status: result?.status, method: result?.method })} />
                      )}
                    </span>
                  </Row>
                )}
                {showConsent && (consentLoadingNow ? (
                  <Row label="Consent"><span className="studio-bdp-muted">{t('loading')}</span></Row>
                ) : sorted.length > 0 && !needsForm ? (
                  <div className="studio-bdp-row studio-bdp-row--consent">
                    <span className="studio-bdp-row-label">Consent</span>
                    <ConsentSubmissionCard sub={sorted[0]} templates={consentTemplates} compact clientName={clientName} />
                  </div>
                ) : quietConsent ? (
                  <Row label="Consent"><span className="studio-bdp-muted">None signed</span></Row>
                ) : (
                  // One line, like the deposit: the state, then the one thing to do about it
                  // (on the day: Sign here, with sending the link under it).
                  <Row label="Consent" className={!consentRequest ? 'studio-bdp-tone--danger' : 'studio-bdp-tone--warning'}
                    sub={consentAlt ? (
                      <button type="button" className="studio-bdp-textlink" onClick={consentAlt.run} disabled={consentAlt.busy || consentAlt.done}>
                        {consentAlt.done ? 'Link sent ✓' : consentAlt.label === 'Resend' ? 'Or send the link again' : 'Or send them the link'}
                      </button>
                    ) : null}>
                    <span className="studio-bdp-deposit">
                      <span className="studio-bdp-row-state">{consentWord}</span>
                      {consentAct && (
                        <Button variant="secondary" size="sm" onClick={consentAct.run} aria-label={`${consentAct.label} (consent form)`}
                          loading={consentAct.busy} loadingLabel={consentAct === sendLinkAct ? 'Sending…' : 'Opening…'} disabled={consentAct.done}>
                          {consentAct.label}
                        </Button>
                      )}
                    </span>
                  </Row>
                ))}
                {allergies && <Row label={t('bdp_allergies')} className="studio-bdp-row--warning">{allergies}</Row>}
                {/* The booking type (pick or change it here) with what the session is under it. */}
                {typeChip ? (
                  // One line like the other rows: "Tattoo · ● Touch-up ⌄" (tap the type to change
                  // it); size, placement and colour under it when the booking has them.
                  <div className="studio-bdp-row studio-bdp-row--type">
                    <span className="studio-bdp-row-label">Type</span>
                    <span className="studio-bdp-row-value studio-bdp-session">
                      <span className="studio-bdp-session-kind">{kind}</span>
                      <span aria-hidden="true" className="studio-bdp-session-sep">·</span>
                      {typeChip}
                    </span>
                    {tattooDetails && <span className="studio-bdp-row-sub">{tattooDetails}</span>}
                  </div>
                ) : <Row label="Type">{session}</Row>}
              </div>
            );
          }
          return (
            <div className={panelLayout.glance} style={{ ...p.glance, '--tiles': showConsent && !quietConsent ? 2 : 1 }}>
              <section className="studio-detail-section" style={p.summaryCard} aria-labelledby="bdp-payment-title">
                <div className="studio-summary-row" style={p.summaryRow}>
                  <h3 id="bdp-payment-title" style={p.sectionTitle}>Payment</h3>
                  {pill && <Pill tone={pill.tone}>{pill.text}</Pill>}
                </div>
                <div className="studio-pay-rows" style={p.payRows}>
                  {canEditQuote ? (
                    <EditableQuote key={bookingId} label={priceLabel} value={quote} money={money} disabled={actionLoading}
                      onSave={async value => {
                        await setBookingQuote(bookingId, value);
                        setQuoteOverride({ booking: bookingId, value });
                        showFeedback('Price updated', 'success');
                        forgetBookings();
                      }} />
                  ) : (
                    <div className="studio-summary-row" style={p.summaryRow}>
                      <span style={p.factLabel}>{priceLabel}</span>
                      <span style={price != null ? { ...p.factValue, ...p.factStrong } : p.summaryMuted}>{price != null ? <>{money(price)}{was}</> : 'Not set'}</span>
                    </div>
                  )}
                  {aftercareSold != null && (
                    <div className="studio-summary-row" style={p.summaryRow}>
                      <span style={p.factLabel}>{t('bdp_aftercare_sold')}</span>
                      <span style={{ ...p.factValue, fontWeight: 600 }}>{aftercareSold}</span>
                    </div>
                  )}
                  <div className={`studio-summary-row${hasDeposit ? '' : ' studio-pay-none'}`} style={p.summaryRow}>
                    <span style={p.factLabel}>{t('bdp_deposit')}</span>
                    {hasDeposit
                      ? <span style={{ ...p.factValue, fontWeight: 600, ...(paid ? {} : { color: 'var(--text-dim)' }) }}>{depositAmount != null ? money(depositAmount) : '—'}</span>
                      : <span style={p.summaryMuted}>None</span>}
                  </div>
                  {balance != null && (
                    <div style={{ ...p.summaryRow, ...p.payBalance }}>
                      <span style={p.factLabel}>Left to pay on the day</span>
                      <span style={{ ...p.factValue, fontWeight: 700 }}>{money(balance)}</span>
                    </div>
                  )}
                </div>
                {depositState === 'claimed' ? (
                  <p role="status" style={p.payClaim}>
                    <strong style={p.payClaimTitle}>{firstNm} says they’ve paid</strong>
                    <span style={p.payClaimMeta}>
                      {clientSaysPaid.method === 'payid' ? 'PayID' : 'Bank transfer'} · {new Date(clientSaysPaid.recorded_at).toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                    </span>
                  </p>
                ) : note && <p style={{ ...p.hint, margin: 0, lineHeight: 1.45 }}>{note}</p>}
                {canRecord && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    {/* Secondary: the black button is the booking's next step, at the bottom.
                        Cancel deposit is under More. */}
                    <MarkDepositReceivedButton bookingId={bookingId} clientName={clientName !== '—' ? clientName : undefined} disabled={actionLoading}
                      label={clientSaysPaid ? 'Mark received' : 'Mark deposit received'} variant="secondary"
                      onReceived={result => setReceivedDeposit({ id: bookingId, at: new Date().toISOString(), status: result?.status, method: result?.method })} />
                  </div>
                )}
              </section>

              {quietConsent && <p className="studio-bdp-quiet-line" style={{ ...p.hint, margin: 0 }}>No consent form was signed for this booking.</p>}
              {showConsent && !quietConsent && (
                <section className="studio-detail-section" style={p.summaryCard} aria-labelledby="bdp-consent-title">
                  <div className="studio-summary-row" style={p.summaryRow}>
                    <h3 id="bdp-consent-title" style={p.sectionTitle}>{t('bdp_consent')}</h3>
                    {consentLoading || submissionsLoading ? <Pill>{t('loading')}</Pill> : <Pill tone={consentStatus === 'current' ? 'success' : sessionOver || !consentRequest ? 'danger' : 'warning'}>{consentStatus === 'current' ? consentLabel : consentWord}</Pill>}
                  </div>
                  {(() => {
                    // Status in words when something's missing, then one row per signed
                    // form (newest first; each opens the full form), then what to do next.
                    const sorted = [...consentSubmissions].sort((x, y) => new Date(y.submitted_at || 0) - new Date(x.submitted_at || 0));
                    const shown = showOlderForms ? sorted : sorted.slice(0, 1);
                    const earlier = Math.max(0, (consentMore?.total ?? sorted.length) - 1);
                    const loading = consentLoading || submissionsLoading;
                    const needsForm = email && !loading && consentStatus === 'none';
                    return <>
                      {needsForm && (
                        <p style={p.consentNeed}>
                          <strong style={p.payClaimTitle}>{sessionOver ? 'No consent on file' : onTheDay ? (consentRequest && !consentRequest.used_at ? `Form sent ${sentOn}` : 'Not signed yet') : consentDelivery === 'in_studio' ? 'Signs in the studio' : consentRequest ? `Form sent ${sentOn}` : 'No form signed yet'}</strong>
                          <span style={p.payClaimMeta}>{sessionOver ? `No form was signed for this booking.`
                            : onTheDay ? `It’s today: ${firstName} can sign on this device.`
                            : consentDelivery === 'in_studio' ? `Open the form on this device for ${firstName} to sign when they arrive.`
                            : consentRequest ? `Waiting for ${firstName} to sign it.` : `Send ${firstName} the link to sign before the session.`}</span>
                        </p>
                      )}
                      {!submissionsLoading && <ConsentFlagNotice submissions={sorted} />}
                      {!submissionsLoading && sorted.length > 0 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>{shown.map(sub => <ConsentSubmissionCard key={sub.id} sub={sub} templates={consentTemplates} compact />)}</div>
                      )}
                      {((needsForm && (consentAct || consentAlt)) || earlier > 0) && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                          {needsForm && consentAct && (
                            <Button variant="secondary" size="sm" onClick={consentAct.run} loading={consentAct.busy} loadingLabel={consentAct === sendLinkAct ? 'Sending…' : 'Opening…'} disabled={consentAct.done}>
                              {consentAct.label === 'Send link' ? 'Send consent link' : consentAct.label === 'Resend' ? 'Send it again' : consentAct.label}
                            </Button>
                          )}
                          {needsForm && consentAlt && (
                            <button type="button" onClick={consentAlt.run} disabled={consentAlt.busy || consentAlt.done} style={p.textLink}>
                              {consentAlt.busy ? 'Sending…' : consentAlt.done ? 'Link sent ✓' : consentAlt.label === 'Resend' ? 'Send the link again' : 'Send them the link'}
                            </button>
                          )}
                          {earlier > 0 && (
                            <button type="button" onClick={toggleOlderForms} disabled={consentMore?.loading} style={p.textLink} aria-expanded={showOlderForms}>
                              {consentMore?.loading ? 'Loading…' : showOlderForms ? 'Hide earlier forms' : `Show ${earlier} earlier form${earlier === 1 ? '' : 's'}`}
                            </button>
                          )}
                        </div>
                      )}
                    </>;
                  })()}
                </section>
              )}
            </div>
          );
        })()}

        {/* Two columns when there's room: the booking on the left, its history on the right. */}
        <div className={`studio-bdp-cards ${panelLayout.split}`}>
        <div className={panelLayout.column}>
        {/* ── Outcome (completed / no-show) ── */}
        {isCompleted && (
          <div style={{
            background: showCompleted ? 'var(--color-success-surface)' : 'var(--color-danger-surface)',
            border: `1px solid ${showCompleted ? 'var(--color-success-border)' : 'var(--color-danger-border)'}`,
            borderRadius: 12, padding: '1rem 1.1rem',
            display: 'flex', flexDirection: 'column', gap: '0.6rem',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ fontSize: '1rem', fontWeight: 700, color: showCompleted ? 'var(--color-success)' : 'var(--color-danger)' }}>
                {showCompleted ? t('bdp_completed') : t('bdp_no_show_label')}
              </span>
              {outcomeAt && (
                <span style={{ ...p.hint, marginLeft: 'auto' }}>
                  {new Date(outcomeAt).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}
                </span>
              )}
            </div>
            {showCompleted && (() => {
              // One line for what was paid ("Paid $600 · Card"). The artist/studio check is
              // only for studios that chose "Studio and artist".
              const splitsOf = who => (paymentSplits ?? []).filter(s => s.recorded_by === who);
              const artistSplits = splitsOf('artist'), studioSplits = splitsOf('studio');
              const sum = list => list.reduce((n, s) => n + (Number(s.amount) || 0), 0);
              const methods = list => [...new Set(list.map(s => paymentLabel(s.method)))].join(', ');
              const free = finalPrice != null && Number(finalPrice) === 0;
              const shown = studioSplits.length ? studioSplits : artistSplits;
              const paidLine = shown.length ? `Paid ${paidMoney(sum(shown))} · ${methods(shown)}`
                : free ? 'Free · nothing to pay'
                : paymentMethod && finalPrice != null ? `Paid ${paidMoney(Number(finalPrice))} · ${paymentMethod.split(',').map(paymentLabel).join(', ')}`
                : null;
              const both = recordingRule === 'both';
              // The studio records it unless only the artist does (or they did, where one is enough).
              const studioRecords = !(artistSplits.length && !studioSplits.length && (recordingRule === 'artist_only' || recordingRule === 'either'));
              const studioStill = recordingRule === 'studio_only' && !studioSplits.length && artistSplits.length > 0;
              const check = (label, list) => (
                <div key={label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                  <span style={p.factLabel}>{label}</span>
                  {list.length
                    ? <span style={{ fontSize: '0.875rem', color: 'var(--color-success)', fontWeight: 700, textAlign: 'right' }}>✓ {paidMoney(sum(list))} · {methods(list)}</span>
                    : <span style={{ fontSize: '0.875rem', color: free ? 'var(--text-muted)' : 'var(--color-danger)', fontWeight: 600 }}>{free ? 'Free' : 'Not recorded yet'}</span>}
                </div>
              );
              return (
                <div style={p.outcomeSub}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.95rem', fontWeight: 700, color: paidLine ? 'var(--text)' : 'var(--color-warning)' }}>
                      {paidLine ?? 'Payment to record'}
                    </span>
                    {paymentSplits !== null && studioRecords && (
                      <Button size="sm" variant={paidLine && !studioStill ? 'secondary' : 'primary'} onClick={() => setRecordOpen(true)}>
                        {studioSplits.length || (paidLine && !studioStill) ? 'Edit payment' : 'Record payment'}
                      </Button>
                    )}
                  </div>
                  {studioStill && <span style={p.hint}>Recorded by the artist. Record it here too: your studio records every payment.</span>}
                  {both && paymentSplits !== null && !free && <>
                    <span style={p.subLabel}>Both record it</span>
                    {check(t('bdp_artist'), artistSplits)}
                    {check('Studio', studioSplits)}
                  </>}
                </div>
              );
            })()}
            {showCompleted && aftercareInstructions && (
              <div style={p.outcomeSub}>
                <span style={p.subLabel}>{t('bdp_aftercare')}</span>
                <p style={{ fontSize: '0.9rem', color: 'var(--text-dim)', lineHeight: 1.6, whiteSpace: 'pre-wrap', margin: 0 }}>{aftercareInstructions}</p>
              </div>
            )}
          </div>
        )}

        {/* On phones these wait under More details (the summary lists allergies and the tattoo). */}
        <div className={isPhone ? 'studio-bdp-extra' : undefined} style={isPhone ? undefined : { display: 'contents' }}>
        {/* ── Client health and preferences ── */}
        {(allergies || designPreferences.length > 0 || painTolerance) && (
        <Section title="Client">
          {allergies && (
            <div style={p.allergy}>
              <span style={p.allergyLabel}>{t('bdp_allergies')}</span>
              <p style={{ ...p.bodyText, marginTop: '0.2rem' }}>{allergies}</p>
            </div>
          )}
          {designPreferences.length > 0 && (
            <div>
              <span style={p.factLabel}>{t('clients_design_prefs')}</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.4rem' }}>
                {designPreferences.map(st => <Pill key={st} tone="info">{st}</Pill>)}
              </div>
            </div>
          )}
          {painTolerance && <Fact label={t('clients_pain')}>{cap(painTolerance)}</Fact>}
        </Section>
        )}

        </div>

        {/* ── Finished work ── (on phones too: the photos stay on the first screen) */}
        {finishedPhotos.length > 0 && (
          <Section title="Finished work">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              {finishedPhotos.map((photo, i) => (
                <button key={photo.id} type="button" onClick={() => setViewingPhoto(i)} style={{ ...p.thumb, padding: 0, background: 'none', cursor: 'zoom-in' }} aria-label={`Open finished work photo ${i + 1}`}>
                  <img src={photo.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                </button>
              ))}
            </div>
            {viewingPhoto !== null && (
              <PhotoViewerModal title="Finished work" photos={finishedPhotos} index={viewingPhoto} onClose={() => setViewingPhoto(null)} />
            )}
          </Section>
        )}

        {/* ── Tattoo ── On phones it's on the first screen: for a request, above the price
            (it's what the studio replies to); once booked, under the summary. */}
        {!(isPhone && requestStage) && tattooSection}

        {/* ── Station picker ── */}
        {stationStep && (
          <div style={p.stationPicker}>
            <p style={p.stationLabel}>{t('bdp_assign_station')}</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              {availableStations.map(st => (
                <button key={st.id} onClick={() => { setStationStep(false); onAccept(st.id); }}
                  disabled={actionLoading} style={p.stationBtn}>
                  {st.name}
                </button>
              ))}
            </div>
            <button onClick={() => setStationStep(false)} style={p.textLink}>
              {t('cancel')}
            </button>
          </div>
        )}
        {stationError && <p style={{ fontSize: '0.9rem', color: 'var(--color-danger)', margin: 0 }}>{stationError}</p>}

        {/* ── Marketing ── (on a phone, under More details). Read only: what the client
            chose; it changes only on the client's page or by the client themselves. */}
        {hasMarketing && (
          <div className="studio-bdp-extra">
          <Section title="Marketing">
            <MarketingConsent
              readOnly
              email={email}
              clientKey={clientProfile.id}
              marketing={{ optIn: clientProfile.email_marketing_opt_in === true, smsOptIn: clientProfile.sms_marketing_opt_in === true, unsubscribed: clientProfile.email_unsubscribed === true }}
            />
          </Section>
          </div>
        )}

        {/* ── Notes: the booking's own notes, the studio's notes, and a box to add one ── */}
        {(bookingId || notes) && (
          // On a phone, an empty Notes section waits under More details.
          <div className={`studio-bdp-notes${notes || studioNotes?.length ? '' : ' studio-bdp-extra'}`}>
          <Section title={t('bdp_notes')}>
            {notes && (
              <div style={p.subCard}>
                <p style={p.bodyText}>{notes}</p>
                <span style={p.hint}>On the booking{createdAt ? ` · ${new Date(createdAt).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}</span>
              </div>
            )}
            {studioNotes !== null && studioNotes.map(n => (
              <div key={n.id} style={p.subCard}>
                <p style={p.bodyText}>{n.content}</p>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={p.hint}>
                    Studio note · {new Date(n.created_at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </span>
                  <button onClick={() => handleDeleteNote(n.id)} style={{ ...p.textLink, color: 'var(--color-danger)' }}>
                    {t('delete')}
                  </button>
                </div>
              </div>
            ))}
            {bookingId && <>
              <textarea
                aria-label={t('clients_add_note')}
                value={noteInput}
                onChange={e => setNoteInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleAddNote(); }}
                placeholder={t('bdp_note_placeholder')}
                rows={3}
                style={p.noteInput}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <Button size="sm" variant="secondary" onClick={handleAddNote} disabled={noteAdding || !noteInput.trim()}>
                  {noteAdding ? t('saving') : t('clients_add_note_btn')}
                </Button>
              </div>
            </>}
          </Section>
          </div>
        )}
        </div>
        <div className={panelLayout.column}>
        {/* ── Timeline ── */}
        {hasTimeline && (
          <div className="studio-bdp-extra studio-bdp-timeline">
          <Section title="Timeline">
            {/* The latest thing that happened is marked; what's still to come is hollow. On
                opening, the steps draw in from the top (studio-tl-* in globals.css). */}
            {(() => {
              const isFuture = item => item.at != null && new Date(item.at).getTime() > now;
              const latest = timeline.reduce((last, item, i) => (isFuture(item) ? last : i), -1);
              return (
                <ol style={p.timeline}>
                  {timeline.map((item, i) => {
                    const future = isFuture(item);
                    const when = item.at ? new Date(item.at) : null;
                    const soon = future && when ? relativeDay(when) : null;
                    return (
                      <li key={`${item.label}-${i}`} className="studio-tl-item" style={{ ...p.timelineItem, paddingBottom: i < timeline.length - 1 ? '0.95rem' : 0, '--tl-delay': `${180 + Math.min(i, 6) * 70}ms` }}>
                        <span aria-hidden="true" className="studio-tl-dot" style={{ ...p.timelineDot, ...(future ? p.timelineDotFuture : i === latest ? p.timelineDotLatest : {}) }} />
                        {i < timeline.length - 1 && <span aria-hidden="true" className="studio-tl-line" style={{ ...p.timelineLine, ...(isFuture(timeline[i + 1]) ? p.timelineLineFuture : {}) }} />}
                        <span style={{ ...p.timelineLabel, color: future ? 'var(--text-dim)' : 'var(--text)', fontWeight: i === latest ? 700 : 600 }}>
                          {item.label}
                          {soon && <span style={p.heroRelative}>{soon}</span>}
                        </span>
                        {when && <span style={p.timelineDate}>{shortWhen(when)}</span>}
                      </li>
                    );
                  })}
                </ol>
              );
            })()}
            {status === 'awaiting_payment' && selectionTokenExpiresAt && <Fact label={t('bdp_link_expires')}>{fmtDate(selectionTokenExpiresAt)}</Fact>}
            {holdExpiresAt && canConfirm && (
              <div style={p.holdBox}>
                <span style={p.holdLabel}>{t('bdp_client_hold')}</span>
                <span style={p.factValue}>{fmtDate(holdExpiresAt)}</span>
              </div>
            )}
          </Section>
          </div>
        )}

        {/* ── Other bookings ── */}
        {clientHistory.length > 0 && (
          <div className="studio-bdp-extra">
          <Section title={`${t('bdp_other_bookings')} (${historyTotal})`}>
            {(showAllHistory ? clientHistory : clientHistory.slice(0, HISTORY_SHOWN)).map(bk => {
              const bsc = statusColors(bk.status);
              const ds = bk.chosen_time || bk.proposed_time_primary;
              const date = ds ? new Date(ds).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
              const parts = [
                sessionKindLabel(bk.session_type),
                bk.body_location || null,
              ].filter(Boolean);
              return (
                <div key={bk.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.1rem', minWidth: 0 }}>
                    <span style={p.itemTitle}>{parts.join(' · ') || 'Booking'}</span>
                    <span style={p.hint}>{date}</span>
                  </div>
                  <Pill colors={bsc}>{statusLabel(bk.status)}</Pill>
                </div>
              );
            })}
            {historyTotal > HISTORY_SHOWN && (
              <button type="button" onClick={toggleAllHistory} disabled={historyLoadingAll} style={{ ...p.textLink, alignSelf: 'flex-start' }} aria-expanded={showAllHistory}>
                {historyLoadingAll ? 'Loading…' : showAllHistory ? 'Show fewer' : `Show all ${historyTotal}`}
              </button>
            )}
          </Section>
          </div>
        )}

        </div>
        </div>
        {/* Phones only: notes, timeline, marketing and other bookings wait behind this. */}
        <button type="button" className="studio-bdp-more" aria-expanded={moreOpen} onClick={() => setMore(m => ({ booking: bookingId, open: !(m.booking === bookingId && m.open) }))}>
          <span>{moreOpen ? 'Fewer details' : 'More details'}</span>
          <span aria-hidden="true" className="studio-bdp-more-chevron">›</span>
        </button>
      </div>

      {/* ── Actions ── */}
      {offerOpen && booking && (
        <OfferTimesModal booking={booking} offer={currentOffer} artists={bookTimeArtists} depositsReady={depositsReady} onClose={() => setOfferOpen(false)}
          onOffered={async (id, data) => {
            setOffer({ booking: id, data });
            if (data?.email_error) showFeedback(`Times saved, but the email didn’t send: ${data.email_error}`, 'error');
            else showFeedback(`Times sent to ${clientName !== '—' ? clientName : 'the client'}`, 'success');
            await onBooked?.(id);
          }} />
      )}
      {bookTimeOpen && booking && (
        <BookTimeModal booking={booking} artists={bookTimeArtists} depositsReady={depositsReady} onClose={() => setBookTimeOpen(false)}
          onBooked={async id => { showFeedback('Booked in', 'success'); await onBooked?.(id); }} />
      )}
      {quoteOpen && booking && (
        <SendQuoteModal booking={booking} onClose={() => setQuoteOpen(false)}
          onSent={async () => { showFeedback(`Price sent. ${clientFirst} has been asked for their availability`, 'success'); forgetBookings(); await onBooked?.(bookingId); }} />
      )}
      {recordOpen && bookingId && (() => {
        const studioSplits = (paymentSplits ?? []).filter(x => x.recorded_by === 'studio');
        const artistSplits = (paymentSplits ?? []).filter(x => x.recorded_by === 'artist');
        return (
          <CompleteBookingModal mode="record" saving={recordSaving}
            initialPrice={finalPrice ?? quote}
            initialSplits={recordedSplits(studioSplits.length ? studioSplits : artistSplits, paymentMethod, finalPrice)}
            deposit={depositCancelled ? null : depositOf({ ...booking, deposit_paid_at: depositPaidAt })}
            onCancel={() => setRecordOpen(false)}
            onConfirm={async (_price, splits) => {
              setRecordSaving(true);
              try {
                const data = await recordStudioBookingPayment(bookingId, splits);
                setPaymentSplits(data.all_splits ?? data.splits ?? []);
                setPaidOverride({ booking: bookingId, total: splits.reduce((n, x) => n + x.amount, 0), methods: [...new Set(splits.map(x => x.method))].join(',') });
                forgetBookings();
                setRecordOpen(false);
                // ATTENTION_CHANGED_EVENT (GlobalBookingPanel imports this file): Financial and the sidebar refresh.
                window.dispatchEvent(new Event('vanta:attention-changed'));
                showFeedback('Payment recorded', 'success');
              } catch (err) { showError(err); }
              finally { setRecordSaving(false); }
            }} />
        );
      })()}
      {editOpen && booking && (
        <EditBookingModal booking={booking} artists={bookTimeArtists} onClose={() => setEditOpen(false)}
          onSaved={async ({ emailed, first }) => { showFeedback(emailed ? `Booking updated. ${first} has been emailed the new time` : 'Booking updated', 'success'); forgetBookings(); await onBooked?.(bookingId); }} />
      )}
      {changeArtistOpen && booking && (
        <ChangeArtistModal booking={booking} onClose={() => setChangeArtistOpen(false)}
          onChanged={async name => { showFeedback(`Recorded ${name} as the artist. Their earnings are updated`, 'success'); forgetBookings(); await onBooked?.(bookingId); }} />
      )}
      {assignOpen && booking && (
        <AssignArtistModal booking={booking} artists={bookTimeArtists} onClose={() => setAssignOpen(false)}
          onAssigned={async name => { showFeedback(`Sent to ${name} to send times`, 'success'); forgetBookings(); await onBooked?.(bookingId); }} />
      )}
      {(() => {
        // One clear next step: the most useful action, with a sentence saying why, and
        // everything else behind More (a menu on computers, a sheet on phones).
        const first = clientName && clientName !== '—' ? clientName.split(' ')[0] : 'The client';
        const depositOwed = depositRequired && !(depositPaidAt || depositConfirmedAt)
          && ['confirmed', 'awaiting_payment', 'requires_confirmation'].includes(status) && Boolean(chosenTime);
        const steps = [
          // Candidates for the next step, most useful first.
          canConfirm && onConfirm && { label: t('bdp_confirm'), run: onConfirm, variant: 'success', icon: CHECK_ICON,
            // Confirming doesn't wait for the deposit: say so.
            why: depositOwed && Number(depositAmount) > 0 ? `${first} chose a time. Confirm now; the ${formatMoney(depositAmount)} deposit is still due.` : `${first} chose a time. Confirm it to book them in.` },
          canComplete && onComplete && { label: t('bdp_mark_complete'), run: onComplete, variant: 'success', icon: CHECK_ICON, why: (() => {
            const theirs = first === 'The client' ? 'the session' : `${first}’s session`;
            // Going by the session's end, like the status chip: "The session time has passed"
            // used to show while the client was still in the chair.
            if (displayStatus === 'in_progress') {
              const end = chosenTime && duration ? new Date(new Date(chosenTime).getTime() + duration * 60000) : null;
              const until = end ? end.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }) : null;
              const Theirs = `${theirs[0].toUpperCase()}${theirs.slice(1)}`;
              if (until) return `${Theirs} is on until ${until}. When it’s over, finish it here.`;
              // A walk-in with no set length runs until it's stopped.
              return walkIn ? `${first === 'The client' ? 'The walk-in' : `${first}’s walk-in`} is still going. When they’re done, finish it here.` : `${Theirs} is on now. When it’s over, finish it here.`;
            }
            if (chosenTime && new Date(chosenTime) > new Date()) return `It’s today. When ${theirs} is over, finish it here.`;
            return 'The session time has passed. Record the price, how they paid and a photo.';
          })() },
          canAssignArtist && { label: 'Assign artist', run: () => setAssignOpen(true), why: 'Choose who’ll do it. The artist sends the client times.' },
          canOfferTimes && { label: currentOffer ? 'Edit times' : 'Offer times', run: () => setOfferOpen(true), why: currentOffer ? `Times sent. Waiting for ${first} to pick one.`
            : offerTurnedDown ? `None of the times suited ${first}. They’ve said when they’re free, so send new times.`
            : waitingOnAvailability ? `Waiting for ${first} to say when they’re free. You can send times now instead.`
            : hasAvailabilityWindows ? `${first} said when they’re free. Send a price and a few times in one reply.`
            : `Send ${first} a price and a few times in one reply. They pick one to book it.` },
          canSendQuote && { label: waitingOnAvailability ? 'Change price' : 'Ask when they’re free', run: () => setQuoteOpen(true), why: waitingOnAvailability ? `Price sent. Waiting for ${first} to say when they’re free.` : `Send ${first} a price and ask when they’re free.` },
          // Waiting on the client to pick and pay: resending their link comes before booking it yourself.
          // A booked time waiting on its deposit: resend the payment link in one tap.
          depositLinkOut && { label: t('bdp_resend_link'), run: resendDepositLink, why: `Waiting for ${first} to pay${selectionTokenExpiresAt ? ` · link expires ${new Date(selectionTokenExpiresAt).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}` : ''}.` },
          !depositLinkOut && status === 'awaiting_payment' && canSendLink && onSendLink && !canOfferTimes && { label: t('bdp_resend_link'), run: onSendLink, why: `Waiting for ${first} to pick a time and pay.` },
          canBookTime && !depositLinkOut && { label: 'Book a time', run: () => setBookTimeOpen(true), why: `Pick a time for ${first} yourself.` },
          status !== 'awaiting_payment' && canSendLink && onSendLink && !canOfferTimes && { label: status === 'awaiting_payment' ? t('bdp_resend_link') : t('bdp_send_link'), run: onSendLink, why: status === 'awaiting_payment' ? `Waiting for ${first} to pick a time and pay.` : `Send ${first} a link to pick a time.` },
          // Over (done, no-show or cancelled): book their next one, with the same artist.
          (isCompleted || rawStatus === 'cancelled') && clientName !== '—' && { label: 'Book again', run: bookAgain, variant: 'secondary',
            why: isNoShow ? `${first} didn’t come. Book them in again if they get in touch.` : rawStatus === 'cancelled' ? `Cancelled. Book ${first} in again when they’re ready.` : `Done. Book ${first}’s next session${artistName ? ` with ${artistName.split(' ')[0]}` : ''}.` },
        ].filter(Boolean);
        const others = [
          depositOwed && { label: 'Cancel deposit', run: () => cancelDeposit(bookingId, () => setCancelledDepositId(bookingId)) },
          canComplete && onNoShow && { label: t('bdp_no_show'), run: onNoShow },
          canConfirm && onReassign && { label: t('appt_reassign'), run: onReassign },
          canReject && onReject && { label: t('reject'), run: onReject, danger: true },
          (isFutureConfirmed || canComplete) && onCancel && { label: 'Cancel booking', run: onCancel, danger: true },
          // Finished, but recorded against the wrong artist: who really did it.
          isCompleted && Boolean(booking?.outcome) && { label: 'Change artist', run: () => setChangeArtistOpen(true) },
        ].filter(Boolean);
        const [main, ...alternatives] = steps;
        mainStep.current = main && bookingId ? { booking: bookingId, run: main.run } : null;
        const more = [...alternatives, ...others];
        const why = main?.why ?? (rescheduleRequest ? `${first} asked to move this booking. Answer it above.` : isFutureConfirmed ? 'Booked. Nothing to do until the day.' : null);
        if (stationStep || (!main && !more.length)) return null;
        return (<>
      {why && <p className="studio-bdp-next" role="status">{why}</p>}
      <div className="studio-bdp-actions" data-tucked={more.length ? '' : undefined} style={p.actions}>
        {more.length > 0 && (
          <span className="studio-bdp-more-wrap">
            <button type="button" className="studio-bdp-tuck" data-alone={main ? undefined : ''} aria-label="More actions" aria-expanded={actionsOpen} aria-haspopup="menu" onClick={() => setActionsOpen(v => !v)} disabled={actionLoading}>
              <span aria-hidden="true">More</span>
            </button>
            {actionsOpen && !isPhone && (
              <>
                <div className="studio-bdp-menu-backdrop" onClick={() => setActionsOpen(false)} />
                <div className="studio-bdp-menu" role="menu" aria-label="More actions">
                  {more.map(a => (
                    <button key={a.label} type="button" role="menuitem" className={a.danger ? 'studio-bdp-sheet-danger' : undefined}
                      onClick={() => { setActionsOpen(false); a.run(); }}>{a.label}</button>
                  ))}
                </div>
              </>
            )}
          </span>
        )}
        {main && <Btn onClick={main.run} disabled={actionLoading} variant={main.variant ?? 'primary'} icon={main.icon}>{main.label}</Btn>}
      </div>
      {/* Drawn on the page, not inside the panel: the panel is a size container, which
          traps fixed-position children, so inside it the sheet blacked out the screen and
          couldn't be tapped on phones. */}
      {actionsOpen && isPhone && more.length > 0 && typeof document !== 'undefined' && createPortal(
        <>
          <div className="studio-bdp-sheet-backdrop" onClick={() => setActionsOpen(false)} />
          <div className="studio-bdp-sheet" role="menu" aria-label="More actions">
            {more.map(a => (
              <button key={a.label} type="button" role="menuitem" className={a.danger ? 'studio-bdp-sheet-danger' : undefined}
                onClick={() => { setActionsOpen(false); a.run(); }}>{a.label}</button>
            ))}
            <button type="button" className="studio-bdp-sheet-close" onClick={() => setActionsOpen(false)}>Close</button>
          </div>
        </>,
        document.body,
      )}
        </>);
      })()}
    </aside>
    </>
  );
}

// The quoted price with a quiet Edit; editing happens in the row. Enter saves, Escape cancels.
function EditableQuote({ label, value, money, disabled, onSave }) {
  const [draft, setDraft] = useState(null); // null: not editing
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const cancel = () => { setDraft(null); setError(''); };
  const save = async event => {
    event.preventDefault();
    const price = Number(draft.replace(/[$,\s]/g, ''));
    if (!draft.trim() || !Number.isFinite(price) || price <= 0) { setError('Enter a price above $0.'); return; }
    if (price === value) { cancel(); return; }
    setSaving(true);
    setError('');
    try { await onSave(price); setDraft(null); }
    catch (err) { setError(err.message); }
    finally { setSaving(false); }
  };
  if (draft === null) {
    return (
      <div className="studio-summary-row" style={p.summaryRow}>
        <span style={p.factLabel}>{label}</span>
        <span style={p.quoteAmount}>
          <span className={value != null ? undefined : 'studio-quote-unset'} style={value != null ? { ...p.factValue, ...p.factStrong, whiteSpace: 'nowrap', overflowWrap: 'normal' } : p.summaryMuted}>{value != null ? money(value) : 'Not set'}</span>
          <button type="button" className="studio-quote-edit" style={p.quoteEdit} disabled={disabled} aria-label={value != null ? `Edit ${label.toLowerCase()}` : `Add ${label.toLowerCase()}`}
            onClick={() => setDraft(value != null ? String(value) : '')}>{value != null ? 'Edit' : <>Add<span className="studio-quote-what"> {label.toLowerCase()}</span></>}</button>
        </span>
      </div>
    );
  }
  return (
    <form style={p.quoteForm} onSubmit={save} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); cancel(); } }}>
      <div className="studio-summary-row" style={p.summaryRow}>
        <label htmlFor="bdp-quote" style={p.factLabel}>{label}</label>
        <span style={p.quoteFields}>
          <span className="studio-quote-money" style={p.quoteMoney}>
            <span aria-hidden="true" style={p.summaryMuted}>$</span>
            <input id="bdp-quote" style={p.quoteInput} value={draft} onChange={event => { setDraft(event.target.value); setError(''); }}
              inputMode="decimal" autoComplete="off" autoFocus onFocus={event => event.target.select()} disabled={saving} aria-invalid={Boolean(error)} />
          </span>
          <Button type="submit" size="sm" disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
          <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={cancel}>Cancel</Button>
        </span>
      </div>
      {error && <p role="alert" style={p.quoteError}>{error}</p>}
    </form>
  );
}

// Loading placeholder in the shape of the loaded panel (appointment, payment and consent,
// then the booking and its timeline side by side), so nothing jumps when it arrives.
function BookingSkeleton({ label, phone = false }) {
  const B = SkeletonBar;
  // Phones: the same shape as the loaded page (useIsPhone): the appointment, flat, then
  // the summary rows (label left, answer right, hairlines between) and More details.
  if (phone) return (
    <div className={`studio-bdp-body studio-bdp-skeleton ${panelLayout.body}`} style={p.body} role="status" aria-busy="true" aria-label={label}>
      <div className="studio-bdp-skel-when">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><B w={150} h={15} /><B w={52} h={20} round /></div>
        <B w={190} h={30} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><B w={28} h={28} round /><B w={96} h={15} /></div>
      </div>
      <div className="studio-bdp-summary">
        {[[44, 72], [62, 96], [66, 150], [52, 110]].map(([label, value], i) => (
          <div key={i} className="studio-bdp-row"><B w={label} h={13} /><span className="studio-bdp-row-value"><B w={value} h={14} /></span></div>
        ))}
      </div>
      <div style={{ display: 'flex', justifyContent: 'center', marginTop: 24 }}><B w={140} h={44} round /></div>
      <span className="sr-only">{label}</span>
    </div>
  );
  const card = (title, rows) => (
    <div style={{ ...p.summaryCard, gap: '0.85rem' }}>
      <B w={title} h={16} />
      {rows.map((w, i) => <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem' }}><B w="30%" h={12} /><B w={w} h={12} /></div>)}
    </div>
  );
  return (
    <div className={`studio-bdp-body ${panelLayout.body}`} style={p.body} role="status" aria-busy="true" aria-label={label}>
      <div style={p.hero}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}><B w={170} h={16} /><B w={64} h={18} round /></div>
        <B w={130} h={30} />
        <div style={p.heroPeople}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}><B w={28} h={28} round /><B w={120} h={14} /></div>
          <B w={70} h={12} />
        </div>
      </div>
      <div className={panelLayout.glance} style={{ ...p.glance, '--tiles': 2 }}>
        {card(80, ['22%', '34%'])}
        {card(80, ['60%'])}
      </div>
      <div className={panelLayout.split}>
        <div className={panelLayout.column}>
          {card(110, ['40%', '28%', '48%'])}
          {card(70, ['55%', '35%'])}
        </div>
        <div className={panelLayout.column}>
          <div style={{ ...p.summaryCard, gap: '0.95rem' }}>
            <B w={90} h={16} />
            {[0, 1, 2, 3].map(i => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
                <B w={10} h={10} round /><B w={`${[38, 30, 44, 34][i]}%`} h={13} /><span style={{ flex: 1 }} /><B w={80} h={11} />
              </div>
            ))}
          </div>
        </div>
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}

const CHECK_ICON = (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
);

// Action bar order by importance: the main step (complete, confirm, offer times) is
// filled and sits on the right; other steps are outlined beside it; destructive ones
// (cancel, reject) are quiet red text on the far left, away from the main step.
function Btn({ onClick, disabled, variant, icon, quiet, children }) {
  const main = variant === 'success' || variant === 'primary';
  const danger = variant === 'danger';
  return (
    <Button onClick={onClick} disabled={disabled} variant={main ? 'primary' : danger ? 'ghost' : 'secondary'}
      className={`studio-bdp-action${main ? ' studio-bdp-action--main' : danger ? ' studio-bdp-action--danger' : ''}${quiet ? ' studio-bdp-action--quiet' : ''}`}>
      {icon}{children}
    </Button>
  );
}

const p = {
  ...detailStyles,
  panel: {
    position: 'fixed', top: 0, right: 0, bottom: 0, width: 'min(960px, 100%)',
    background: 'var(--bg-panel)', borderLeft: '1px solid var(--border)',
    display: 'flex', flexDirection: 'column', zIndex: 10,
  },
  header: {
    display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.75rem',
    padding: '1rem 1.25rem',
    borderBottom: '1px solid var(--border)', flexShrink: 0,
  },
  headerText: { display: 'flex', flexDirection: 'column', gap: '0.55rem', minWidth: 0 },
  headerPills: { display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' },
  title: { fontSize: '1.25rem', fontWeight: 700, color: 'var(--text)', letterSpacing: '-0.01em', overflowWrap: 'anywhere' },
  body: {
    flex: 1, overflowY: 'auto', padding: '1rem 1.25rem 1.25rem',
    display: 'flex', flexDirection: 'column', gap: '1rem',
  },
  hero: {
    display: 'flex', flexDirection: 'column', gap: '0.55rem',
    padding: '1rem 1.1rem', borderRadius: 14,
    background: 'var(--bg-card)', border: '1px solid var(--border)',
    boxShadow: '0 1px 2px rgba(0,0,0,0.04)',
  },
  heroWhen: { display: 'flex', alignItems: 'center', gap: '0.9rem', minWidth: 0 },
  heroDate: { display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: '0.2rem 0.5rem', fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-dim)' },
  heroPeople: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap', paddingTop: '0.65rem', borderTop: '1px solid var(--border-faint, var(--border))' },
  heroArtist: { display: 'inline-flex', alignItems: 'center', gap: '0.55rem', fontSize: '1.02rem', fontWeight: 650, color: 'var(--text)', minWidth: 0 },
  heroArtistAvatar: { width: 28, height: 28, borderRadius: '50%', flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.8rem', fontWeight: 700, background: 'var(--color-info-surface)', border: '1px solid var(--color-info-border)', color: 'var(--color-info)' },
  heroStation: { fontSize: '0.8rem', color: 'var(--text-muted)' },
  heroRelative: { fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-info)', background: 'var(--color-info-surface)', padding: '0.05rem 0.45rem', borderRadius: 99 },
  heroRelativePast: { color: 'var(--text-muted)', background: 'var(--bg-chip)' },
  payRows: { display: 'flex', flexDirection: 'column', gap: '0.55rem' },
  payClaim: { margin: 0, paddingTop: '0.7rem', borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.15rem', lineHeight: 1.4 },
  payClaimTitle: { color: 'var(--text)', fontSize: '0.92rem', fontWeight: 600 },
  payClaimMeta: { color: 'var(--text-muted)', fontSize: '0.85rem', fontWeight: 400 },
  consentNeed: { margin: 0, display: 'flex', flexDirection: 'column', gap: '0.15rem', lineHeight: 1.4 },
  quoteAmount: { display: 'inline-flex', alignItems: 'baseline', gap: '0.5rem' },
  quoteEdit: { background: 'none', border: 0, padding: '0.1rem 0.15rem', margin: 0, cursor: 'pointer', color: 'var(--text-muted)', fontFamily: 'inherit', fontSize: '0.82rem', fontWeight: 600, textDecoration: 'underline', textUnderlineOffset: 2 },
  quoteForm: { display: 'flex', flexDirection: 'column', gap: '0.35rem' },
  quoteFields: { display: 'inline-flex', alignItems: 'center', gap: '0.35rem' },
  quoteMoney: { display: 'inline-flex', alignItems: 'center', gap: '0.2rem', padding: '0 0.55rem', height: 34, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg)' },
  quoteInput: { width: '5.5rem', border: 0, outline: 'none', background: 'transparent', color: 'var(--text)', fontFamily: 'inherit', fontSize: 16, fontWeight: 600, textAlign: 'right', padding: 0 },
  quoteError: { margin: 0, textAlign: 'right', color: 'var(--color-danger)', fontSize: '0.82rem' },
  payBalance: { paddingTop: '0.55rem', borderTop: '1px dashed var(--border)' },
  typeTag: { display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-dim)', padding: '0.2rem 0.6rem', borderRadius: 20, border: '1px solid var(--border)', background: 'var(--bg-card)', whiteSpace: 'nowrap' },
  typeDot: { width: 8, height: 8, borderRadius: '50%', flexShrink: 0, boxSizing: 'border-box' },
  typeChip: { position: 'relative', cursor: 'pointer', color: 'var(--text-dim)' },
  // The real select covers the chip, so it opens the native picker.
  typeSelect: { position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer', width: '100%', height: '100%', fontSize: 16 },
  heroCaption: { fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' },
  heroTime: { fontSize: '1.5rem', fontWeight: 700, color: 'var(--text)', letterSpacing: '-0.02em', lineHeight: 1.2 },
  heroMeta: { fontSize: '0.9rem', color: 'var(--text-dim)' },
  contact: { display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', marginTop: '-0.25rem', minWidth: 0 },
  contactLink: { background: 'none', border: 'none', padding: 0, color: 'var(--text-dim)', fontSize: '0.875rem', fontFamily: 'inherit', cursor: 'pointer', textDecoration: 'none', overflowWrap: 'anywhere', textAlign: 'left' },
  glance: { display: 'grid', gap: '0.5rem', alignItems: 'stretch' },
  summaryCard: { display: 'flex', flexDirection: 'column', gap: '0.7rem', minWidth: 0, padding: '1rem 1.1rem', borderRadius: 14, background: 'var(--bg-card)', border: '1px solid var(--border)' },
  // Wraps (value under its label) when large text leaves no room side by side.
  summaryRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.15rem 0.75rem', minHeight: 26 },
  summaryMuted: { fontSize: '0.9rem', fontWeight: 500, color: 'var(--text-muted)' },
  summaryDivider: { borderTop: '1px solid var(--border)' },
  heroNote: { marginTop: '0.4rem', fontSize: '0.9rem', color: 'var(--color-danger)', fontWeight: 600 },
  changeBox: { marginTop: '0.6rem', display: 'flex', flexDirection: 'column', gap: '0.35rem', padding: '0.8rem 0.9rem', borderRadius: 12, background: 'var(--bg-input)', border: '1px solid var(--color-warning)' },
  changeTitle: { fontSize: '0.95rem', fontWeight: 600, color: 'var(--text)' },
  changeText: { fontSize: '0.88rem', lineHeight: 1.45, color: 'var(--text-secondary)', overflowWrap: 'anywhere' },
  changeActions: { display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.3rem' },
  collapseHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', width: '100%', background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' },
  outcomeSub: { borderTop: '1px solid var(--border)', paddingTop: '0.7rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' },
  thumb: { display: 'block', borderRadius: 8, overflow: 'hidden', width: 84, height: 84, flexShrink: 0, border: '1px solid var(--border)' },
  depositBox: {
    background: 'var(--bg-input)', border: '1px solid var(--border)',
    borderRadius: 10, padding: '0.8rem 0.9rem',
    display: 'flex', flexDirection: 'column', gap: '0.4rem',
  },
  phoneBtn: { background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--color-info)', fontSize: '0.95rem', fontWeight: 600, fontFamily: 'inherit' },
  allergy: { background: 'var(--color-danger-surface)', border: '1px solid var(--color-danger-border)', borderRadius: 10, padding: '0.7rem 0.85rem' },
  allergyLabel: { fontSize: '0.875rem', fontWeight: 700, color: 'var(--color-danger)' },
  timeline: { listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column' },
  timelineItem: { position: 'relative', paddingLeft: '1.5rem', display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', columnGap: '1rem', rowGap: '0.1rem' },
  timelineDot: { position: 'absolute', left: 0, top: '0.32rem', width: 10, height: 10, borderRadius: '50%', background: 'var(--text-muted)', boxSizing: 'border-box' },
  timelineDotLatest: { background: 'var(--text)', boxShadow: '0 0 0 3px var(--bg-card), 0 0 0 4.5px var(--border-strong)' },
  timelineDotFuture: { background: 'var(--bg-card)', border: '1.5px solid var(--text-muted)' },
  timelineLine: { position: 'absolute', left: 4.5, top: 'calc(0.32rem + 14px)', bottom: 'calc(-0.32rem + 4px)', width: 1, background: 'var(--border-strong)' },
  timelineLineFuture: { background: 'none', borderLeft: '1px dashed var(--border-strong)' },
  timelineLabel: { fontSize: '0.9rem', lineHeight: 1.35, display: 'inline-flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', minWidth: 0 },
  timelineDate: { fontSize: '0.8rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' },
  holdBox: { background: 'var(--color-info-surface)', border: '1px solid var(--color-info-border)', borderRadius: 10, padding: '0.7rem 0.85rem', display: 'flex', flexDirection: 'column', gap: '0.2rem' },
  holdLabel: { fontSize: '0.875rem', fontWeight: 700, color: 'var(--color-info)' },
  actions: {
    display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '0.6rem', flexWrap: 'wrap',
    padding: '0.85rem 1.25rem', borderTop: '1px solid var(--border)', flexShrink: 0, background: 'var(--bg-panel)',
  },
  stationPicker: {
    background: 'var(--color-info-surface)', border: '1px solid var(--color-info-border)',
    borderRadius: 12, padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.7rem',
  },
  stationLabel: { fontSize: '0.9rem', fontWeight: 700, color: 'var(--text)', margin: 0 },
  stationBtn: {
    padding: '0.55rem 0.95rem', borderRadius: 8,
    border: '1px solid var(--border-strong)', background: 'var(--bg-card)',
    color: 'var(--text)', fontSize: '0.9rem', fontWeight: 600, cursor: 'pointer',
  },
};

// True on a phone-width screen (the same 760px line as app/mobile.css). Starts false so
// the static page and the first render match; follows the window as it changes.
function useIsPhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 760px)');
    const update = () => setPhone(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return phone;
}

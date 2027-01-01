'use client';

import { useState, useEffect, useCallback, useMemo, useRef, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { listStudioBookings, getStudioArtists, getStripeStatus } from '@/lib/api';
import { loadBooking } from '@/lib/bookingCache';
import { getCached, setCached, invalidatePrefix } from '@/lib/cache';
import { statusColors, statusLabel, displayStatusOf } from '@/lib/status';
import { unusualSourceLabel } from '@/lib/bookingType';
import { sessionPhase } from '@/lib/paymentsToRecord.mjs';
import BookingsEmpty from '@/components/BookingsEmpty';
import { hasArtist } from '@/lib/format';
import CompleteBookingModal from '@/components/CompleteBookingModal';
import RejectBookingModal from '@/components/RejectBookingModal';
import CancelBookingDialog from '@/components/CancelBookingDialog';
import ReassignArtistDialog from '@/components/ReassignArtistDialog';
import BookingDetailPanel from '@/components/BookingDetailPanel';
import { useLanguage } from '@/lib/i18n';
import { useAttentionData } from '@/lib/needsAction';
import SendSelectionLinkModal from '@/components/SendSelectionLinkModal';
import { showError } from '@/lib/feedback';
import { bookingActions } from '@/lib/bookingActions';
import StatePanel from '@/components/ui/StatePanel';
import { canCollectDeposits } from '@/lib/deposits';
import BookingsPhoneList, { usePhoneLayout } from '@/components/BookingsPhoneList';
import { piercingLabel } from '@/lib/appointmentTypes';
import { formatAmount } from '@/lib/money.mjs';

const STATUS_FILTERS = [
  // One word per thing: Request, To confirm, Waiting on client, Upcoming, To finish, Past.
  // Upcoming is booked sessions that haven't ended; To finish, ones that have ended and
  // nobody has finished (lib/paymentsToRecord sessionPhase, the rule every screen uses).
  { value: 'pending',                              tKey: 'status_pending',            tone: 'warning' },
  { value: 'requires_confirmation',                tKey: 'status_needs_confirmation', tone: 'info' },
  { value: 'awaiting_payment',                     tKey: 'status_awaiting_payment',   tone: 'danger' },
  { value: 'confirmed',                            tKey: 'status_tab_upcoming',       tone: 'success' },
  { value: 'to_finish',                            tKey: 'status_tab_to_finish',      tone: 'warning' },
  { value: 'completed,cancelled,deposit_expired',  tKey: 'status_tab_past',           tone: 'neutral' },
];

const COMPLETED_TAB = 'completed,cancelled,deposit_expired';
const CONFIRMED_TAB = 'confirmed';
const TO_FINISH_TAB = 'to_finish';

// Each tab's natural order: requests newest first; bookings by their day, soonest first
// for what's coming, most recent first for what's past.
const DEFAULT_SORT = { pending: 'desc', requires_confirmation: 'asc', awaiting_payment: 'asc', confirmed: 'asc', to_finish: 'desc', [COMPLETED_TAB]: 'desc' };
const sortLabelKey = (tab, dir) => (tab === 'pending' ? (dir === 'desc' ? 'sort_newest' : 'sort_oldest') : (dir === 'asc' ? 'sort_soonest' : 'sort_latest'));
// Where a tab's list starts: Upcoming from a day ago (sessions still in progress), To finish
// from now backwards. The server pages on from there.
const DAY_MS = 24 * 3600e3;
const isoSeconds = ms => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
function startCursor(tab, dir, now = Date.now()) {
  if (tab === CONFIRMED_TAB && dir === 'asc') return isoSeconds(now - DAY_MS);
  if (tab === TO_FINISH_TAB && dir === 'desc') return isoSeconds(now);
  return '';
}
// Stop paging once a page has gone past the tab's end (into the past for Upcoming, into the
// future for To finish).
function pastTabEnd(tab, dir, list, now = Date.now()) {
  const last = list[list.length - 1];
  const at = last?.chosen_time ? new Date(last.chosen_time).getTime() : null;
  if (at == null) return false;
  if (tab === CONFIRMED_TAB && dir === 'desc') return at < now - DAY_MS;
  if (tab === TO_FINISH_TAB && dir === 'asc') return at > now;
  return false;
}

const COMPLETED_SUB_FILTERS = [
  { value: 'all',             label: 'All',             status: COMPLETED_TAB,      outcome: '' },
  { value: 'completed',       label: 'Done',            status: 'completed',        outcome: 'completed' },
  { value: 'no_show',         label: 'No-show',         status: 'completed',        outcome: 'no_show' },
  { value: 'deposit_expired', label: 'Deposit expired', status: 'deposit_expired',  outcome: '' },
  { value: 'cancelled',       label: 'Cancelled',       status: 'cancelled',        outcome: '' },
];

const DEFAULT_FILTER = 'pending';

function filterForStatus(status, booking = null) {
  if (status === 'completed' || status === 'cancelled' || status === 'deposit_expired') return COMPLETED_TAB;
  if (status === 'confirmed' && booking && sessionPhase(booking) === 'to_finish') return TO_FINISH_TAB;
  return STATUS_FILTERS.some(f => f.value === status) ? status : null;
}

export default function AppointmentsPage() {
  return <Suspense><AppointmentsInner /></Suspense>;
}

function AppointmentsInner() {
  const { t } = useLanguage();
  const searchParams = useSearchParams();
  const initialFilter = STATUS_FILTERS.some(f => f.value === searchParams.get('status'))
    ? searchParams.get('status')
    : DEFAULT_FILTER;
  const [activeFilter, setActiveFilter] = useState(initialFilter);
  // What's waiting in each tab, counted as Needs action counts it. Requests, To confirm and
  // To finish come from the Needs action data the sidebar already loads; Waiting on client
  // (offers and payment links out) from one small request. Upcoming and Past aren't counted.
  const attention = useAttentionData();
  const [waiting, setWaiting] = useState(null);
  useEffect(() => {
    let live = true;
    const count = () => listStudioBookings('awaiting_payment', '', 'asc', '', true)
      .then(d => { if (live) setWaiting({ n: (d.bookings ?? []).length, more: Boolean(d.next_cursor) }); }).catch(() => {});
    count();
    window.addEventListener('booking-created', count);
    return () => { live = false; window.removeEventListener('booking-created', count); };
  }, []);
  const tabCounts = useMemo(() => {
    const list = attention?.bookings ?? [];
    return {
      pending: attention ? list.filter(b => b.status === 'pending').length : null,
      requires_confirmation: attention ? list.filter(b => b.status === 'requires_confirmation').length : null,
      to_finish: attention ? list.filter(b => filterForStatus(b.status, b) === TO_FINISH_TAB).length : null,
      awaiting_payment: waiting ? (waiting.more ? `${waiting.n}+` : waiting.n) : null,
    };
  }, [attention, waiting]);
  const [completedSubFilter, setCompletedSubFilter] = useState('all');
  const [sortDir, setSortDir] = useState(() => DEFAULT_SORT[initialFilter] ?? 'desc');
  const [search, setSearch] = useState('');
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState('');
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [completeTarget, setCompleteTarget] = useState(null);
  const [noShowTarget, setNoShowTarget] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [toast, setToast] = useState(null);
  const [sendLinkTarget,   setSendLinkTarget]   = useState(null);
  const [reassignTarget, setReassignTarget] = useState(null); // booking id
  const [reassignArtistId, setReassignArtistId] = useState('');
  const [reassignResend, setReassignResend] = useState(true);
  const [reassignSaving, setReassignSaving] = useState(false);
  const [studioArtists, setStudioArtists] = useState([]);
  const [stripeConnected, setStripeConnected] = useState(false);
  const requestedBookingId = searchParams.get('booking');
  // Phones held upright get their own layout (components/BookingsPhoneList).
  const phone = usePhoneLayout();
  const deepLinkTabSet = useRef(null); // the deep-linked booking whose tab was already chosen

  const activeSub = activeFilter === COMPLETED_TAB
    ? (COMPLETED_SUB_FILTERS.find(f => f.value === completedSubFilter) ?? COMPLETED_SUB_FILTERS[0])
    : null;
  const effectiveStatus  = activeSub ? activeSub.status  : activeFilter === TO_FINISH_TAB ? CONFIRMED_TAB : activeFilter;
  const effectiveOutcome = activeSub ? activeSub.outcome  : '';

  function showToast(msg) {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  }

  function selectFilter(value) {
    setActiveFilter(value);
    setCompletedSubFilter('all');
    setSortDir(DEFAULT_SORT[value] ?? 'desc');
    setSelected(null);
  }

  function toggleSort() {
    setSortDir(d => d === 'desc' ? 'asc' : 'desc');
    setSelected(null);
  }

  const load = useCallback(async (bust = false) => {
    if (bust) invalidatePrefix('bookings:');
    const key = `bookings:summary:${activeFilter}:${effectiveStatus}:${effectiveOutcome}:${sortDir}`;
    const cached = getCached(key);
    if (cached) {
      setBookings(cached.bookings);
      setNextCursor(cached.next ?? '');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    setNextCursor('');
    try {
      const data = await listStudioBookings(effectiveStatus, startCursor(activeFilter, sortDir), sortDir, effectiveOutcome, true);
      const b = data.bookings ?? [];
      const next = pastTabEnd(activeFilter, sortDir, b) ? '' : data.next_cursor ?? '';
      setCached(key, { bookings: b, next });
      setBookings(b);
      setNextCursor(next);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [activeFilter, effectiveStatus, effectiveOutcome, sortDir]);

  useEffect(() => {
    if (!requestedBookingId || loading) return;
    setSelected(requestedBookingId);
  }, [requestedBookingId, loading]);

  useEffect(() => {
    if (!selected) { setSelectedBooking(null); return; }
    setSelectedBooking(null);
    setDetailLoading(true);
    // A booking opened before (or just hovered) shows at once, then refreshes.
    return loadBooking(selected, {
      onBooking: (booking, { cached }) => {
        setSelectedBooking(booking);
        if (cached) setDetailLoading(false);
        // Opened via a link (e.g. a client's booking history): show the tab this booking lives in.
        if (selected === requestedBookingId && deepLinkTabSet.current !== requestedBookingId) {
          deepLinkTabSet.current = requestedBookingId;
          const tab = filterForStatus(booking.status, booking);
          if (tab) { setActiveFilter(tab); setCompletedSubFilter('all'); setSortDir(DEFAULT_SORT[tab] ?? 'desc'); }
        }
      },
      onError: showError,
      onDone: () => setDetailLoading(false),
    });
  }, [selected]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    getStripeStatus()
      .then(s => setStripeConnected(canCollectDeposits(s)))
      .catch(() => {});
  }, []);

  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const data = await listStudioBookings(effectiveStatus, nextCursor, sortDir, effectiveOutcome, true);
      const more = data.bookings ?? [];
      const next = pastTabEnd(activeFilter, sortDir, more) ? '' : data.next_cursor ?? '';
      setBookings(prev => [...prev, ...more]);
      setNextCursor(next);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoadingMore(false);
    }
  }

  async function handleAccept(id, stationId) {
    setActionLoading(true);
    try { await bookingActions.accept(id, stationId); await load(true); setSelected(null); }
    catch (e) { showError(e); }
    finally { setActionLoading(false); }
  }

  function handleReject(id) { setRejectTarget(id); }

  async function confirmReject(reason) {
    setActionLoading(true);
    try { await bookingActions.reject(rejectTarget, reason); await load(true); setSelected(null); setRejectTarget(null); }
    catch (e) { showError(e); }
    finally { setActionLoading(false); }
  }

  function handleComplete(id, price, depositAmount, openSince = null, openUntil = null, booking = null) { setCompleteTarget({ id, price, depositAmount, openSince, openUntil, booking }); }
  function handleNoShow(id) { setNoShowTarget(id); }
  function handleCancel(id) { setCancelTarget(id); }

  async function confirmComplete(finalPrice, paymentSplits, wantsFollowUp, durationMinutes, finish) {
    setActionLoading(true);
    try {
      await bookingActions.complete(completeTarget.id, { finalPrice, paymentSplits, createFollowUp: wantsFollowUp, durationMinutes, finish });
      await load(true);
      setSelected(null);
      setCompleteTarget(null);
      showToast(wantsFollowUp ? 'Booking completed · follow-up session created' : 'Booking marked as complete');
    }
    catch (e) { showError(e); }
    finally { setActionLoading(false); }
  }

  async function confirmNoShow() {
    setActionLoading(true);
    try {
      await bookingActions.noShow(noShowTarget);
      await load(true);
      setSelected(null);
      setNoShowTarget(null);
      showToast('Booking marked as no show');
    }
    catch (e) { showError(e); }
    finally { setActionLoading(false); }
  }

  async function confirmCancel(reason) {
    setActionLoading(true);
    try { await bookingActions.cancel(cancelTarget, reason); await load(true); setSelected(null); setCancelTarget(null); }
    catch (e) { showError(e); }
    finally { setActionLoading(false); }
  }

  function handleSendLink(id) {
    setSendLinkTarget(id);
    if (studioArtists.length === 0) {
      getStudioArtists('approved').then(d => setStudioArtists(d.artists ?? [])).catch(() => {});
    }
  }

  async function handleConfirm(id) {
    setActionLoading(true);
    try {
      await bookingActions.confirm(id);
      await load(true);
      setSelected(null);
      showToast('Booking confirmed');
    } catch (e) { showError(e); }
    finally { setActionLoading(false); }
  }

  function openReassign(id) {
    setReassignTarget(id);
    setReassignArtistId('');
    setReassignResend(true);
    if (studioArtists.length === 0) {
      getStudioArtists('approved').then(d => setStudioArtists(d.artists ?? [])).catch(() => {});
    }
  }

  async function confirmReassign() {
    if (!reassignArtistId) return;
    setReassignSaving(true);
    try {
      await bookingActions.reassign(reassignTarget, reassignArtistId, reassignResend);
      await load(true);
      setReassignTarget(null);
      showToast(reassignResend ? 'Artist reassigned · new link sent' : 'Artist reassigned');
    } catch (e) { showError(e); }
    finally { setReassignSaving(false); }
  }

  const filteredBookings = useMemo(() => {
    let list = bookings;
    const now = Date.now();
    if (activeFilter === CONFIRMED_TAB) list = list.filter(b => sessionPhase(b, now) !== 'to_finish');
    if (activeFilter === TO_FINISH_TAB) list = list.filter(b => sessionPhase(b, now) === 'to_finish');
    if (!search.trim()) return list;
    const q = search.trim().toLowerCase();
    return list.filter(b =>
      b.requester_name?.toLowerCase().includes(q) ||
      b.requester_email?.toLowerCase().includes(q)
    );
  }, [bookings, search, activeFilter]);

  const selectedSummary = selected ? bookings.find(b => b.id === selected) : null;
  const sendLinkBooking = sendLinkTarget === selectedBooking?.id
    ? selectedBooking
    : bookings.find(b => b.id === sendLinkTarget);

  return (
    <div className="studio-feature-page studio-appointments-page" style={s.page}>
      {toast && (
        <div style={s.toast}>
          <span style={s.toastCheck}>✓</span>
          {toast}
        </div>
      )}

      {completeTarget && (
        <CompleteBookingModal
          outcome="completed"
          bookingId={completeTarget.id}
          booking={completeTarget.booking}
          initialPrice={completeTarget.price}
          depositAmount={completeTarget.depositAmount}
          saving={actionLoading}
          openSince={completeTarget.openSince}
          openUntil={completeTarget.openUntil}
          onConfirm={confirmComplete}
          onCancel={() => setCompleteTarget(null)}
        />
      )}
      {noShowTarget && (
        <CompleteBookingModal
          outcome="no_show"
          saving={actionLoading}
          onConfirm={confirmNoShow}
          onCancel={() => setNoShowTarget(null)}
        />
      )}
      {rejectTarget && (
        <RejectBookingModal
          saving={actionLoading}
          onConfirm={confirmReject}
          onCancel={() => setRejectTarget(null)}
        />
      )}
      {cancelTarget && (
        <CancelBookingDialog
          bookingId={cancelTarget}
          booking={selectedBooking?.id === cancelTarget ? selectedBooking : bookings.find(b => b.id === cancelTarget)}
          saving={actionLoading}
          onConfirm={confirmCancel}
          onCancel={() => setCancelTarget(null)}
        />
      )}

      {sendLinkTarget && (
        <SendSelectionLinkModal booking={sendLinkBooking} artists={studioArtists} stripeConnected={stripeConnected} onClose={() => setSendLinkTarget(null)} onSent={() => load(true)} />
      )}

      {reassignTarget && (
        <ReassignArtistDialog booking={selectedBooking?.id === reassignTarget ? selectedBooking : bookings.find(b => b.id === reassignTarget)}
          artists={studioArtists} artistId={reassignArtistId} onArtist={setReassignArtistId} resend={reassignResend} onResend={setReassignResend}
          saving={reassignSaving} onConfirm={confirmReassign} onClose={() => setReassignTarget(null)} />
      )}

      {phone ? (
        <BookingsPhoneList
          t={t}
          title={t('nav_bookings')}
          filters={STATUS_FILTERS}
          counts={tabCounts}
          activeFilter={activeFilter}
          onFilter={selectFilter}
          subFilters={activeFilter === COMPLETED_TAB ? COMPLETED_SUB_FILTERS : null}
          activeSub={completedSubFilter}
          onSub={value => { setCompletedSubFilter(value); setSelected(null); }}
          sortDir={sortDir}
          sortLabel={t(sortLabelKey(activeFilter, sortDir)).replace(/^[↓↑]\s*/, '')}
          onSort={toggleSort}
          search={search}
          onSearch={setSearch}
          loading={loading}
          error={error}
          bookings={filteredBookings}
          selectedId={selected}
          onSelect={id => setSelected(prev => prev === id ? null : id)}
          labelFor={() => undefined}
          empty={<BookingsEmpty tab={activeFilter} search={search.trim()} t={t} />}
          nextCursor={nextCursor}
          onLoadMore={loadMore}
          loadingMore={loadingMore}
        />
      ) : (<>
      <div className="studio-feature-header" style={s.header}>
        <h1 style={s.title}>{t('nav_bookings')}</h1>
        <input
          type="search"
          placeholder={t('appt_search')}
          aria-label={t('appt_search')}
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={s.searchInput}
        />
        <div className="studio-booking-filter-row" style={s.filterRow}>
          <div className="studio-scroll-tabs" style={s.filters}>
            {STATUS_FILTERS.map(f => (
              <button
                key={f.value}
                onMouseDown={e => e.preventDefault()}
                onClick={() => selectFilter(f.value)}
                aria-pressed={activeFilter === f.value}
                style={{ ...s.filterBtn, ...(activeFilter === f.value ? s.filterActive(f.tone) : {}) }}
              >
                {f.label ?? t(f.tKey)}
                {tabCounts[f.value] ? <> <span style={s.tabCount}>{tabCounts[f.value]}</span></> : null}
              </button>
            ))}
          </div>
          <button onClick={toggleSort} style={s.sortBtn}>
            {sortDir === 'desc' ? '↓' : '↑'} {t(sortLabelKey(activeFilter, sortDir)).replace(/^[↓↑]\s*/, '')}
          </button>
        </div>
      </div>

      {activeFilter === COMPLETED_TAB && (
        <div className="studio-scroll-tabs studio-booking-subfilters" style={s.subFilterRow}>
          {COMPLETED_SUB_FILTERS.map(f => (
            <button
              key={f.value}
              onMouseDown={e => e.preventDefault()}
              onClick={() => { setCompletedSubFilter(f.value); setSelected(null); }}
              aria-pressed={completedSubFilter === f.value}
              style={{ ...s.subFilterBtn, ...(completedSubFilter === f.value ? s.subFilterActive : {}) }}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}

      <div className="studio-feature-body" style={s.body}>
        {loading && <SkeletonList />}
        {error && <StatePanel title={error} tone="error" compact />}
        {!loading && !error && filteredBookings.length === 0 && (
          <BookingsEmpty tab={activeFilter} search={search.trim()} t={t} />
        )}
        {!loading && filteredBookings.map(b => (
          <BookingRow
            key={b.id}
            booking={b}
            selected={selected === b.id}
            onSelect={() => setSelected(prev => prev === b.id ? null : b.id)}
          />
        ))}
        {nextCursor && !loading && (
          <button onClick={loadMore} disabled={loadingMore} style={s.loadMore}>
            {t(loadingMore ? 'loading' : 'load_more')}
          </button>
        )}
      </div>
      </>)}

      {selected && (
        <BookingDetailPanel
          booking={selectedBooking}
          entry={selectedSummary ? {
            bookingId: selectedSummary.id,
            clientName: selectedSummary.requester_name,
            artistId: selectedSummary.artist_id,
            artistName: selectedSummary.artist_name,
            sessionType: selectedSummary.session_type,
            placement: selectedSummary.body_location,
            chosenTime: selectedSummary.chosen_time,
            estimatedQuote: selectedSummary.estimated_quote,
            status: selectedSummary.status,
          } : undefined}
          allBookings={bookings}
          loading={detailLoading}
          onClose={() => setSelected(null)}
          onAccept={selectedBooking ? (stationId) => handleAccept(selectedBooking.id, stationId) : undefined}
          onReject={selectedBooking ? () => handleReject(selectedBooking.id) : undefined}
          onCancel={selectedBooking ? () => handleCancel(selectedBooking.id) : undefined}
          onComplete={selectedBooking ? () => handleComplete(selectedBooking.id, selectedBooking.estimated_quote ?? selectedBooking.final_price, selectedBooking.deposit_amount ?? null, selectedBooking.length_open ? selectedBooking.chosen_time : null, selectedBooking.open_until, selectedBooking) : undefined}
          onNoShow={selectedBooking ? () => handleNoShow(selectedBooking.id) : undefined}
          onSendLink={selectedBooking ? () => handleSendLink(selectedBooking.id) : undefined}
          onConfirm={selectedBooking ? () => handleConfirm(selectedBooking.id) : undefined}
          onReassign={selectedBooking ? () => openReassign(selectedBooking.id) : undefined}
          bookTimeArtists={studioArtists}
          depositsReady={stripeConnected}
          onBooked={async () => { setSelected(null); await load(true); }}
          actionLoading={actionLoading}
        />
      )}

    </div>
  );
}

function SkeletonList() {
  const widths = [120, 160, 100, 140, 110];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      {widths.map((w, i) => (
        <div key={i} className="skeleton studio-booking-row" style={{ ...s.row, cursor: 'default', pointerEvents: 'none' }}>
          <div style={{ ...s.dateBlock, gap: '0.3rem' }}>
            <div style={{ width: 24, height: 9, borderRadius: 3, background: 'var(--bg-chip)' }} />
            <div style={{ width: 28, height: 22, borderRadius: 4, background: 'var(--bg-chip)' }} />
            <div style={{ width: 32, height: 9, borderRadius: 3, background: 'var(--bg-chip)', opacity: 0.6 }} />
          </div>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <div style={{ width: w, height: 13, borderRadius: 4, background: 'var(--bg-chip)' }} />
            <div style={{ width: w * 0.6, height: 11, borderRadius: 4, background: 'var(--bg-chip)', opacity: 0.7 }} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.35rem' }}>
            <div style={{ width: 72, height: 22, borderRadius: 20, background: 'var(--bg-chip)' }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function BookingRow({ booking: b, selected, onSelect, labelOverride }) {
  const { t } = useLanguage();
  // "In progress" and "To finish" by the session's end time; "No-show" for one who didn't come.
  const displayStatus = displayStatusOf(b);
  const sc = statusColors(displayStatus);
  const dateStr = b.chosen_time || b.proposed_time_primary;
  const d = dateStr ? new Date(dateStr) : null;
  const month = d ? d.toLocaleDateString('en-AU', { month: 'short' }).toUpperCase() : null;
  const day   = d ? d.getDate() : null;
  const time  = d ? d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase() : null;
  const createdAt = b.created_at ? new Date(b.created_at) : null;
  const reqMonth = createdAt ? createdAt.toLocaleDateString('en-AU', { month: 'short' }).toUpperCase() : null;
  const reqDay   = createdAt ? createdAt.getDate() : null;

  const sessionParts = [
    piercingLabel(b.session_type),
    b.body_location || null,
    hasArtist(b.artist_id) ? b.artist_name : t('bdp_artist_unspecified'),
  ].filter(Boolean);

  const sourceLabel = unusualSourceLabel(b.source);
  const price = b.estimated_quote > 0 ? formatAmount(b.estimated_quote) : null;

  const edge = selected ? 'var(--border-strong)' : 'var(--border)';
  return (
    <div
      className="studio-booking-row"
      data-booking-id={b.id}
      role="button"
      tabIndex={0}
      aria-expanded={selected}
      onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(); } }}
      onClick={onSelect}
      style={{
        ...s.row,
        background: selected ? 'var(--bg-row-active)' : undefined,
        // Side by side, not borderColor: that would also repaint the status stripe on the
        // left whenever the row is selected or let go.
        borderTopColor: edge, borderRightColor: edge, borderBottomColor: edge,
        borderLeft: `4px solid ${sc.text}`,
      }}
    >
      {/* Date block */}
      <div className="studio-booking-date" style={s.dateBlock}>
        {d ? (
          <>
            <span style={s.dateMonth}>{month}</span>
            <span style={s.dateDay}>{day}</span>
            <span style={s.dateTime}>{time}</span>
          </>
        ) : createdAt ? (
          <>
            <span style={s.dateMonth}>{reqMonth}</span>
            <span style={s.dateDay}>{reqDay}</span>
            <span style={s.dateTime}>{t('appt_requested')}</span>
          </>
        ) : (
          <>
            <span style={s.dateMonth}>—</span>
            <span style={{ ...s.dateDay, fontSize: '0.72rem', color: 'var(--text-ghost)' }}>{t('tbd')}</span>
          </>
        )}
      </div>

      {/* Main content */}
      <div className="studio-booking-main" style={s.rowMain}>
        <div className="studio-booking-name" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
          <span style={s.clientName}>{b.requester_name}</span>
          {b.parent_booking_id && <span style={s.followUpTag}>{t('appt_followup')}</span>}
        </div>
        {sessionParts.length > 0 && (
          <span className="studio-booking-meta" style={s.rowMeta}>{sessionParts.join(' · ')}</span>
        )}
        {sourceLabel && (
          <div className="studio-booking-tags" style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.1rem' }}>
            <span style={{ ...s.sourceTag, background: 'var(--bg-chip)', color: 'var(--text-muted)', borderColor: 'var(--border)' }}>
              {sourceLabel}
            </span>
          </div>
        )}
      </div>

      {/* Right */}
      <div className="studio-booking-status" style={s.rowRight}>
        <span style={{ ...s.statusBadge, background: sc.bg, color: sc.text, border: `1px solid ${sc.border}` }}>
          {labelOverride ?? statusLabel(displayStatus)}
        </span>
        {price && <span style={s.priceText}>{price}</span>}
      </div>
    </div>
  );
}

const s = {
  page: {
    flex: 1, display: 'flex', flexDirection: 'column',
    overflow: 'hidden', position: 'relative',
  },
  header: {
    padding: '1.75rem 2rem 1.25rem',
    borderBottom: '1px solid var(--border-faint)',
    display: 'flex', flexDirection: 'column', gap: '1rem', flexShrink: 0,
  },
  title: {
    fontSize: '1.5rem', fontWeight: 700, color: 'var(--text)', letterSpacing: '-0.02em',
  },
  searchInput: {
    width: '100%', boxSizing: 'border-box',
    padding: '0.65rem 1rem', borderRadius: 10,
    border: '1px solid var(--border)',
    background: 'var(--bg-input)', color: 'var(--text)',
    fontSize: '0.95rem', outline: 'none',
  },
  filterRow: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem',
  },
  filters: {
    display: 'flex', gap: '0.4rem', flexWrap: 'wrap',
  },
  sortBtn: {
    padding: '0.45rem 0.9rem', borderRadius: 20,
    border: '1px solid var(--border-strong)',
    background: 'transparent', color: 'var(--text-dim)',
    fontSize: '0.85rem', fontWeight: 500, cursor: 'pointer',
    whiteSpace: 'nowrap', flexShrink: 0,
  },
  tabCount: { marginLeft: '0.15rem', fontWeight: 600, fontVariantNumeric: 'tabular-nums', opacity: 0.75 },
  filterBtn: {
    padding: '0.45rem 1rem', borderRadius: 20,
    border: '1px solid var(--border-strong)',
    background: 'transparent', color: 'var(--text-dim)',
    fontSize: '0.875rem', fontWeight: 500, cursor: 'pointer', whiteSpace: 'nowrap',
  },
  filterActive: tone => tone === 'neutral'
    ? { background: 'var(--accent)', border: '1px solid var(--accent)', color: 'var(--accent-contrast)', fontWeight: 700 }
    : { background: `var(--color-${tone}-surface)`, border: `1px solid var(--color-${tone}-border)`, color: `var(--color-${tone})`, fontWeight: 700 },
  subFilterRow: {
    display: 'flex', gap: '0.35rem', flexWrap: 'wrap',
    padding: '0.6rem 2rem',
    borderBottom: '1px solid var(--border-faint)',
    flexShrink: 0,
  },
  subFilterBtn: {
    padding: '0.35rem 0.85rem', borderRadius: 20,
    border: '1px solid var(--border)',
    background: 'transparent', color: 'var(--text-muted)',
    fontSize: '0.82rem', fontWeight: 500, cursor: 'pointer',
  },
  subFilterActive: {
    background: 'var(--bg-chip)', border: '1px solid var(--border-strong)', color: 'var(--text)', fontWeight: 700,
  },
  body: {
    flex: 1, overflowY: 'auto', padding: '1rem 2rem',
    display: 'flex', flexDirection: 'column', gap: '0.5rem',
  },
  msg: {
    fontSize: '0.875rem', color: 'var(--text-faint)', padding: '1rem 0',
  },
  loadMore: {
    alignSelf: 'center', marginTop: '0.5rem', marginBottom: '1rem',
    padding: '0.5rem 1.5rem', borderRadius: 20,
    border: '1px solid var(--border-strong)',
    background: 'transparent', color: 'var(--text-muted)',
    fontSize: '0.8rem', fontWeight: 500, cursor: 'pointer',
  },
  row: {
    display: 'flex', alignItems: 'center',
    padding: '1rem 1.1rem', borderRadius: 12,
    border: '1px solid var(--border)', background: 'var(--bg-card)',
    cursor: 'pointer', transition: 'background 0.12s, border-color 0.12s', gap: '0.85rem',
  },
  dateBlock: {
    display: 'flex', flexDirection: 'column', alignItems: 'center',
    flexShrink: 0, width: 54,
    borderRight: '1px solid var(--border)', paddingRight: '0.85rem',
  },
  dateMonth: {
    fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.06em',
    color: 'var(--color-info)', lineHeight: 1,
  },
  dateDay: {
    fontSize: '1.7rem', fontWeight: 700, color: 'var(--text)', lineHeight: 1.1,
  },
  dateTime: {
    fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '0.15rem', whiteSpace: 'nowrap',
  },
  rowMain: {
    display: 'flex', flexDirection: 'column', gap: '0.18rem', flex: 1, minWidth: 0,
  },
  clientName: {
    fontSize: '1.02rem', fontWeight: 700, color: 'var(--text)',
  },
  rowMeta: {
    fontSize: '0.875rem', color: 'var(--text-dim)',
  },
  sourceTag: {
    fontSize: '0.74rem', fontWeight: 600, letterSpacing: '0.02em',
    padding: '0.12rem 0.5rem', borderRadius: 6, border: '1px solid transparent',
  },
  followUpTag: {
    fontSize: '0.74rem', fontWeight: 600, letterSpacing: '0.02em',
    padding: '0.12rem 0.5rem', borderRadius: 6,
    background: 'var(--color-info-surface)', color: 'var(--color-info)',
  },
  rowRight: {
    display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.3rem', flexShrink: 0,
  },
  statusBadge: {
    fontSize: '0.8rem', fontWeight: 700, padding: '0.25rem 0.7rem',
    borderRadius: 20, whiteSpace: 'nowrap',
  },
  priceText: {
    fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)',
  },
  toast: {
    position: 'absolute', bottom: '1.5rem', left: '50%',
    transform: 'translateX(-50%)',
    background: '#1e2630', border: '1px solid rgba(76,201,138,0.3)',
    borderRadius: 10, padding: '0.6rem 1.1rem',
    display: 'flex', alignItems: 'center', gap: '0.5rem',
    fontSize: '0.85rem', fontWeight: 500, color: 'var(--text)',
    zIndex: 50, whiteSpace: 'nowrap',
    boxShadow: '0 4px 20px rgba(0,0,0,0.3)',
  },
  toastCheck: {
    color: '#4cc98a', fontWeight: 700, fontSize: '0.9rem',
  },
  modalOverlay: {
    position: 'absolute', inset: 0,
    background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(2px)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 60,
  },
  modal: {
    background: 'var(--bg-panel)', border: '1px solid var(--border)',
    borderRadius: 12, padding: '1.5rem', width: 340,
    display: 'flex', flexDirection: 'column', gap: '0.85rem',
  },
  modalTitle: {
    fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: 0,
  },
  modalSub: {
    fontSize: '0.8rem', color: 'var(--text-ghost)', lineHeight: 1.5, margin: 0,
  },
  modalLabel: {
    fontSize: '0.72rem', fontWeight: 600, textTransform: 'uppercase',
    letterSpacing: '0.06em', color: 'var(--text-ghost)',
  },
  modalSelect: {
    width: '100%', padding: '0.5rem 0.75rem', borderRadius: 8,
    border: '1px solid var(--border)', background: 'var(--bg-input)',
    color: 'var(--text)', fontSize: '0.875rem', outline: 'none',
  },
  modalInput: {
    width: '100%', boxSizing: 'border-box', padding: '0.5rem 0.75rem', borderRadius: 8,
    border: '1px solid var(--border)', background: 'var(--bg-input)',
    color: 'var(--text)', fontSize: '0.875rem', outline: 'none',
  },
  modalCheckRow: {
    display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer',
  },
  modalActions: {
    display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', marginTop: '0.25rem',
  },
  modalCancel: {
    padding: '0.45rem 1rem', borderRadius: 7,
    border: '1px solid var(--border-faint)', background: 'transparent',
    color: 'var(--text-muted)', fontSize: '0.82rem', fontWeight: 500, cursor: 'pointer',
  },
  modalConfirm: {
    padding: '0.45rem 1.1rem', borderRadius: 7,
    border: '1px solid rgba(76,201,138,0.35)', background: 'rgba(76,201,138,0.12)',
    color: '#4cc98a', fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer',
  },
  modalField: { display: 'flex', flexDirection: 'column', gap: '0.35rem' },
  modalHint: { fontSize: '0.75rem', color: 'var(--text-ghost)', margin: 0, lineHeight: 1.4 },
  modalCancelBtn: {
    flex: 1, padding: '0.5rem', borderRadius: 7,
    border: '1px solid var(--border-faint)', background: 'transparent',
    color: 'var(--text-muted)', fontSize: '0.82rem', fontWeight: 500, cursor: 'pointer',
  },
  modalSaveBtn: {
    flex: 2, padding: '0.5rem', borderRadius: 7,
    border: '1px solid var(--accent-tint-border)', background: 'var(--accent-tint)',
    color: 'var(--accent)', fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer',
  },
};

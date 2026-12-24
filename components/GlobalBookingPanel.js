'use client';

// A booking panel that can open over any dashboard page, e.g. from the sidebar's
// "Needs action" list. Open it with:
//   window.dispatchEvent(new CustomEvent(OPEN_BOOKING_EVENT, { detail: { id, summary } }))
// After a change it tells the page and the sidebar to reload.
import { useEffect, useState } from 'react';
import BookingDetailPanel from '@/components/BookingDetailPanel';
import CompleteBookingModal from '@/components/CompleteBookingModal';
import RejectBookingModal from '@/components/RejectBookingModal';
import SendSelectionLinkModal from '@/components/SendSelectionLinkModal';
import { getStudioArtists, getStripeStatus, getCancelPreview } from '@/lib/api';
import { fetchBooking, forgetBookings, loadBooking, startBookingPrefetch } from '@/lib/bookingCache';
import { bookingActions } from '@/lib/bookingActions';
import { canCollectDeposits } from '@/lib/deposits';
import { showError, showFeedback } from '@/lib/feedback';
import { useLanguage } from '@/lib/i18n';

export const OPEN_BOOKING_EVENT = 'vanta:open-booking';
export const ATTENTION_CHANGED_EVENT = 'vanta:attention-changed';

// finish: open straight on Mark as Complete (the "Record" buttons in Needs action).
// next: run the booking's next step as soon as it's loaded (Offer times, Confirm…), so a
// Needs action button is one tap.
export function openBookingPanel(id, summary = null, { finish = false, next = false } = {}) {
  window.dispatchEvent(new CustomEvent(OPEN_BOOKING_EVENT, { detail: { id, summary, finish, next } }));
}

export default function GlobalBookingPanel() {
  const { t } = useLanguage();
  const [booking, setBooking] = useState(null); // summary first, then the full booking
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [artists, setArtists] = useState([]);
  const [depositsReady, setDepositsReady] = useState(false);
  const [modal, setModal] = useState(null); // 'complete' | 'noShow' | 'reject' | 'cancel' | 'sendLink'
  // What cancelling does to the client's deposit, shown in the cancel dialog.
  const [cancelNotice, setCancelNotice] = useState(null);
  const [autoNext, setAutoNext] = useState(null); // { id, token } while the next step should run on load
  useEffect(() => {
    if (modal !== 'cancel' || !booking?.id) { setCancelNotice(null); return; }
    let live = true;
    getCancelPreview(booking.id).then(p => {
      if (!live || p.deposit !== 'refund') return;
      const money = n => `$${Number(n).toFixed(2).replace(/\.00$/, '')}`;
      const amount = money(p.refund_amount);
      // The studio cancelling: the whole refund is the studio's to cover, booking fee included.
      const covered = p.fee_covered > 0 ? ` It comes out of your Stripe balance, so you cover the ${money(p.fee_covered)} platform fee.` : '';
      setCancelNotice(p.paid_through_vanta
        ? (p.fee_absorbed
          ? `The client will be refunded their ${amount} deposit automatically. It comes out of your Stripe balance.`
          : `The client will be refunded everything they paid (${amount}, including the platform fee) automatically.${covered}`)
        : `The client paid their ${amount} deposit to you directly, so you’ll need to send it back. It will be listed under Refunds to send.`);
    }).catch(() => {});
    return () => { live = false; };
  }, [modal, booking?.id]);

  useEffect(() => {
    startBookingPrefetch();
    let cancel = () => {};
    function open(event) {
      const { id, summary, finish, next } = event.detail ?? {};
      if (!id) return;
      cancel();
      setModal(null);
      setAutoNext(next ? { id, token: Date.now() } : null);
      setBooking(summary ? { ...summary, id } : { id });
      setLoading(true);
      let loaded = false;
      cancel = loadBooking(id, {
        onBooking: (full, { cached }) => { loaded = true; setBooking(full); if (cached) setLoading(false); },
        onError: showError,
        onDone: () => { setLoading(false); if (finish && loaded) setModal('complete'); },
      });
    }
    window.addEventListener(OPEN_BOOKING_EVENT, open);
    getStudioArtists('approved').then(d => setArtists(d.artists ?? [])).catch(() => {});
    getStripeStatus().then(s => setDepositsReady(canCollectDeposits(s))).catch(() => {});
    return () => { cancel(); window.removeEventListener(OPEN_BOOKING_EVENT, open); };
  }, []);

  // Deposit buttons inside the panel report changes with these events.
  useEffect(() => {
    const changed = () => refresh(false);
    window.addEventListener('booking-deposit-cancelled', changed);
    window.addEventListener('booking-deposit-received', changed);
    return () => {
      window.removeEventListener('booking-deposit-cancelled', changed);
      window.removeEventListener('booking-deposit-received', changed);
    };
  });

  function notifyChanged() {
    window.dispatchEvent(new Event('booking-created')); // schedule and list views reload on this
    window.dispatchEvent(new Event(ATTENTION_CHANGED_EVENT));
  }

  async function refresh(close) {
    forgetBookings();
    notifyChanged();
    if (close) { setBooking(null); return; }
    if (booking?.id) fetchBooking(booking.id).then(setBooking).catch(() => {});
  }

  async function act(action, message, close = true) {
    setSaving(true);
    try {
      await action();
      setModal(null);
      if (message) showFeedback(message, 'success');
      await refresh(close);
    } catch (error) { showError(error); }
    finally { setSaving(false); }
  }

  if (!booking) return null;
  const id = booking.id;
  const full = loading ? null : booking;

  return (
    <div className="studio-global-panel" style={{ position: 'fixed', inset: 0, zIndex: 40, pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', inset: 0 }} className="studio-global-panel-inner">
        <BookingDetailPanel
          booking={full}
          entry={{
            bookingId: id,
            clientName: booking.requester_name,
            artistId: booking.artist_id,
            artistName: booking.artist_name,
            sessionType: booking.session_type,
            placement: booking.body_location,
            chosenTime: booking.chosen_time,
            estimatedQuote: booking.estimated_quote,
            status: booking.status,
          }}
          loading={loading}
          actionLoading={saving}
          onClose={() => setBooking(null)}
          onAccept={full ? stationId => act(() => bookingActions.accept(id, stationId), 'Booking accepted') : undefined}
          onConfirm={full ? () => act(() => bookingActions.confirm(id), 'Booking confirmed') : undefined}
          onReject={full ? () => setModal('reject') : undefined}
          onCancel={full ? () => setModal('cancel') : undefined}
          onComplete={full ? () => setModal('complete') : undefined}
          onNoShow={full ? () => setModal('noShow') : undefined}
          onSendLink={full ? () => setModal('sendLink') : undefined}
          bookTimeArtists={artists}
          depositsReady={depositsReady}
          autoNext={!loading && autoNext?.id === id ? autoNext.token : null}
          onBooked={() => refresh(true)}
        />
      </div>

      <div style={{ pointerEvents: 'auto' }}>
        {modal === 'complete' && (
          <CompleteBookingModal
            outcome="completed"
            bookingId={id}
            booking={booking}
            initialPrice={booking.estimated_quote ?? booking.final_price}
            depositAmount={booking.deposit_amount ?? null}
            saving={saving}
            openSince={booking.length_open ? booking.chosen_time : null}
            openUntil={booking.open_until}
            onConfirm={(finalPrice, paymentSplits, createFollowUp, durationMinutes, finish) => act(() => bookingActions.complete(id, { finalPrice, paymentSplits, createFollowUp, durationMinutes, finish }), createFollowUp ? 'Booking completed · follow-up session created' : 'Booking marked as complete')}
            onCancel={() => setModal(null)}
          />
        )}
        {modal === 'noShow' && (
          <CompleteBookingModal outcome="no_show" saving={saving} onConfirm={() => act(() => bookingActions.noShow(id), 'Booking marked as no show')} onCancel={() => setModal(null)} />
        )}
        {modal === 'reject' && (
          <RejectBookingModal saving={saving} onConfirm={reason => act(() => bookingActions.reject(id, reason), 'Booking rejected')} onCancel={() => setModal(null)} />
        )}
        {modal === 'cancel' && (
          <RejectBookingModal
            title={t('cancel_booking_title')} tip="first-cancel"
            placeholder="Reason for cancellation…"
            confirmLabel={t('cancel_booking_confirm')}
            notice={cancelNotice}
            saving={saving}
            onConfirm={reason => act(() => bookingActions.cancel(id, reason), 'Booking cancelled')}
            onCancel={() => setModal(null)}
          />
        )}
        {modal === 'sendLink' && full && (
          <SendSelectionLinkModal booking={full} artists={artists} stripeConnected={depositsReady} onClose={() => setModal(null)} onSent={() => { setModal(null); refresh(false); }} />
        )}
      </div>
    </div>
  );
}

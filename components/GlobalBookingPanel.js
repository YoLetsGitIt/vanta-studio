'use client';

// A booking panel that can open over any dashboard page, e.g. from the sidebar's
// "Needs action" list. Open it with:
//   window.dispatchEvent(new CustomEvent(OPEN_BOOKING_EVENT, { detail: { id, summary } }))
// After a change it tells the page and the sidebar to reload.
import { useEffect, useState } from 'react';
import BookingDetailPanel from '@/components/BookingDetailPanel';
import CompleteBookingModal from '@/components/CompleteBookingModal';
import RejectBookingModal from '@/components/RejectBookingModal';
import CancelBookingDialog from '@/components/CancelBookingDialog';
import SendSelectionLinkModal from '@/components/SendSelectionLinkModal';
import { getStudioArtists, getStripeStatus } from '@/lib/api';
import { fetchBooking, forgetBookings, loadBooking, prefetchFinishTypes, startBookingPrefetch } from '@/lib/bookingCache';
import { bookingActions } from '@/lib/bookingActions';
import { canCollectDeposits } from '@/lib/deposits';
import { showError, showFeedback } from '@/lib/feedback';
import { useLanguage } from '@/lib/i18n';

export const OPEN_BOOKING_EVENT = 'vanta:open-booking';
export const ATTENTION_CHANGED_EVENT = 'vanta:attention-changed';

// finish: open straight on Finish session (its buttons in Needs action and the pop-up). The
// dialog opens at once and loads the booking itself; the panel loads underneath it.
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
  const [autoNext, setAutoNext] = useState(null); // { id, token } while the next step should run on load

  useEffect(() => {
    startBookingPrefetch();
    let cancel = () => {};
    function open(event) {
      const { id, summary, finish, next } = event.detail ?? {};
      if (!id) return;
      cancel();
      // Finishing: the dialog straight away, not the panel first and the dialog after it.
      setModal(finish ? 'complete' : null);
      if (finish) prefetchFinishTypes(id);
      setAutoNext(next ? { id, token: Date.now() } : null);
      setBooking(summary ? { ...summary, id } : { id });
      setLoading(true);
      cancel = loadBooking(id, {
        onBooking: (full, { cached }) => { setBooking(full); if (cached) setLoading(false); },
        onError: showError,
        onDone: () => setLoading(false),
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
          autoNext={!loading && autoNext && autoNext.id === id ? autoNext.token : null}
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
          <CancelBookingDialog
            bookingId={id}
            booking={booking}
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

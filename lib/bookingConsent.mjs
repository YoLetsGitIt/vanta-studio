// Consent is per booking. Where a client's next booking stands on consent, for Studio's client
// list and client panel, decided the way the booking panel decides it:
//   null      nothing to show: no booking, or no form due yet (a booking is confirmed first;
//             walk-ins sign when they arrive), or an unfinished session from an earlier day
//   'signed'  a form was signed for this booking
//   'due'     not signed, and the session is today
//   'sent'    not signed, and a form link is out
//   'later'   not signed, nothing sent yet
// booking: { status, source, chosen_time, signed, sent_at }, as GET /studio/me/clients sends
// each client's consent_booking.
export function bookingConsentState(booking, now = new Date()) {
  if (!booking) return null;
  const walkIn = String(booking.source ?? '').trim().toLowerCase() === 'walkin';
  if (!walkIn && booking.status !== 'confirmed') return null;
  if (booking.signed) return 'signed';
  const time = booking.chosen_time ? new Date(booking.chosen_time) : null;
  if (time && time.toDateString() === now.toDateString()) return 'due';
  if (time && time < now) return null;
  return booking.sent_at ? 'sent' : 'later';
}

// The booking consent is shown for, from a client's bookings: the earliest not finished from
// the start of today (a session under way today before tomorrow's), as the server picks it.
export function consentBookingOf(bookings = [], now = new Date()) {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const finished = b => ['cancelled', 'deposit_expired', 'rejected', 'completed'].includes(b.status) || Boolean(b.outcome);
  return bookings
    .filter(b => b.chosen_time && new Date(b.chosen_time) >= startOfToday && !finished(b))
    .sort((a, b) => new Date(a.chosen_time) - new Date(b.chosen_time))[0] ?? null;
}

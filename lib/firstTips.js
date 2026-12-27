// Tips shown the first time a studio meets something, right where it happens. Each shows
// until it's dismissed, once per account (lib/guides: remembered on the account).
export const FIRST_TIPS = {
  'first-walkin': {
    title: 'Your first walk-in',
    body: 'A walk-in’s length isn’t known yet, so it grows on the schedule with the clock until the artist finishes. A piercer’s walk-in is always an hour. When they’re done, press Finish session to record how long it took, the price and the split.',
  },
  'first-cancel': {
    title: 'Before you cancel',
    body: 'When the studio cancels, the client gets their whole deposit back, and Vanta tells them by email. When a client cancels, your cancellation policy in Settings → Bookings & walk-ins decides whether they get their deposit back.',
    link: { href: '/dashboard/settings?tab=requests#cancelling', label: 'See your policy' },
  },
  'first-payout-lock': {
    title: 'Why payouts lock',
    body: 'An artist’s payout unlocks once every one of their finished sessions has its payment recorded, so nobody is paid for money the studio hasn’t seen. Record each session below and the payout opens.',
  },
};

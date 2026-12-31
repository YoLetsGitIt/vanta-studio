'use client';

// "What's new" in Vanta Studio: one entry per deploy that changes something studios can
// see, newest first. Add the entry in the same commit as the change you're releasing;
// scripts/release.mjs asks before publishing a release without one. Each studio account
// sees the entries it hasn't seen yet once, in a dialog after signing in; Help lists them all.
//   id       the release date (YYYY-MM-DD; add -2 for a second release that day). Never reuse one.
//   version  Vanta Studio's version for this release, shown as "Version 1.2 · 11 December 2026".
//            Next minor number for each release (1.1 → 1.2); next major for a big change (1.9 → 2.0).
//   items  what changed, in the studio's words: what they can now do, and where.
import { getSupabase } from '@/lib/supabase';
import { getViewAs } from '@/lib/viewAs';

export const RELEASES = [
  {
    id: '2026-12-31',
    version: '1.4',
    title: 'Walk-ins in one step, consent for each booking, Reports',
    items: [
      { title: 'Walk-in now', body: 'New booking and Walk-in now are at the top of the sidebar (on a phone, under More). Walk-in now starts an open-ended session in one step and shows a QR code so the client can sign the consent form on their phone.' },
      { title: 'Consent for each booking', body: 'A booking counts as signed only with a form signed for it. In Settings → Consent form, choose how it goes out: automatically when a booking is confirmed, by you, or in the studio. On the day, Sign here opens the form on your device.' },
      { title: 'To finish and Finish session', body: 'A session past its end time shows as To finish. Finish session takes the payment as buttons (Card, Cash, Transfer, Afterpay or Split) and shows what’s left to collect. Record payment uses the same step.' },
      { title: 'Reports', body: 'Reports replaces Analytics and Financial: one page for this week, last month or your own dates, with how each figure moved since last time.' },
      { title: 'Add artists yourself', body: 'Add an artist from the Artists page with their name, email and mobile. You can book them straight away; the profile becomes theirs when they sign up with that email. Artists join with your studio code or an email invite.' },
      { title: 'Search and Book again', body: 'One search box for clients and bookings: in the sidebar, the phone header or Ctrl/Cmd+K. Book again from a finished booking or a client.' },
      { title: 'Clients under 18', body: 'With Accept clients under 18 off (Settings → Consent form), your booking link and consent form tell under-18 clients you don’t book them.' },
      { title: 'New from a form', body: 'If a walk-in, booking or consent form gives allergies or an address that differ from a client’s record, the client panel shows them under New from a form. Apply or Ignore: nothing changes on its own.' },
      { title: 'Forms on a shared device', body: 'The consent and booking forms keep their own sign-in. Your Vanta Studio login is never used for a client’s form, and a client is signed out once they’ve sent it.' },
    ],
  },
  {
    id: '2026-12-24',
    version: '1.3',
    title: 'Change who did a session, pay for chosen dates',
    items: [
      { title: 'Change the artist on a finished session', body: 'Recorded the wrong artist? Open the booking, then More → Change artist. Their earnings and sales move with it. If the session is already in a payout, delete that payout in Finance first.' },
      { title: 'Artists can hand over bookings', body: 'An artist can hand an upcoming booking to another artist at your studio from the Vanta app. You’ll get a notification and can change it back in the booking panel.' },
      { title: 'Pay artists for chosen dates', body: 'When recording a payout, choose what it covers: everything owed, last week, last month or your own dates. Payout history shows which sessions each payout was for.' },
      { title: 'Aftercare sales', body: 'Finish session asks whether aftercare was sold (Sold, Not sold or Not recorded) and how much.' },
      { title: 'Japanese', body: 'Choose 日本語 in Settings → Language. Your booking link, forms and client emails also appear in Japanese for clients who use it.' },
    ],
  },
  {
    id: '2026-12-11',
    version: '1.2',
    title: 'Easier setup, simpler Settings',
    items: [
      { title: 'Set up step by step', body: 'The new Setup page ticks things off as you do them (details, hours, artists, bookings, payments, importing clients) and checks you’re ready to take bookings. New studios are walked through it when they first sign in.' },
      { title: 'Help, with a practice booking', body: 'Help in the sidebar has short guides that point at the real screens, and a practice booking you can take from request to payout on a computer. Nothing is saved and nobody is emailed.' },
      { title: 'Simpler Settings', body: 'Fewer tabs: Booking has your booking link, who confirms, appointment types, booking form and walk-ins; Policies has cancelling and moving bookings. Each part reads as one sentence until you press Change.' },
      { title: 'One next step on each booking', body: 'The booking panel shows the one thing to do next and why. Everything else is under More.' },
      { title: 'Needs action, sorted', body: 'Needs action is split into Reply to, Finish up and Money, so you can see what’s waiting at a glance.' },
      { title: 'Clearer names', body: '“Personal” bookings are now “Artist’s own”, “App” is “Vanta app”, and New appointment is New booking.' },
    ],
  },
  {
    id: '2026-12-10-2',
    version: '1.1',
    title: 'Your clients, in their language',
    items: [
      { title: 'Client pages in Korean and Chinese', body: 'Your booking link, walk-in form, consent form and availability page now appear in Korean or Chinese when that’s the client’s phone or computer language. What they send you stays as it is.' },
      { title: 'Client emails in their language, with Add to calendar', body: 'Booking confirmations, reminders and other client emails are written in the language the client booked in. Confirmations have an Add to calendar button.' },
      { title: 'Consent QR without an account', body: 'Clients can sign your consent form from the QR code as a guest, typing their email. Signing in is still an option.' },
      { title: 'See why a client cancelled', body: 'Clients can say why they’re cancelling. You’ll see it in the booking panel.' },
      { title: 'More placements on your booking form', body: 'Clients can choose as many placements as they need, not just three.' },
    ],
  },
  {
    id: '2026-12-10',
    version: '1.0',
    title: 'Phones, email and sending',
    items: [
      { title: 'Some tools are now for computers only', body: 'Importing clients, Marketing and the consent form builder need a bigger screen, so on a phone they ask you to open them on a computer. Everything else works on your phone as before, including sending a consent link.' },
      { title: 'Email addresses are checked the same way everywhere', body: 'Every form in Vanta Studio now spots a mistyped email, like jane@gmail, before it’s saved.' },
      { title: 'Sending from your own address uses Gmail', body: 'To send emails to clients from your own address, connect a Gmail or Google Workspace account in Marketing → Settings. Outlook is no longer offered.' },
    ],
  },
];

// The version studios are on: the newest release's.
export const STUDIO_VERSION = RELEASES[0]?.version ?? '';

const META_KEY = 'studio_whats_new_seen';
const localKey = user => `vanta-studio-whats-new:${user.id}`;

export function lastSeenRelease(user) {
  if (!user?.id) return null;
  const fromAccount = user.user_metadata?.[META_KEY];
  let fromBrowser = null;
  try { fromBrowser = localStorage.getItem(localKey(user)); } catch { /* private mode */ }
  return [fromAccount, fromBrowser].filter(Boolean).sort().pop() ?? null;
}

// Releases newer than what this account last saw (at most three).
export function unseenReleases(user) {
  const seen = lastSeenRelease(user);
  return RELEASES.filter(r => !seen || r.id > seen).slice(0, 3);
}

export function markReleasesSeen(user) {
  const latest = RELEASES[0]?.id;
  // Viewing as a studio: the signed-in account isn't theirs (see lib/guides).
  if (!latest || !user?.id || getViewAs()) return;
  try { localStorage.setItem(localKey(user), latest); } catch { /* private mode */ }
  if (user.user_metadata?.[META_KEY] >= latest) return;
  getSupabase().auth.updateUser({ data: { [META_KEY]: latest } }).catch(() => {});
}

export const formatReleaseDate = id => new Date(`${id.slice(0, 10)}T12:00:00`).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });

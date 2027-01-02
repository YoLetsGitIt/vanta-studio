// Studio setup: the checklist steps, the "ready to take bookings" check, and the link back
// into guided setup. The backend's GET /studio/me/onboarding returns `steps` (the owner's
// own ticks), `facts` (what the studio has really set up) and `detected` (facts per step).

export const SETUP_STEPS = [
  { id: 'profile', title: 'Studio details', href: '/dashboard/settings?tab=studio', action: 'Add your address', hint: 'Your address and logo, shown on your booking link.' },
  { id: 'hours', title: 'Opening hours', href: '/dashboard/setup/start?step=hours', action: 'Set opening hours', hint: 'The days and times clients can book.' },
  { id: 'artists', title: 'Artists', href: '/dashboard/setup/start?step=artists', action: 'Add artists', hint: 'Add them yourself, or share your studio code so they join from the Vanta app.' },
  { id: 'bookings', title: 'Bookings & consent', href: '/dashboard/setup/start?step=bookings', action: 'Set up bookings', hint: 'Booking types, who confirms times and your consent form.' },
  { id: 'payments', title: 'Payments', href: '/dashboard/setup/start?step=payments', action: 'Connect Stripe', optional: true, hint: 'Take card deposits and pay artists out.' },
  { id: 'import', title: 'Import clients', href: '/dashboard/import', action: 'Open importer', optional: true, hint: 'Bring clients across from Acuity, Jotform, Google Forms or a spreadsheet.' },
];

// 'auto' when Vanta can see it's set up; otherwise the owner's own tick (or 'pending').
export function stepStatus(state, id) {
  if (state?.detected?.[id]) return 'auto';
  return state?.steps?.[id] || 'pending';
}

export const isStepDone = (state, id) => ['auto', 'complete', 'skipped'].includes(stepStatus(state, id));

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// What stops clients booking (blockers) or makes things go wrong later (warnings), each with
// a fix. Only from real records: nothing here is inferred from defaults.
export function readinessIssues(facts) {
  if (!facts) return [];
  const issues = [];
  if (!facts.hours_saved) {
    issues.push({ id: 'hours', level: 'blocker', title: 'Opening hours aren’t set', body: 'Clients can’t see any times until you add the days and hours you’re open.', fix: 'Set opening hours', href: '/dashboard/setup/start?step=hours' });
  } else if (facts.open_days === 0) {
    issues.push({ id: 'hours', level: 'blocker', title: 'Your studio is closed every day', body: 'Every day is marked closed, so clients can’t find a time.', fix: 'Change opening hours', href: '/dashboard/setup/start?step=hours' });
  }
  if (facts.approved_artists === 0) {
    issues.push({ id: 'artists', level: 'blocker', title: 'No artists yet', body: 'Clients book with an artist. Add your artists, or share your studio code so they join from the Vanta app.', fix: 'Add artists', href: '/dashboard/setup/start?step=artists' });
  } else if (facts.accepting_artists === 0) {
    issues.push({ id: 'artists', level: 'blocker', title: 'No artist is taking bookings', body: 'Every artist has bookings turned off, so there’s no one for clients to book.', fix: 'Open Artists', href: '/dashboard/artists' });
  }
  if (facts.pending_artists > 0) {
    issues.push({ id: 'pending', level: 'warning', title: `${plural(facts.pending_artists, 'artist')} waiting for you`, body: 'They asked to join your studio. Approve them so clients can book them.', fix: 'Review requests', href: '/dashboard/artists' });
  }
  if (facts.artists_without_hours > 0) {
    issues.push({ id: 'artist-hours', level: 'warning', title: `${plural(facts.artists_without_hours, 'artist')} without working hours`, body: 'Set their working hours on their Artists page, or ask them to add them in the Vanta app, so clients can see when they’re free.', fix: 'Open Artists', href: '/dashboard/artists' });
  }
  if (facts.deposits_set && !facts.stripe_connected) {
    issues.push({ id: 'stripe', level: 'warning', title: 'Deposits are set, but Stripe isn’t connected', body: 'Card deposits need a connected Stripe account.', fix: 'Connect Stripe', href: '/dashboard/setup/start?step=payments' });
  }
  if (facts.consent_forms === 0) {
    issues.push({ id: 'consent', level: 'warning', title: 'No consent form', body: 'Clients won’t be asked to sign a consent form before their booking.', fix: 'Build a consent form', href: '/dashboard/settings?tab=consent' });
  }
  return issues;
}

// Guided setup sends people to Settings, Artists or the importer and back. The way back is
// remembered for this tab only, and shown as a "Back to setup" button on other pages.
const RETURN_KEY = 'vanta-setup-return';

export function rememberSetupReturn(href) {
  try { sessionStorage.setItem(RETURN_KEY, href); } catch { /* private mode */ }
}

export function setupReturn() {
  try { return sessionStorage.getItem(RETURN_KEY) || ''; } catch { return ''; }
}

export function clearSetupReturn() {
  try { sessionStorage.removeItem(RETURN_KEY); } catch { /* private mode */ }
}

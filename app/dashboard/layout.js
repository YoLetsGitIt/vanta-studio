'use client';

import { MOBILE_MEDIA } from '@/lib/responsive';

import { useEffect, useRef, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { getSupabase } from '@/lib/supabase';
import { getStudioSession, getViewAs, endViewAs, ADMIN_URL } from '@/lib/viewAs';
import { getMyStudioAccount, getStudioArtists, getStudioOnboarding, startBillingCheckout, openBillingPortal } from '@/lib/api';
import { initTheme } from '@/lib/theme';
import { guardStaffPage } from '@/lib/frameGuard';
import { useLanguage, LanguageProvider } from '@/lib/i18n';
import NewAppointmentPanel from '@/components/NewAppointmentPanel';
import FeedbackHost from '@/components/FeedbackHost';
import UpdateNotice from '@/components/UpdateNotice';
import Dialog from '@/components/ui/Dialog';
import { registerServiceWorker } from '@/lib/push';
import { useHideHeaderOnScroll } from '@/lib/useHideHeaderOnScroll';
import SidebarCalendar from '@/components/SidebarCalendar';
import SidebarNeedsAction from '@/components/SidebarNeedsAction';
import DeskActions from '@/components/DeskActions';
import GlobalSearch, { SearchTrigger, openSearch } from '@/components/GlobalSearch';
import GuideRunner from '@/components/GuideRunner';
import PracticeCoach from '@/components/PracticeCoach';
import { installPracticeFetch } from '@/lib/practice';
import GlobalBookingPanel from '@/components/GlobalBookingPanel';
import SpaceAccent from '@/components/SpaceAccent';
import { ScheduleBootSkeleton } from '@/components/ScheduleSkeleton';
import { syncAccountTheme } from '@/lib/accountTheme';
import { guideSeen, markGuideSeen } from '@/lib/guides';
import { SETUP_STEPS, isStepDone, setupReturn, clearSetupReturn } from '@/lib/studioSetup';
import setupStyles from '@/components/StudioSetup.module.css';
import WhatsNew from '@/components/WhatsNew';
import PaymentsToRecordPrompt from '@/components/PaymentsToRecordPrompt';
import { setPaymentRecording as sharePaymentRecording } from '@/lib/paymentsToRecord.mjs';
import { unseenReleases, markReleasesSeen, STUDIO_VERSION } from '@/lib/whatsNew';

const NAV = [
  { href: '/dashboard/schedule',     tKey: 'nav_schedule',  icon: GridCalIcon },
  { href: '/dashboard/artists',      tKey: 'nav_artists',   icon: UsersIcon },
  { href: '/dashboard/clients',      tKey: 'nav_clients',   icon: PersonIcon },
  { href: '/dashboard/appointments', tKey: 'nav_bookings',  icon: CalendarIcon },
  { href: '/dashboard/marketing',    tKey: 'nav_marketing', icon: MegaphoneIcon },
  { href: '/dashboard/reports',      tKey: 'nav_reports',   icon: ChartIcon, also: ['/dashboard/financial', '/dashboard/analytics'] },
];
// A nav item is current on its own page and on any old address that now opens it.
const isCurrent = (pathname, item) => pathname.startsWith(item.href) || (item.also ?? []).some(h => pathname.startsWith(h));

const MOBILE_NAV = [NAV[0], NAV[3], NAV[2]];
const HELP_NAV = { href: '/dashboard/help', tKey: 'nav_help', icon: HelpIcon };
const MORE_NAV = [NAV[1], NAV[4], NAV[5], HELP_NAV, { href: '/dashboard/settings', tKey: 'settings', icon: GearIcon }];

const TOUR_STEPS = [
  {
    title: 'Take a two-minute tour?',
    body: 'See where bookings, artists, clients, money and settings live in Vanta Studio. You can take it again any time from Help.',
    action: 'Start tour',
  },
  ...NAV.map(({ href, tKey }, index) => ({
    title: ['Studio schedule', 'Your artists', 'Client records', 'Bookings', 'Marketing', 'Reports'][index],
    body: [
      'See every artist, station, and booking in one calendar—without double-booking a chair. The sidebar shows the month and everything that needs action.',
      'Add artists or invite them with your studio code, manage availability, review their performance, and record payouts.',
      'Keep client details, consent status, preferences, and booking history together.',
      'Review incoming requests, confirm bookings, and keep deposits and follow-ups on track.',
      'Email clients who have agreed to hear from you: fill cancelled slots, send offers, and run campaigns.',
      'Bookings, clients, money and payouts in one place, each compared with last time. Money stays locked on a shared screen.',
    ][index],
    target: 'nav', targetIndex: index, href, tKey,
  })),
  { title: 'Settings: Studio', body: 'Set your studio name, address, hours, branding, and the details clients see first.', target: 'settings', settingsTab: 'studio', href: '/dashboard/settings?tab=studio' },
  { title: 'Settings: Bookings & walk-ins', body: 'Choose who confirms booking times and your cancelling rules, build your booking and walk-in forms, and share your booking link, website widget and walk-in QR code. Consent forms and communication have their own sections.', target: 'settings', settingsTab: 'requests', href: '/dashboard/settings?tab=requests' },
  { title: 'Settings: Payments', body: 'Connect Stripe, choose how payments are handled, and control payouts across your studio.', target: 'settings', settingsTab: 'payments', href: '/dashboard/settings?tab=payments' },
  { title: 'Settings: Account', body: 'Manage your subscription, billing details, and the account preferences that keep your studio running.', target: 'settings', settingsTab: 'account', href: '/dashboard/settings?tab=account' },
];

// Mirrors the backend's subscriptionInactive() (internal/handlers/studio.go) exactly —
// subscription_status is kept live by Stripe's customer.subscription.updated/deleted
// webhooks, so this checks that directly rather than comparing trial_ends_at to now.
// No reminder is shown ahead of time; this only ever renders once the dashboard is
// actually locked.
function subscriptionInactive(studio) {
  if (studio?.billing_exempt) return false;
  return studio?.subscription_status !== 'trialing' && studio?.subscription_status !== 'active';
}

// These are deliberately customer-friendly descriptions of Stripe's subscription
// states. The raw subscription status remains the source of truth; we don't expose
// provider error details such as card-decline codes in the dashboard.
const BILLING_ISSUES = {
  past_due: {
    heading: 'Your latest payment failed',
    message: 'Update your payment method to restore access to your dashboard.',
    action: 'Update payment method',
    recovery: 'portal',
  },
  unpaid: {
    heading: 'Your subscription payment is overdue',
    message: 'Stripe was unable to collect payment. Update your payment method to restore access.',
    action: 'Update payment method',
    recovery: 'portal',
  },
  incomplete: {
    heading: 'Your billing setup is incomplete',
    message: 'Add a payment method to finish setting up your subscription and continue using your dashboard.',
    action: 'Finish billing setup',
    recovery: 'checkout',
  },
  incomplete_expired: {
    heading: 'Your billing setup expired',
    message: 'Your initial billing setup was not completed in time. Start it again to restore access.',
    action: 'Restart billing setup',
    recovery: 'checkout',
  },
  canceled: {
    heading: 'Your subscription has ended',
    message: 'Start a new subscription to regain access to your dashboard.',
    action: 'Restart subscription',
    recovery: 'checkout',
  },
  paused: {
    heading: 'Your subscription is paused',
    message: 'Update your billing to restore access to your dashboard.',
    action: 'Update billing',
    recovery: 'portal',
  },
};

function getBillingIssue(subscriptionStatus) {
  return BILLING_ISSUES[subscriptionStatus] ?? {
    heading: "There's an issue with your billing",
    message: 'Your subscription needs attention before you can keep using your dashboard.',
    action: 'Update billing',
    recovery: 'checkout',
  };
}

export default function DashboardLayout({ children }) {
  return (
    <LanguageProvider>
      <FeedbackHost />
      <UpdateNotice />
      <DashboardShell>{children}</DashboardShell>
    </LanguageProvider>
  );
}

function DashboardShell({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  const { t } = useLanguage();
  const [user, setUser] = useState(null);
  const [studioName, setStudioName] = useState('');
  const [studioId, setStudioId] = useState('');
  const [paymentRecording, setPaymentRecording] = useState(null);
  const [studioLogo, setStudioLogo] = useState('');
  const [billingBlocked, setBillingBlocked] = useState(false);
  // Signed up to take over a studio its artists added: waiting for Vanta to confirm.
  const [awaitingReview, setAwaitingReview] = useState(false);
  const [subscriptionStatus, setSubscriptionStatus] = useState('');
  const [ready, setReady] = useState(false);
  const [viewAs, setViewAs] = useState(null);
  const [appointmentPanelOpen, setAppointmentPanelOpen] = useState(false);
  const [appointmentSlot, setAppointmentSlot] = useState(null);
  const [tourStep, setTourStep] = useState(null);
  const [setupState, setSetupState] = useState(null);
  const [setupBack, setSetupBack] = useState('');
  const [whatsNew, setWhatsNew] = useState(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [fullNavigation, setFullNavigation] = useState(false);
  const [pendingArtists, setPendingArtists] = useState(0);

  // How many artists are waiting for approval, shown on the Artists tab. Checked on each
  // page change and when the window regains focus; the Artists page reports changes itself.
  useEffect(() => {
    if (!ready) return undefined;
    let live = true;
    const check = () => getStudioArtists('pending').then(d => { if (live) setPendingArtists((d.artists ?? []).length); }).catch(() => {});
    const reported = event => setPendingArtists(event.detail);
    check();
    window.addEventListener('focus', check);
    window.addEventListener('vanta:pending-artists', reported);
    return () => { live = false; window.removeEventListener('focus', check); window.removeEventListener('vanta:pending-artists', reported); };
  }, [ready, pathname]);
  const pendingFor = href => (href === '/dashboard/artists' ? pendingArtists : 0);
  const navLabel = (href, text) => (pendingFor(href) > 0 ? `${text}, ${pendingFor(href)} pending` : undefined);

  useEffect(() => {
    const openNavigation = () => { setFullNavigation(true); setMoreOpen(true); };
    window.addEventListener('vanta:open-navigation', openNavigation);
    return () => window.removeEventListener('vanta:open-navigation', openNavigation);
  }, []);

  useEffect(() => { setMoreOpen(false); }, [pathname]);
  // Lets the studio be added to the Home Screen and receive booking notifications.
  useEffect(() => { registerServiceWorker(); }, []);
  useEffect(() => { guardStaffPage(); }, []);
  const shellRef = useRef(null);
  const headerRef = useRef(null);
  const mainRef = useRef(null);
  useHideHeaderOnScroll(shellRef, headerRef, mainRef, ready && !billingBlocked);
  // A new page always starts with the top bar showing.
  useEffect(() => { shellRef.current?.removeAttribute('data-header-hidden'); }, [pathname]);
  useEffect(() => {
    const media = window.matchMedia(MOBILE_MEDIA);
    const closeOnDesktop = () => { if (!media.matches) setMoreOpen(false); };
    media.addEventListener('change', closeOnDesktop);
    return () => media.removeEventListener('change', closeOnDesktop);
  }, []);
  const initializedRef = useRef(false);

  useEffect(() => {
    function openAppointment(event) {
      setAppointmentSlot(event.detail?.slot ?? null);
      setAppointmentPanelOpen(true);
    }
    window.addEventListener('vanta:open-new-appointment', openAppointment);
    return () => window.removeEventListener('vanta:open-new-appointment', openAppointment);
  }, []);

  useEffect(() => { initTheme(); installPracticeFetch(); }, []);

  // "Back to setup" while a guided-setup trip to Settings, Artists or the importer is open.
  useEffect(() => {
    setSetupBack(pathname.startsWith('/dashboard/setup') ? '' : setupReturn());
    if (pathname.startsWith('/dashboard/setup')) getStudioOnboarding().then(setSetupState).catch(() => {});
  }, [pathname]);

  useEffect(() => {
    const settingsTab = TOUR_STEPS[tourStep]?.settingsTab;
    if (settingsTab) document.body.dataset.vantaTourSettingsTab = settingsTab;
    else delete document.body.dataset.vantaTourSettingsTab;
    if (tourStep !== null) document.body.dataset.vantaTourActive = 'true';
    else delete document.body.dataset.vantaTourActive;
    return () => {
      delete document.body.dataset.vantaTourSettingsTab;
      delete document.body.dataset.vantaTourActive;
    };
  }, [tourStep]);

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    async function init() {
      const { data: { session } } = await getStudioSession();
      const view = session?.viewAs ? getViewAs() : null;
      // Full page loads: the auth pages may come from a different build, and a
      // client-side hop between builds fails and lands on the raw /signin.txt.
      if (!session) { window.location.replace('/signin'); return; }
      setUser(session.user);
      syncAccountTheme(session.user);
      setViewAs(view);

      let studioAccount;
      try {
        studioAccount = await getMyStudioAccount();
      } catch {
        if (view) { endViewAs(); window.location.replace(ADMIN_URL); return; }
        await getSupabase().auth.signOut();
        window.location.replace('/signin');
        return;
      }

      setStudioName(studioAccount.studio?.name ?? '');
      if (studioAccount.status === 'review') {
        setAwaitingReview(true);
        setReady(true);
        return;
      }
      setStudioId(studioAccount.studio_id ?? studioAccount.studio?.id ?? '');
      setPaymentRecording(studioAccount.studio?.payment_recording_requirement ?? null);
      sharePaymentRecording(studioAccount.studio?.payment_recording_requirement ?? null);
      setStudioLogo(studioAccount.studio?.logo_url ?? '');
      setSubscriptionStatus(studioAccount.studio?.subscription_status ?? '');

      // The founder sees an unpaid studio's dashboard as it is, without the billing wall.
      setBillingBlocked(!view && subscriptionInactive(studioAccount.studio));
      if (view) { setReady(true); return; }
      // The tour shows once ever (lib/guides), or when asked for with ?tour=1.
      const requestedByRoute = new URLSearchParams(window.location.search).get('tour') === '1';
      if (requestedByRoute) window.history.replaceState({}, '', '/dashboard/schedule');
      const seen = guideSeen(session.user, 'tour');
      // What's new: a brand-new account starts from today's release (it's all new to them);
      // everyone else sees the releases since they last looked, once.
      if (!seen) markReleasesSeen(session.user);
      else if (!requestedByRoute) {
        const fresh = unseenReleases(session.user);
        if (fresh.length) setWhatsNew(fresh);
      }
      const onboarding = await getStudioOnboarding().catch(() => null);
      setSetupState(onboarding);
      // A studio that isn't set up yet starts in guided setup, never in a tour of empty
      // pages. The tour is offered once there's something to see: at the end of guided
      // setup, from Help, and (once) on the first visit after setup is finished.
      // Someone joining a studio that's already set up is offered it straight away.
      if (requestedByRoute) {
        setTourStep(0);
        markGuideSeen(session.user, 'tour');
        setReady(true);
        return;
      }
      // Setup progress unknown (it didn't load): offer the tour as before.
      const known = Boolean(onboarding?.facts || onboarding?.steps);
      const setupFinished = !known || onboarding.dismissed || SETUP_STEPS.filter(step => !step.optional).every(step => isStepDone(onboarding, step.id));
      if (!seen && !setupFinished) {
        if (!guideSeen(session.user, 'setup')) {
          markGuideSeen(session.user, 'setup');
          if (!window.location.pathname.startsWith('/dashboard/setup')) router.replace('/dashboard/setup/start');
        }
        setReady(true);
        return;
      }
      if (!seen) setTourStep(0);
      // Showing it counts as seen; a record only in this browser is copied to the account.
      markGuideSeen(session.user, 'tour');
      setReady(true);
    }
    init();
  }, [router]);

  async function handleSignOut() {
    if (getViewAs()) { endViewAs(); window.location.replace(ADMIN_URL); return; }
    await getSupabase().auth.signOut();
    window.location.replace('/signin');
  }

  if (!ready) {
    // A phone gets the app's own top bar and tabs straight away (and on the schedule, its
    // shape) rather than an empty screen; a computer keeps the quiet dot.
    const onSchedule = pathname.startsWith('/dashboard/schedule');
    return (
      <div className="studio-dashboard-shell studio-boot" style={s.shell} aria-busy="true">
        <header className="studio-mobile-header">
          <span style={s.logo} className="studio-brand"><SpaceAccent /><span style={s.logoMark}>vanta</span><span style={s.logoSub}>studio</span></span>
          <span className="skeleton studio-boot-new" aria-hidden="true" />
        </header>
        <div className="studio-boot-body">
          {onSchedule && <div className="studio-boot-phone"><ScheduleBootSkeleton /></div>}
          <div className={`studio-boot-dot${onSchedule ? ' studio-boot-desktop' : ''}`} style={s.loadingWrap}><div style={s.loadingDot} /></div>
        </div>
        <nav className="studio-mobile-nav" aria-hidden="true">
          {MOBILE_NAV.map(({ href, tKey, icon: Icon }) => (
            <span key={href} className="studio-boot-tab" data-current={pathname.startsWith(href) || undefined}><Icon size={20} /><span suppressHydrationWarning>{t(tKey)}</span></span>
          ))}
          {/* The page is built in English; the labels may be in the studio's language here. */}
          <span className="studio-boot-tab"><span aria-hidden="true" className="studio-more-icon">•••</span><span suppressHydrationWarning>{t('nav_more')}</span></span>
        </nav>
      </div>
    );
  }

  if (awaitingReview) {
    return <ReviewWaitingBlock studioName={studioName} onSignOut={handleSignOut} />;
  }

  if (billingBlocked) {
    return <BillingInactiveBlock studioName={studioName} subscriptionStatus={subscriptionStatus} onSignOut={handleSignOut} />;
  }

  const displayName = studioName || 'Studio';
  const setupDone = setupState ? SETUP_STEPS.filter(step => isStepDone(setupState, step.id)).length : 0;
  const setupLeft = setupState && !setupState.dismissed ? SETUP_STEPS.length - setupDone : 0;

  function finishTour() {
    if (user) markGuideSeen(user, 'tour');
    setTourStep(null);
  }

  function moveTour(nextStep) {
    const next = TOUR_STEPS[nextStep];
    if (next?.href) router.push(next.href);
    setTourStep(nextStep);
  }

  return (
    <>
    {viewAs && (
      <div role="status" className="studio-view-as" style={s.viewAs}>
        <span style={s.viewAsText}>Viewing as <strong>{viewAs.studioName || displayName}</strong> · changes save to their studio</span>
        <button type="button" onClick={handleSignOut} style={s.viewAsExit}>Exit</button>
      </div>
    )}
    <div ref={shellRef} className="studio-dashboard-shell" data-view-as={viewAs ? '' : undefined} style={s.shell}>
      <header ref={headerRef} className="studio-mobile-header">
        <span className="studio-brand-row">
          <Link href="/dashboard/schedule" aria-label="Vanta Studio home" style={s.logo} className="studio-brand">
            <SpaceAccent />
            <span style={s.logoMark}>vanta</span><span style={s.logoSub}>studio</span>
          </Link>
          {STUDIO_VERSION && <Link href="/dashboard/whats-new" className="studio-version-link" aria-label={`Vanta Studio ${STUDIO_VERSION}: what’s new`} title="What’s new">{STUDIO_VERSION}</Link>}
        </span>
        <span className="studio-mobile-header-actions">
          <button type="button" className="studio-mobile-search" aria-label="Search clients and bookings" onClick={openSearch}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          </button>
          <button type="button" data-guide="new-appointment" className="studio-button studio-button--sm studio-mobile-new" aria-label={t('new_appointment')} onClick={() => { setAppointmentSlot(null); setAppointmentPanelOpen(true); }}>
            <PlusIcon />{t('new_short')}
          </button>
        </span>
      </header>
      <GlobalSearch />
      <style>{TOUR_HIGHLIGHT_CSS}</style>
      <div className="studio-dashboard-body" style={s.body}>
        <aside className="studio-dashboard-sidebar" style={s.sidebar}>
          <div className="studio-dashboard-sidebar-top" style={s.sidebarTop}>
            <span className="studio-brand-row">
              <Link href="/dashboard/schedule" style={s.logo} className="studio-brand">
                <SpaceAccent />
                <span style={s.logoMark}>vanta</span>
                <span style={s.logoSub}>studio</span>
              </Link>
              {STUDIO_VERSION && <Link href="/dashboard/whats-new" className="studio-version-link" aria-label={`Vanta Studio ${STUDIO_VERSION}: what’s new`} title="What’s new">{STUDIO_VERSION}</Link>}
            </span>
          </div>

          <div className="studio-dashboard-sidebar-middle" style={s.sidebarMiddle}>
            <SearchTrigger />
            <DeskActions />
            <SidebarCalendar />
            <SidebarNeedsAction paymentRecording={paymentRecording} />
          </div>

          <div className="studio-dashboard-sidebar-bottom" style={s.sidebarBottom}>
            {setupLeft > 0 && (
              <Link href="/dashboard/setup" className="studio-setup-nudge" aria-current={pathname.startsWith('/dashboard/setup') ? 'page' : undefined}>
                <span className="studio-setup-nudge-text"><strong>Finish setup</strong><span>{setupDone} of {SETUP_STEPS.length} done</span></span>
                <span className="studio-setup-nudge-bar" aria-hidden="true"><span style={{ width: `${(setupDone / SETUP_STEPS.length) * 100}%` }} /></span>
              </Link>
            )}
            <nav className="studio-dashboard-navigation" aria-label="Studio navigation" style={s.nav}>
              {NAV.map((item, index) => {
                const { href, tKey, icon: Icon } = item;
                const active = isCurrent(pathname, item);
                const highlighted = TOUR_STEPS[tourStep]?.target === 'nav' && TOUR_STEPS[tourStep]?.targetIndex === index;
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-current={active ? "page" : undefined}
                    aria-label={navLabel(href, t(tKey))}
                    style={{
                      ...s.navItem,
                      ...(active ? s.navActive : {}),
                      ...(highlighted ? s.tourHighlight : {}),
                      color: active ? 'var(--accent)' : 'var(--text-muted)',
                    }}
                  >
                    <Icon size={16} />
                    <span style={{ fontWeight: active ? 600 : 400 }}>{t(tKey)}</span>
                    {pendingFor(href) > 0 && <span aria-hidden="true" style={s.navCount}>{pendingFor(href)}</span>}
                  </Link>
                );
              })}
              <Link
                href={HELP_NAV.href}
                aria-current={pathname.startsWith(HELP_NAV.href) ? 'page' : undefined}
                style={{ ...s.navItem, ...(pathname.startsWith(HELP_NAV.href) ? s.navActive : {}), color: pathname.startsWith(HELP_NAV.href) ? 'var(--accent)' : 'var(--text-muted)' }}
              >
                <HelpIcon size={16} />
                <span style={{ fontWeight: pathname.startsWith(HELP_NAV.href) ? 600 : 400 }}>{t('nav_help')}</span>
              </Link>
            </nav>
            <Link
              href="/dashboard/settings"
              aria-current={pathname.startsWith('/dashboard/settings') ? 'page' : undefined}
              aria-label={`${displayName} settings`}
              title={user?.email ? `${displayName} · ${user.email}` : displayName}
              className="studio-sidebar-account"
              style={{
                ...s.userRow,
                ...(pathname.startsWith('/dashboard/settings') ? s.navActive : {}),
                ...(TOUR_STEPS[tourStep]?.target === 'settings' && !TOUR_STEPS[tourStep]?.settingsTab ? s.tourHighlight : {}),
              }}
            >
              {studioLogo
                ? <img src={studioLogo} alt="" style={s.avatarImg} />
                : <span style={s.avatar} aria-hidden="true">{displayName[0].toUpperCase()}</span>}
              <span style={s.userText}>
                <span style={s.userName}>{displayName}</span>
                <span style={s.userSub}>{t('settings')}</span>
              </span>
            </Link>
          </div>
        </aside>

        <main ref={mainRef} className="studio-dashboard-main" style={s.main}>{children}</main>
      </div>

      <nav className="studio-mobile-nav" aria-label="Mobile studio navigation">
        {MOBILE_NAV.map(({ href, tKey, icon: Icon }) => (
          <Link key={href} href={href} aria-current={pathname.startsWith(href) ? 'page' : undefined}>
            <Icon size={20} /><span>{t(tKey)}</span>
          </Link>
        ))}
        <button type="button" aria-haspopup="dialog" aria-expanded={moreOpen} className={MORE_NAV.some(item => isCurrent(pathname, item)) || pathname.startsWith('/dashboard/import') ? 'is-active' : ''} onClick={() => { setFullNavigation(false); setMoreOpen(true); }}>
          <span aria-hidden="true" className="studio-more-icon">•••</span><span>{t('nav_more')}</span>
        </button>
      </nav>
      {moreOpen && (
        <Dialog title={t('nav_more')} onClose={() => setMoreOpen(false)} footer={<button type="button" className="studio-button studio-button--secondary" onClick={() => setMoreOpen(false)}>{t('close')}</button>}>
          <p className="studio-mobile-studio-name">{displayName}</p>
          <DeskActions compact onDone={() => setMoreOpen(false)} />
          <div className="studio-mobile-needs-action"><SidebarNeedsAction paymentRecording={paymentRecording} onNavigate={() => setMoreOpen(false)} /></div>
          {setupLeft > 0 && <Link href="/dashboard/setup" className="studio-setup-nudge" onClick={() => setMoreOpen(false)}><span className="studio-setup-nudge-text"><strong>Finish setup</strong><span>{setupDone} of {SETUP_STEPS.length} done</span></span></Link>}
          <nav className="studio-mobile-menu" aria-label="More studio navigation">
            {(fullNavigation ? [...NAV, MORE_NAV.find(item => item.href === '/dashboard/settings')] : MORE_NAV).map(item => { const { href, tKey, icon: Icon } = item; return (
              <Link key={href} href={href} onClick={() => setMoreOpen(false)} aria-current={isCurrent(pathname, item) ? 'page' : undefined} aria-label={navLabel(href, t(tKey))}><Icon size={20} />{t(tKey)}{pendingFor(href) > 0 && <span aria-hidden="true" style={s.navCount}>{pendingFor(href)}</span>}</Link>
            ); })}
          </nav>
        </Dialog>
      )}

      <NewAppointmentPanel
        open={appointmentPanelOpen}
        studioId={studioId}
        initialSlot={appointmentSlot}
        onClose={() => setAppointmentPanelOpen(false)}
        onCreated={() => {}}
      />

      <GlobalBookingPanel />
      <GuideRunner />
      <PracticeCoach />

      {setupBack && (
        <div className={`studio-button ${setupStyles.returnPill}`}>
          <Link href={setupBack} style={{ color: 'inherit', textDecoration: 'none' }} onClick={() => { clearSetupReturn(); setSetupBack(''); }}>← Back to setup</Link>
          <button type="button" aria-label="Stay here and close" onClick={() => { clearSetupReturn(); setSetupBack(''); }}>✕</button>
        </div>
      )}

      {/* Finished sessions nobody recorded: asked about when they come back and nothing's on. */}
      <PaymentsToRecordPrompt userId={user?.id} paymentRecording={paymentRecording} enabled={ready && !viewAs && !billingBlocked && !whatsNew && tourStep === null} />

      {whatsNew && tourStep === null && <WhatsNew releases={whatsNew} onClose={() => { markReleasesSeen(user); setWhatsNew(null); }} />}

      {tourStep !== null && (
        <DashboardTour
          step={tourStep}
          onBack={() => moveTour(Math.max(0, tourStep - 1))}
          onNext={() => tourStep === TOUR_STEPS.length - 1 ? finishTour() : moveTour(tourStep + 1)}
          onSkip={finishTour}
        />
      )}
    </div>
    </>
  );
}

const TOUR_HIGHLIGHT_CSS = `
body[data-vanta-tour-settings-tab="studio"] [data-tour-settings-tab="studio"],
body[data-vanta-tour-settings-tab="requests"] [data-tour-settings-tab="requests"],
body[data-vanta-tour-settings-tab="payments"] [data-tour-settings-tab="payments"],
body[data-vanta-tour-settings-tab="account"] [data-tour-settings-tab="account"] {
  position: relative !important;
  z-index: 101 !important;
  box-shadow: 0 0 0 1px var(--accent-active-border), 0 12px 30px rgba(0,0,0,0.28) !important;
}
`;

function DashboardTour({ step, onBack, onNext, onSkip }) {
  const item = TOUR_STEPS[step];
  const isLast = step === TOUR_STEPS.length - 1;
  return (
    <div style={s.tourLayer} role="dialog" aria-modal="true" aria-label="Dashboard tour">
      <div style={s.tourShade} />
      <div className="studio-tour-card" style={s.tourCard}>
        {step > 0 && <span style={s.tourProgress}>{step} of {TOUR_STEPS.length - 1}</span>}
        <h2 style={s.tourTitle}>{item.title}</h2>
        <p style={s.tourBody}>{item.body}</p>
        <div style={s.tourActions}>
          <button type="button" onClick={onSkip} style={s.tourSkip}>{step === 0 ? 'Not now' : 'End tour'}</button>
          <div style={s.tourNavActions}>
            {step > 0 && <button type="button" onClick={onBack} style={s.tourBack}>Back</button>}
            <button type="button" onClick={onNext} style={s.tourNext}>{isLast ? 'Finish' : item.action ?? 'Next'} <span>→</span></button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Shown while Vanta confirms that someone who signed up for a studio its artists had
// added really runs it (approved in the founder dashboard; they're emailed either way).
function ReviewWaitingBlock({ studioName, onSignOut }) {
  const { t } = useLanguage();
  return (
    <div style={s.blockPage}>
      <div style={s.blockCard} role="status">
        <div style={s.brand}>
          <span style={s.logoMark}>vanta</span>
          <span style={s.logoSub}>studio</span>
        </div>
        <h1 style={s.blockHeading}>{t('review_heading')}</h1>
        <p style={s.blockBody}>{t('review_body', { studio: studioName || 'Your studio' })}</p>
        <p style={s.blockBody}>{t('review_questions')}</p>
        <button onClick={() => window.location.reload()} style={s.blockBtn}>{t('review_check_again')}</button>
        <button onClick={onSignOut} style={s.blockSignOutBtn}>{t('sign_out')}</button>
      </div>
    </div>
  );
}

function BillingInactiveBlock({ studioName, subscriptionStatus, onSignOut }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const issue = getBillingIssue(subscriptionStatus);

  async function handleUpdateBilling() {
    setLoading(true);
    setError('');
    try {
      if (issue.recovery === 'portal') {
        const { portal_url } = await openBillingPortal();
        window.location.href = portal_url;
      } else {
        const { checkout_url } = await startBillingCheckout();
        window.location.href = checkout_url;
      }
    } catch (e) {
      setError(e.message);
      setLoading(false);
    }
  }

  return (
    <div style={s.blockPage}>
      <div style={s.blockCard}>
        <div style={s.brand}>
          <span style={s.logoMark}>vanta</span>
          <span style={s.logoSub}>studio</span>
        </div>
        <h1 style={s.blockHeading}>{issue.heading}</h1>
        <p style={s.blockBody}>
          {(studioName || 'Your studio')}: {issue.message} Nothing else has changed; your data is exactly as you left it.
        </p>
        {error && <p style={s.blockError}>{error}</p>}
        <button onClick={handleUpdateBilling} disabled={loading} style={{ ...s.blockBtn, opacity: loading ? 0.6 : 1 }}>
          {loading ? 'Starting checkout…' : issue.action}
        </button>
        <button onClick={onSignOut} style={s.blockSignOutBtn}>Sign out</button>
      </div>
    </div>
  );
}

// ── Icons — all use currentColor so parent CSS color drives the stroke ────────

function PlusIcon({ size = 13 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 12 12" fill="none">
      <path d="M6 1v10M1 6h10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function CalendarIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <rect x="1.5" y="2.5" width="13" height="12" rx="2" stroke="currentColor" strokeWidth="1.2" />
      <path d="M1.5 6h13" stroke="currentColor" strokeWidth="1.2" />
      <path d="M5 1v3M11 1v3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

function UsersIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <circle cx="6" cy="5" r="2.5" stroke="currentColor" strokeWidth="1.2" />
      <path d="M1 13c0-2.76 2.24-5 5-5s5 2.24 5 5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M11 7.5a2.5 2.5 0 1 0 0-5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M13 13c0-1.86-.9-3.5-2.26-4.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

function PersonIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <circle cx="8" cy="5" r="3" stroke="currentColor" strokeWidth="1.2" />
      <path d="M2 14c0-3.31 2.69-6 6-6s6 2.69 6 6" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

function ChartIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <path d="M2 12l3.5-4 3 2.5L12 5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="12" cy="5" r="1.2" fill="currentColor" />
    </svg>
  );
}


function GridCalIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <rect x="1.5" y="2.5" width="13" height="12" rx="1.5" stroke="currentColor" strokeWidth="1.2" />
      <path d="M1.5 6.5h13" stroke="currentColor" strokeWidth="1.2" />
      <path d="M5.5 1.5v2M10.5 1.5v2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M4.5 9.5h2M9.5 9.5h2M4.5 12h2M9.5 12h2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

function HelpIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.6" />
      <path d="M12 17h.01" />
    </svg>
  );
}

function GearIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28Z" />
      <path d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
    </svg>
  );
}

function MegaphoneIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <path d="M2.5 6.5v3l7 3.5V3l-7 3.5Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M12 6.2c.9.4 1.5 1 1.5 1.8s-.6 1.4-1.5 1.8M4.5 9.7l.8 3.3h1.6l-.6-2.7" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}


function ImportIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <path d="M8 1.5v8M4.5 6.5L8 10l3.5-3.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M2 11v2a1.5 1.5 0 0 0 1.5 1.5h9A1.5 1.5 0 0 0 14 13v-2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────

const s = {
  loadingWrap: {
    flex: 1,
    minHeight: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'var(--bg-base)',
  },
  loadingDot: {
    width: 8,
    height: 8,
    borderRadius: '50%',
    background: 'var(--border)',
    animation: 'pulse 1.4s ease-in-out infinite',
  },
  // A thin strip above the page (outside the shell, which is shortened by its height),
  // so it never covers the header or what is being viewed.
  viewAs: {
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, boxSizing: 'content-box', height: 26,
    padding: 'env(safe-area-inset-top, 0px) max(12px, env(safe-area-inset-right, 0px)) 0 max(12px, env(safe-area-inset-left, 0px))',
    background: 'var(--accent)', color: 'var(--accent-contrast)', fontSize: 12, lineHeight: 1.2,
  },
  viewAsText: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0, opacity: 0.9 },
  viewAsExit: {
    flexShrink: 0, padding: '0 6px', border: 0, background: 'none', cursor: 'pointer',
    color: 'inherit', font: 'inherit', fontWeight: 600, textDecoration: 'underline', textUnderlineOffset: 2,
  },
  shell: {
    display: 'flex',
    flexDirection: 'column',
    height: '100vh',
    overflow: 'hidden',
    background: 'var(--bg-base)',
  },
  blockPage: {
    minHeight: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'var(--bg-base)',
    padding: '1.5rem',
  },
  blockCard: {
    width: '100%',
    maxWidth: 420,
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
    textAlign: 'center',
    alignItems: 'center',
  },
  blockHeading: {
    fontSize: '1.3rem',
    fontWeight: 700,
    color: 'var(--text)',
    margin: 0,
  },
  blockBody: {
    fontSize: '0.9rem',
    color: 'var(--text-muted)',
    lineHeight: 1.6,
    margin: 0,
  },
  blockError: {
    fontSize: '0.8rem',
    color: '#e86f6f',
    margin: 0,
  },
  blockBtn: {
    background: 'var(--accent)',
    color: 'var(--bg-sidebar)',
    border: 'none',
    borderRadius: 8,
    padding: '0.75rem 1.5rem',
    fontSize: '0.9rem',
    fontWeight: 700,
    cursor: 'pointer',
    width: '100%',
  },
  blockSignOutBtn: {
    background: 'none',
    border: 'none',
    fontSize: '0.8rem',
    color: 'var(--text-ghost)',
    cursor: 'pointer',
  },
  body: {
    flex: 1,
    display: 'flex',
    overflow: 'hidden',
  },
  sidebar: {
    width: 220,
    flexShrink: 0,
    background: 'var(--bg-sidebar)',
    borderRight: '1px solid var(--border-faint)',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    padding: '1.5rem 0',
  },
  sidebarTop: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.5rem',
    padding: '0 0.75rem 0 1.25rem',
  },
  logo: {
    display: 'flex',
    alignItems: 'baseline',
    gap: '0.35rem',
  },
  logoMark: {
    fontSize: '1.25rem',
    fontWeight: 700,
    color: 'var(--text)',
    letterSpacing: '-0.02em',
  },
  logoSub: {
    fontSize: '0.85rem',
    fontWeight: 500,
    color: 'var(--accent)',
    opacity: 0.65,
    letterSpacing: '0.02em',
  },
  nav: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
    padding: '0 0.75rem',
  },
  navCount: {
    marginLeft: 'auto', minWidth: 18, height: 18, padding: '0 5px', boxSizing: 'border-box', borderRadius: 999,
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    background: 'var(--color-danger-surface)', color: 'var(--color-danger)', border: '1px solid var(--color-danger-border)',
    fontSize: '0.68rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums',
  },
  navItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.65rem',
    padding: '0.45rem 0.65rem',
    borderRadius: 8,
    fontSize: '0.875rem',
    transition: 'background 0.12s',
    textDecoration: 'none',
  },
  navActive: {
    background: 'var(--nav-active-bg)',
  },
  tourHighlight: {
    position: 'relative', zIndex: 101,
    background: 'var(--accent-tint)', boxShadow: '0 0 0 1px var(--accent-active-border), 0 12px 30px rgba(0,0,0,0.24)',
  },
  sidebarMiddle: {
    flex: 1,
    minHeight: 0,
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column',
    gap: '1.25rem',
    margin: '1.25rem 0 1rem',
    paddingBottom: '0.5rem',
  },
  sidebarBottom: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.75rem',
    paddingTop: '0.75rem',
    borderTop: '1px solid var(--border-faint)',
  },
  userRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.6rem',
    margin: '0 0.75rem',
    padding: '0.5rem 0.6rem',
    borderRadius: 10,
    textDecoration: 'none',
    transition: 'background 0.12s',
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 8,
    background: 'var(--bg-chip)',
    border: '1px solid var(--border)',
    color: 'var(--text-dim)',
    fontSize: '0.8rem',
    fontWeight: 700,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  avatarImg: { width: 32, height: 32, borderRadius: 8, objectFit: 'cover', flexShrink: 0, background: '#fff', border: '1px solid var(--border)' },
  userText: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 },
  userName: {
    fontSize: '0.82rem',
    fontWeight: 600,
    lineHeight: 1.25,
    color: 'var(--text)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  userSub: { fontSize: '0.72rem', lineHeight: 1.25, color: 'var(--text-muted)' },
  main: {
    position: 'relative', // Contain absolute descendants inside the dashboard scroller.
    minWidth: 0,
    minHeight: 0,
    overscrollBehavior: 'none',
    flex: 1,
    overflow: 'auto',
    display: 'flex',
    flexDirection: 'column',
    background: 'var(--bg-base)',
  },
  tourLayer: { position: 'fixed', inset: 0, zIndex: 100, pointerEvents: 'none' },
  tourShade: { position: 'absolute', inset: 0, background: 'rgba(7,9,13,0.72)', backdropFilter: 'blur(2px)' },
  tourCard: {
    position: 'absolute', zIndex: 102, pointerEvents: 'auto', left: 244, top: '50%', transform: 'translateY(-50%)',
    width: 440, padding: '1.8rem', borderRadius: 16, background: 'var(--bg-modal)', border: '1px solid var(--accent-tint-border)',
    boxShadow: '0 24px 80px rgba(0,0,0,0.45)', display: 'flex', flexDirection: 'column', gap: '0.9rem',
  },
  tourProgress: { fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' },
  tourTitle: { margin: 0, fontSize: '1.28rem', letterSpacing: '-0.025em', color: 'var(--text)' },
  tourBody: { margin: 0, fontSize: '0.9rem', color: 'var(--text-muted)', lineHeight: 1.58 },
  tourActions: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '0.6rem' },
  tourNavActions: { display: 'flex', gap: '0.5rem' },
  tourSkip: { border: 0, background: 'transparent', padding: 0, color: 'var(--text-ghost)', fontSize: '0.76rem', cursor: 'pointer' },
  tourBack: { border: '1px solid var(--border)', borderRadius: 7, padding: '0.5rem 0.7rem', background: 'transparent', color: 'var(--text-muted)', fontSize: '0.76rem', cursor: 'pointer' },
  tourNext: { border: 0, borderRadius: 7, padding: '0.5rem 0.75rem', background: 'var(--accent)', color: 'var(--accent-contrast)', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer', display: 'flex', gap: '0.45rem', alignItems: 'center' },
};

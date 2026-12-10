'use client';

import { useEffect, useState } from 'react';
import { getStudioOnboarding, updateStudioOnboarding } from '@/lib/api';
import styles from './StudioSetupChecklist.module.css';
import { STUDIO_VERSION } from '@/lib/whatsNew';

const STEPS = [
  { id: 'profile', title: 'Studio details', href: '/dashboard/settings?tab=studio', action: 'Review studio' },
  { id: 'hours', title: 'Hours & stations', href: '/dashboard/settings?tab=studio', action: 'Set hours and stations' },
  { id: 'artists', title: 'Artists', href: '/dashboard/artists?onboarding=1', action: 'Add artists' },
  { id: 'bookings', title: 'Bookings & consent', href: '/dashboard/settings?tab=requests', action: 'Set up bookings' },
  { id: 'payments', title: 'Payments', href: '/dashboard/settings?tab=payments', action: 'Set up payments', optional: true },
  { id: 'import', title: 'Import clients', href: '/dashboard/import', action: 'Open importer', optional: true },
];

function CheckIcon({ className }) {
  return <svg className={className} viewBox="0 0 20 20" fill="none" aria-hidden="true"><path pathLength="1" d="m5 10 3.2 3.2L15 6.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function ArrowIcon() {
  return <svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M4 10h12m-5-5 5 5-5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

export function StudioSetupLinks() {
  return (
    <details className={styles.shortcuts}>
      <summary className={styles.shortcutSummary}>
        <span>Setup and imports</span>
        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="m6 8 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </summary>
      <div className={styles.shortcutGrid}>
        <a className={styles.shortcutLink} href="/dashboard/home?setup=1#studio-setup" aria-labelledby="account-setup-checklist-title" aria-describedby="account-setup-checklist-description">
          <span className={styles.shortcutCopy}><strong id="account-setup-checklist-title">Setup checklist</strong><span id="account-setup-checklist-description">Review your studio, artists and booking setup.</span></span>
          <ArrowIcon />
        </a>
        <a className={styles.shortcutLink} href="/dashboard/whats-new" aria-labelledby="account-whats-new-title" aria-describedby="account-whats-new-description">
          <span className={styles.shortcutCopy}><strong id="account-whats-new-title">What’s new</strong><span id="account-whats-new-description">{STUDIO_VERSION ? `Version ${STUDIO_VERSION}. ` : ''}Everything that’s changed in Vanta Studio, newest first.</span></span>
          <ArrowIcon />
        </a>
        <a className={styles.shortcutLink} href="/dashboard/import" aria-labelledby="account-import-title" aria-describedby="account-import-description">
          <span className={styles.shortcutCopy}><strong id="account-import-title">Import data</strong><span id="account-import-description">Bring clients and appointments from Acuity, Jotform or a CSV.</span></span>
          <ArrowIcon />
        </a>
      </div>
    </details>
  );
}

export default function StudioSetupChecklist() {
  const [state, setState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [animatedStep, setAnimatedStep] = useState(null);

  async function load() {
    setLoading(true);
    setError('');
    try {
      let next = await getStudioOnboarding();
      // The Settings shortcut (?setup=1) brings a dismissed checklist back. The parameter
      // stays in the address: the checklist page only shows while it's there, so removing
      // it would send a refresh to the Schedule.
      if (new URL(window.location.href).searchParams.get('setup') === '1' && next.dismissed) {
        next = await updateStudioOnboarding({ dismissed: false });
      }
      setState(next);
    }
    catch (err) { setError(err.message || 'Could not load setup progress.'); }
    finally { setLoading(false); }
  }

  useEffect(() => { load(); }, []);

  async function update(change) {
    setAnimatedStep(null);
    setSaving(true);
    setError('');
    try {
      const saved = await updateStudioOnboarding(change);
      // Removed from the checklist page: nothing is left there, so go to the Schedule.
      if (change.dismissed && saved.dismissed && window.location.pathname.replace(/\/$/, '') === '/dashboard/home') {
        window.location.replace('/dashboard/schedule');
        return;
      }
      setState(saved);
      if (change.status === 'complete' && saved.steps?.[change.step] === 'complete') setAnimatedStep(change.step);
    }
    catch (err) { setError(err.message || 'Could not save setup progress. Please try again.'); }
    finally { setSaving(false); }
  }

  // Draw nothing until we know: a dismissed checklist must never flash on screen.
  if (state?.dismissed || (!state && !error)) return null;

  const done = STEPS.filter(step => ['complete', 'skipped'].includes(state?.steps?.[step.id])).length;
  const expanded = state && !state.collapsed;
  const allDone = done === STEPS.length;
  const isDone = step => ['complete', 'skipped'].includes(state?.steps?.[step.id]);
  const nextStep = STEPS.find(step => !isDone(step));
  const dismiss = (
    <button type="button" className={allDone ? styles.dismissPrimary : styles.dismiss} aria-label="Dismiss setup checklist" title="Remove this checklist. You can bring it back from Settings → Account." disabled={saving || loading} onClick={() => update({ dismissed: true })}>
      {allDone ? 'Remove checklist' : 'Dismiss'}
      {!allDone && <svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="m6 6 8 8m0-8-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>}
    </button>
  );

  return (
    <section id="studio-setup" className={styles.card} data-complete={allDone || undefined} aria-labelledby="studio-setup-title" aria-busy={loading || saving}>
      <div className={styles.compactHeader}>
        <div className={styles.headingGroup}>
          <h2 id="studio-setup-title">Studio setup</h2>
          {state && <p className={styles.progress} role="status">{done} of {STEPS.length} done{saving ? ' · Saving…' : ''}</p>}
          {state && !expanded && nextStep && <a className={styles.nextInline} href={nextStep.href}>Next: {nextStep.title}</a>}
        </div>
        {state && (
          <div className={styles.headerActions}>
            <button type="button" className={styles.collapse} aria-label={expanded ? 'Hide checklist' : 'Show checklist'} aria-expanded={!!expanded} aria-controls="studio-setup-steps" disabled={saving || loading} onClick={() => update({ collapsed: !state.collapsed })}>{expanded ? 'Hide' : 'Show'}<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="m6 8 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
            {dismiss}
          </div>
        )}
      </div>
      {allDone && <p className={styles.doneNote}>Your studio is set up. You can remove this checklist and bring it back any time from Settings → Account.</p>}
      {state && (
        <div className={styles.meter} aria-hidden="true">
          {STEPS.map(step => <span key={step.id} data-done={isDone(step) || undefined} data-optional={step.optional || undefined} />)}
        </div>
      )}
      {loading && <p className={styles.message} role="status">Loading setup progress…</p>}
      {error && <p className={styles.error} role="alert">{error} {!state && <button type="button" disabled={loading} onClick={load}>Try again</button>}</p>}
      {state && (
        <div id="studio-setup-steps" hidden={!expanded}>
          <ul className={styles.compactSteps}>
            {STEPS.map(step => {
              const status = state.steps?.[step.id] || 'pending';
              return (
                <li key={step.id} className={styles.compactStep} data-status={status} data-next={nextStep?.id === step.id || undefined}>
                  <button
                    type="button"
                    className={styles.completionButton}
                    data-animate={animatedStep === step.id || undefined}
                    onAnimationEnd={event => {
                      if (event.target.tagName.toLowerCase() === 'path') setAnimatedStep(current => current === step.id ? null : current);
                    }}
                    aria-label={`Complete ${step.title}`}
                    aria-pressed={status === 'complete'}
                    title={status === 'complete' ? 'Completed. Click to undo.' : `Complete ${step.title}`}
                    aria-disabled={saving || loading}
                    onClick={() => {
                      if (!saving && !loading) update({ step: step.id, status: status === 'complete' ? 'pending' : 'complete' });
                    }}
                  >
                    <span className={styles.completionMark} aria-hidden="true">{status === 'complete' && <CheckIcon />}</span>
                  </button>
                  <a className={styles.stepLink} href={step.href} aria-label={`${step.title}: ${step.action}`}>
                    <h3 className={styles.linkedTitle}>{step.title}</h3>
                    {status === 'skipped' && <span className={styles.optional}>Skipped</span>}
                    {nextStep?.id === step.id && <span className={styles.nextTag}>Next</span>}
                    <span className={styles.stepAction} aria-hidden="true">{status === 'complete' ? 'Review' : step.action}</span>
                    <ArrowIcon />
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

'use client';

// "Ready to take bookings?" — what stops clients booking right now, each with its fix, and
// once nothing does, the booking link to open as a client. Facts come from
// GET /studio/me/onboarding (see lib/studioSetup.js).
import { useEffect, useState } from 'react';
import { getBookingLink, getMyStudioAccount } from '@/lib/api';
import { readinessIssues, rememberSetupReturn } from '@/lib/studioSetup';
import st from './StudioSetup.module.css';

const SHORT_LINK_BASE = (process.env.NEXT_PUBLIC_MARKETING_URL || 'https://vanta.tattoo').replace(/\/$/, '');

export function useBookingLink() {
  const [link, setLink] = useState('');
  useEffect(() => {
    let live = true;
    getBookingLink()
      .then(({ slug }) => { if (live && slug) setLink(`${SHORT_LINK_BASE}/b/${slug}`); })
      .catch(async () => {
        // The long link always works, even before a short one exists.
        const account = await getMyStudioAccount().catch(() => null);
        const id = account?.studio_id ?? account?.studio?.id;
        if (live && id) setLink(`${window.location.origin}/studio-booking?s=${id}`);
      });
    return () => { live = false; };
  }, []);
  return link;
}

export function CopyButton({ text, label = 'Copy', className = 'studio-button studio-button--secondary studio-button--sm' }) {
  const [copied, setCopied] = useState(false);
  return (
    <button type="button" className={className} disabled={!text} onClick={() => {
      navigator.clipboard?.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800); }).catch(() => {});
    }}>
      <span aria-live="polite">{copied ? 'Copied' : label}</span>
    </button>
  );
}

export default function ReadyCheck({ facts, returnTo = '/dashboard/setup' }) {
  const link = useBookingLink();
  if (!facts) return <section className={st.card} aria-busy="true"><div className={st.skeleton} /></section>;

  const issues = readinessIssues(facts);
  const blockers = issues.filter(i => i.level === 'blocker');
  const warnings = issues.filter(i => i.level === 'warning');
  const ready = blockers.length === 0;

  return (
    <section className={st.card} data-ready={ready || undefined} aria-labelledby="ready-title">
      <div className={st.readyHead}>
        <span className={st.readyDot} data-ready={ready || undefined} aria-hidden="true" />
        <div>
          <h2 id="ready-title" className={st.cardTitle}>{ready ? 'Ready to take bookings' : 'Not ready for bookings yet'}</h2>
          <p className={st.cardLead}>
            {ready
              ? 'Clients can book you from your booking link. Open it to see exactly what they see.'
              : `${blockers.length === 1 ? 'One thing stops' : `${blockers.length} things stop`} clients from booking you.`}
          </p>
        </div>
      </div>

      {blockers.length > 0 && <IssueList issues={blockers} returnTo={returnTo} />}

      <div className={st.linkRow}>
        <code className={st.link} title={link}>{link || 'Loading your booking link…'}</code>
        <div className={st.linkActions}>
          <CopyButton text={link} />
          <a className={`studio-button ${ready ? '' : 'studio-button--secondary'} studio-button--sm`} href={link || undefined} target="_blank" rel="noreferrer" aria-disabled={!link}>Open as a client</a>
        </div>
      </div>

      {warnings.length > 0 && (
        <>
          <h3 className={st.subTitle}>Worth fixing</h3>
          <IssueList issues={warnings} returnTo={returnTo} />
        </>
      )}
    </section>
  );
}

function IssueList({ issues, returnTo }) {
  return (
    <ul className={st.issues}>
      {issues.map(issue => (
        <li key={issue.id} className={st.issue} data-level={issue.level}>
          <div className={st.issueCopy}>
            <strong>{issue.title}</strong>
            <span>{issue.body}</span>
          </div>
          <a className="studio-button studio-button--secondary studio-button--sm" href={issue.href}
            onClick={() => { if (!issue.href.startsWith('/dashboard/setup')) rememberSetupReturn(returnTo); }}>
            {issue.fix}
          </a>
        </li>
      ))}
    </ul>
  );
}

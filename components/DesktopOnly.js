'use client';

// Features built for a computer (big editors, CSV files, wide tables) are locked on phones:
// instead of a cramped version, the studio is told to open it on a computer. Uses the
// same phone test as the rest of the dashboard (lib/responsive.js).
import { useEffect, useState } from 'react';
import { MOBILE_MEDIA } from '@/lib/responsive';
import st from './DesktopOnly.module.css';

export function useIsPhone() {
  const [phone, setPhone] = useState(null); // null until known, so nothing flashes
  useEffect(() => {
    const media = window.matchMedia(MOBILE_MEDIA);
    const update = () => setPhone(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return phone;
}

// <DesktopOnly feature="Importing clients" why="…">…</DesktopOnly>
// compact: a card inside a page (e.g. one Settings section) rather than the whole page.
export default function DesktopOnly({ feature, why, compact = false, children }) {
  const phone = useIsPhone();
  const [copied, setCopied] = useState(false);
  if (phone === null) return null;
  if (!phone) return children;
  const link = typeof window !== 'undefined' ? window.location.href : '';
  return (
    <section className={compact ? st.card : st.page} aria-labelledby="desktop-only-title">
      <span className={st.icon} aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></svg>
      </span>
      <h2 id="desktop-only-title" className={st.title}>{feature} is on your computer</h2>
      <p className={st.body}>{why || 'This needs a bigger screen.'} Open Vanta Studio on a computer to use it. Everything else works here as usual.</p>
      <button type="button" className="studio-button studio-button--secondary studio-button--sm" onClick={() => {
        navigator.clipboard?.writeText(link).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800); }).catch(() => {});
      }}><span aria-live="polite">{copied ? 'Link copied' : 'Copy link for your computer'}</span></button>
    </section>
  );
}

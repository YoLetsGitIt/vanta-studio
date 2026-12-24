'use client';

// "Studio has been updated": a tab left open across a deploy keeps running the old code
// (and loads old screens) until it's reloaded. Checks /version.json when the tab comes
// back into view and every 15 minutes; when the build has changed, offers a reload.
import { useEffect, useState } from 'react';

const BUILD = process.env.NEXT_PUBLIC_STUDIO_BUILD;
const EVERY = 15 * 60 * 1000;

export default function UpdateNotice() {
  const [ready, setReady] = useState(false);
  const [later, setLater] = useState(false);
  useEffect(() => {
    if (!BUILD || process.env.NODE_ENV !== 'production') return undefined;
    let stopped = false;
    async function check() {
      if (stopped || document.visibilityState !== 'visible') return;
      try {
        const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const { build } = await res.json();
        if (build && build !== BUILD) setReady(true);
      } catch { /* offline: try again later */ }
    }
    const timer = setInterval(check, EVERY);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => { stopped = true; clearInterval(timer); document.removeEventListener('visibilitychange', check); window.removeEventListener('focus', check); };
  }, []);
  if (!ready || later) return null;
  return (
    <div role="status" className="studio-update-notice" style={s.wrap}>
      <span style={s.text}>Studio has been updated. Reload to get the latest.</span>
      <button type="button" className="studio-button studio-button--sm" onClick={() => window.location.reload()}>Reload</button>
      <button type="button" className="studio-button studio-button--secondary studio-button--sm" onClick={() => setLater(true)}>Later</button>
    </div>
  );
}

const s = {
  wrap: {
    position: 'fixed', left: '50%', transform: 'translateX(-50%)', bottom: 'calc(16px + env(safe-area-inset-bottom, 0px))', zIndex: 60,
    display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', justifyContent: 'center', maxWidth: 'calc(100vw - 32px)',
    padding: '10px 12px 10px 16px', borderRadius: 12, background: 'var(--bg-modal)', border: '1px solid var(--border)',
    boxShadow: '0 8px 28px rgba(0,0,0,0.28)', color: 'var(--text)', fontSize: '0.875rem',
  },
  text: { fontWeight: 600 },
};

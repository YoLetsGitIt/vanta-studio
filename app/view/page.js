'use client';

import { useEffect, useState } from 'react';
import { startViewAs, ADMIN_URL } from '@/lib/viewAs';
import { guardStaffPage } from '@/lib/frameGuard';

// Landing page for "View as studio" from admin.vanta.tattoo. The pass arrives
// in the URL fragment (#t=...), is kept in this tab only, and is wiped from
// the address bar before the dashboard opens.
export default function ViewAsPage() {
  useEffect(() => { guardStaffPage(); }, []);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const token = new URLSearchParams(window.location.hash.slice(1)).get('t');
    window.history.replaceState(null, '', '/view');
    if (startViewAs(token)) window.location.replace('/dashboard/schedule');
    else setFailed(true);
  }, []);
  return (
    <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 16, background: 'var(--bg-base)', color: 'var(--text)', textAlign: 'center' }}>
      {failed ? (
        <div>
          <p style={{ margin: '0 0 12px' }}>This view link is missing or has expired.</p>
          <a href={ADMIN_URL} style={{ color: 'var(--accent)' }}>Back to Vanta Admin</a>
        </div>
      ) : (
        <p style={{ color: 'var(--text-dim)' }}>Opening studio…</p>
      )}
    </main>
  );
}

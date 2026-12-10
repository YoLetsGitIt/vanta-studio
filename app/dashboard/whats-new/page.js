'use client';

// Every "What's new" note, newest first (lib/whatsNew.js).
import { RELEASES, STUDIO_VERSION } from '@/lib/whatsNew';
import { ReleaseList } from '@/components/WhatsNew';

export default function WhatsNewPage() {
  return (
    <div style={{ width: '100%', maxWidth: 720, padding: 'var(--space-6)', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
      <header style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
        <h1 style={{ margin: 0, fontSize: '1.5rem', fontWeight: 650, letterSpacing: '-.02em' }}>What’s new</h1>
        {STUDIO_VERSION && <p style={{ margin: 0, fontSize: '.875rem', color: 'var(--text-dim)' }}>You’re on Vanta Studio {STUDIO_VERSION}.</p>}
      </header>
      <ReleaseList releases={RELEASES} />
    </div>
  );
}

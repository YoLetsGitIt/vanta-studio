'use client';

// The Vanta app promo clients see after signing (the website shows the same card after a
// booking: vanta-website components/AppPromo.js). iPhone (and desktop) visitors get the
// App Store; Android visitors get the Android beta.
import { useEffect, useState } from 'react';
import { APP_STORE_URL } from '@/lib/artistFeatureCatalog';
import { tr } from '@/lib/form-i18n.mjs';

export const ANDROID_BETA_URL = 'https://play.google.com/apps/testing/vanta.tattoo';

export default function AppPromo() {
  // Decided after load, so the static page and the first render match.
  const [android, setAndroid] = useState(false);
  useEffect(() => { setAndroid(/android/i.test(navigator.userAgent || '')); }, []);
  return (
    <div style={p.card}>
      <div style={p.head}>
        <img src="/vanta-app-icon.png" alt="" width={44} height={44} style={p.icon} />
        <div>
          <div style={p.title}>{tr('Browse tattoos and book seamlessly on the Vanta app')}</div>
          <div style={p.sub}>{tr('Find artists and designs you love, book in a few taps, and keep every booking in one place.')}</div>
        </div>
      </div>
      <a href={android ? ANDROID_BETA_URL : APP_STORE_URL} target="_blank" rel="noopener noreferrer" style={p.button}>
        {android ? tr('Join the Android beta') : tr('Download on the App Store')}
      </a>
    </div>
  );
}

const p = {
  card: { marginTop: 24, padding: 18, borderRadius: 16, border: '1px solid var(--border)', background: 'var(--bg-input)', textAlign: 'left' },
  head: { display: 'flex', gap: 14, alignItems: 'flex-start' },
  icon: { borderRadius: 11, flexShrink: 0 },
  title: { fontSize: 16, fontWeight: 700, color: 'var(--text)', lineHeight: 1.3 },
  sub: { marginTop: 6, fontSize: 13, lineHeight: 1.5, color: 'var(--text-muted)' },
  button: { display: 'block', marginTop: 16, padding: '14px 18px', borderRadius: 999, background: 'var(--accent)', color: 'var(--accent-contrast)', textAlign: 'center', textDecoration: 'none', fontWeight: 600, fontSize: 15 },
};

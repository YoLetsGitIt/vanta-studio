'use client';

import { useEffect, useState } from 'react';
import { getMarketingUnsubscribe, confirmMarketingUnsubscribe } from '@/lib/api';
import Button from '@/components/ui/Button';
import { useFormLang } from '@/lib/useFormLang';
import { tr } from '@/lib/form-i18n.mjs';

export default function UnsubscribePage() {
  useFormLang();
  const [token, setToken] = useState('');
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get('t');
    if (!value) { setError(tr('This unsubscribe link is incomplete.')); return; }
    setToken(value);
    let active = true;
    getMarketingUnsubscribe(value)
      .then(data => { if (active) setInfo(data); })
      .catch(() => { if (active) setError(tr('This unsubscribe link is not valid.')); });
    return () => { active = false; };
  }, []);

  // Never unsubscribe on page load: link scanners open every URL in an email.
  async function unsubscribe() {
    setSaving(true); setError('');
    try { setInfo(await confirmMarketingUnsubscribe(token)); }
    catch (err) { setError(err.message); }
    finally { setSaving(false); }
  }

  return (
    <main style={s.page}>
      <div style={s.card}>
        <h1 style={s.title}>{info?.studio_name || tr('Email preferences')}</h1>
        {error && <p role="alert" style={s.error}>{tr(error)}</p>}
        {!info && !error && <p role="status" style={s.muted}>{tr('Loading…')}</p>}
        {info && (info.subscribed ? <>
          <p style={s.text}>{info.email ? tr('Stop marketing emails from {studio} to {email}? Booking confirmations and reminders for appointments you have made are not affected.', { studio: info.studio_name, email: info.email }) : tr('Stop marketing emails from {studio}? Booking confirmations and reminders for appointments you have made are not affected.', { studio: info.studio_name })}</p>
          <div><Button onClick={unsubscribe} loading={saving} loadingLabel={tr('Saving…')}>{tr('Unsubscribe')}</Button></div>
        </> : <p role="status" style={s.text}>{tr('You won’t receive marketing emails from {studio}. Your bookings are unchanged.', { studio: info.studio_name })}</p>)}
      </div>
    </main>
  );
}

// The same card as the other client pages (booking link, consent, availability).
const s = {
  page: { minHeight: '100dvh', background: 'var(--bg-base)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '2rem 1rem 4rem', fontFamily: 'var(--font-body, system-ui, sans-serif)' },
  card: { width: '100%', maxWidth: 520, background: 'rgba(var(--ink-rgb), 0.03)', border: '1px solid rgba(var(--ink-rgb), 0.08)', borderRadius: 16, padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem', boxSizing: 'border-box', color: 'var(--text)' },
  title: { fontSize: '1.5rem', fontWeight: 700, margin: 0, letterSpacing: '-0.02em', lineHeight: 1.25 },
  text: { margin: 0, fontSize: '0.95rem', lineHeight: 1.55 },
  muted: { margin: 0, fontSize: '0.9rem', lineHeight: 1.55, color: 'var(--text-muted)' },
  error: { margin: 0, fontSize: '0.9rem', color: 'var(--color-danger)' },
};

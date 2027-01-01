'use client';

import { useEffect, useState } from 'react';
import { getSMSReminder, unsubscribeSMS } from '@/lib/api';
import Button from '@/components/ui/Button';
import { dateLocale, tr, zoneLabel } from '@/lib/form-i18n.mjs';
import { useFormLang } from '@/lib/useFormLang';
import { problem } from '@/lib/net-error.mjs';

export default function SMSReminderPage() {
  useFormLang();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get('t');
    if (!token) { setError(tr('This reminder link is incomplete.')); return; }
    let active = true;
    getSMSReminder(token).then(value => { if (active) setData(value); }).catch(err => { if (active) setError(problem(err, 'Could not load reminder')); });
    return () => { active = false; };
  }, []);
  async function stopSMS() {
    setSaving(true); setError('');
    try {
      await unsubscribeSMS(data.appointment.unsubscribe_token);
      setData(value => ({ ...value, appointment: { ...value.appointment, opted_out: true } }));
    } catch (err) { setError(problem(err, 'Something went wrong. Please try again.')); }
    finally { setSaving(false); }
  }
  const appointment = data?.appointment;
  return (
    <main style={s.page}>
      <div style={s.card}>
        <h1 style={s.title}>{appointment?.studio_name || tr('Appointment reminder')}</h1>
        {error && <p role="alert" style={s.error}>{tr(error)}</p>}
        {!data && !error && <p role="status" style={s.muted}>{tr('Loading your appointment…')}</p>}
        {appointment && <>
          <div style={s.details}>
            <p style={s.muted}>{appointment.status === 'cancelled' ? tr('This appointment has been cancelled.') : tr('Your appointment')}</p>
            {/* In the visitor's language, in the studio's time zone. */}
            {appointment.chosen_time && <p style={s.when}>{new Date(appointment.chosen_time).toLocaleString(dateLocale(), {
              timeZone: appointment.timezone, dateStyle: 'full', timeStyle: 'short',
            })}<span style={s.zone}>{zoneLabel(appointment.timezone)}</span></p>}
            {appointment.address && <p style={s.text}>{appointment.address}</p>}
            {appointment.status === 'confirmed' && data.cancel_url && (
              <p style={s.text}><a href={data.cancel_url} referrerPolicy="no-referrer" style={s.link}>{tr('Cancel appointment')}</a></p>
            )}
          </div>
          <div style={s.section}>
            <h2 style={s.subtitle}>{tr('SMS preferences')}</h2>
            {appointment.opted_out ? <p role="status" style={s.text}>{tr('You’ve stopped SMS reminders from all studios using Vanta. Your booking is unchanged.')}</p> : <>
              <p style={s.text}>{tr('Stop future SMS reminders to this mobile number from all studios using Vanta. This will not cancel your appointment.')}</p>
              <Button variant="secondary" onClick={stopSMS} loading={saving} loadingLabel={tr('Saving…')}>{tr('Stop SMS reminders')}</Button>
            </>}
          </div>
        </>}
      </div>
    </main>
  );
}

// The same card as the other client pages (booking link, consent, availability).
const s = {
  page: { minHeight: '100dvh', background: 'var(--bg-base)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '2rem 1rem 4rem', fontFamily: 'var(--font-body, system-ui, sans-serif)' },
  card: { width: '100%', maxWidth: 520, background: 'rgba(var(--ink-rgb), 0.03)', border: '1px solid rgba(var(--ink-rgb), 0.08)', borderRadius: 16, padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem', boxSizing: 'border-box', color: 'var(--text)' },
  title: { fontSize: '1.5rem', fontWeight: 700, margin: 0, letterSpacing: '-0.02em', lineHeight: 1.25 },
  subtitle: { fontSize: '1.05rem', fontWeight: 700, margin: 0 },
  details: { display: 'flex', flexDirection: 'column', gap: '0.5rem' },
  section: { display: 'flex', flexDirection: 'column', gap: '0.75rem', alignItems: 'flex-start', paddingTop: '1.25rem', borderTop: '1px solid rgba(var(--ink-rgb), 0.08)' },
  when: { margin: 0, fontSize: '1.05rem', fontWeight: 700, lineHeight: 1.4, display: 'flex', flexDirection: 'column' },
  zone: { fontSize: '0.85rem', fontWeight: 500, color: 'var(--text-muted)' },
  text: { margin: 0, fontSize: '0.95rem', lineHeight: 1.55 },
  muted: { margin: 0, fontSize: '0.9rem', lineHeight: 1.55, color: 'var(--text-muted)' },
  link: { color: 'var(--text)', fontWeight: 600, textDecoration: 'underline', textUnderlineOffset: 3 },
  error: { margin: 0, fontSize: '0.9rem', color: 'var(--color-danger)' },
};

'use client';

// Settings → Consent form: how the form reaches each client. Every booking has its own
// form: automatically emailed once the booking is confirmed (the default), sent by the
// studio from the booking, or signed on a studio device at the appointment.
import { useState } from 'react';
import { saveConsentDelivery, useConsentDelivery } from '@/lib/consentDelivery';
import { showError, showFeedback } from '@/lib/feedback';

const OPTIONS = [
  { value: 'auto', title: 'Automatically', body: 'Emailed to the client as soon as a booking is confirmed.' },
  { value: 'manual', title: 'I’ll send it', body: 'Send it from the booking when you’re ready.' },
  { value: 'in_studio', title: 'In the studio', body: 'The client signs on a studio device when they arrive.' },
];

export default function ConsentDeliverySettings({ styles: s }) {
  const mode = useConsentDelivery();
  const [saving, setSaving] = useState(null);

  async function choose(value) {
    if (value === mode || saving) return;
    setSaving(value);
    try {
      await saveConsentDelivery(value);
      showFeedback({
        auto: 'Consent forms will be emailed when a booking is confirmed.',
        manual: 'You’ll send consent forms from each booking.',
        in_studio: 'Clients will sign consent forms in the studio.',
      }[value], 'success');
    } catch (e) { showError(e); }
    finally { setSaving(null); }
  }

  return (
    <section className="settings-span-12" style={s.card} aria-labelledby="consent-delivery-title">
      <h2 id="consent-delivery-title" style={s.sectionTitle}>Send the consent form</h2>
      <p style={{ ...s.sectionDesc, margin: '4px 0 12px' }}>Each booking gets its own form. Choose how it reaches the client.</p>
      <div role="radiogroup" aria-labelledby="consent-delivery-title" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
        {OPTIONS.map(o => {
          const on = mode === o.value;
          return (
            <button key={o.value} type="button" role="radio" aria-checked={on} disabled={mode === null || Boolean(saving)} onClick={() => choose(o.value)}
              style={{
                display: 'grid', gap: 4, textAlign: 'left', padding: '12px 14px', minHeight: 64, borderRadius: 12, font: 'inherit', cursor: mode === null ? 'default' : 'pointer',
                border: on ? '1.5px solid var(--accent)' : '1px solid var(--border)', background: on ? 'var(--bg-chip)' : 'var(--bg-input)', color: 'var(--text)',
              }}>
              <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>{o.title}{saving === o.value ? ' · Saving…' : ''}</span>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>{o.body}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

'use client';

import { useEffect, useState } from 'react';
import { getMessageUsage } from '@/lib/api';

// Every kind of email, in the order shown. All are listed, including ones not sent yet.
const EMAIL_KINDS = [
  { id: 'booking', label: 'Booking emails' },
  { id: 'artist_booking', label: "Artists' booking emails" },
  { id: 'reminder', label: 'Reminder emails' },
  { id: 'marketing', label: 'Marketing emails' },
];
const TEXT_KINDS = [{ id: 'sms_reminder', label: 'Reminder texts' }];

const count = n => (n || 0).toLocaleString('en-AU');

// How many emails and texts the studio has sent, this calendar month and last.
export default function MessageUsage({ styles: s }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    getMessageUsage().then(value => { if (active) setData(value); }).catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, []);

  const month = new Date().toLocaleDateString('en-AU', { month: 'long' });
  const since = data?.counting_since ? new Date(data.counting_since) : null;
  const sinceThisMonth = since && since.getFullYear() === new Date().getFullYear() && since.getMonth() === new Date().getMonth();
  // Texts only list a breakdown once any are sent; emails always show every kind.
  const kinds = data ? [...EMAIL_KINDS, ...TEXT_KINDS.filter(k => data.this_month_by_kind?.[k.id])] : [];

  return (
    <section style={s.card} aria-labelledby="message-usage-title">
      <h2 id="message-usage-title" style={s.sectionTitle}>Usage</h2>
      <p style={s.sectionDesc}>Emails and texts sent to your clients in {month}.</p>
      {error && <p role="alert" style={{ margin: 0, color: 'var(--color-danger)', fontSize: '0.9rem' }}>{error}</p>}
      {!data && !error && <p role="status" style={{ ...s.sectionDesc, fontSize: '0.9rem' }}>Loading usage…</p>}
      {data && <>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
          <Tile label="Emails" value={data.this_month?.emails} last={data.last_month?.emails} />
          <Tile label="Texts" value={data.this_month?.texts} last={data.last_month?.texts} />
        </div>
        <dl style={{ margin: 0, display: 'flex', flexDirection: 'column' }}>
            {kinds.map(k => {
              const n = data.this_month_by_kind?.[k.id] || 0;
              return (
              <div key={k.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 16, padding: '10px 0', borderBottom: '1px solid var(--border)', fontSize: 14 }}>
                <dt style={{ color: 'var(--text-muted)' }}>{k.label}</dt>
                <dd style={{ margin: 0, color: n ? 'var(--text)' : 'var(--text-muted)', fontWeight: n ? 600 : 400, fontVariantNumeric: 'tabular-nums' }}>{count(n)}</dd>
              </div>
              );
            })}
        </dl>
        <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
          A long text, or one with emoji, counts as more than one.
          {sinceThisMonth && ` Counting started ${since.toLocaleDateString('en-AU', { day: 'numeric', month: 'long' })}.`}
          {!since && ' Nothing sent yet.'}
        </p>
      </>}
    </section>
  );
}

function Tile({ label, value, last }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '14px 16px', border: '1px solid var(--border)', borderRadius: 12, background: 'var(--bg-input)', minWidth: 0 }}>
      <span style={{ fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--text-muted)' }}>{label}</span>
      <strong style={{ fontSize: '1.75rem', fontWeight: 700, color: 'var(--text)', fontVariantNumeric: 'tabular-nums', lineHeight: 1.1 }}>{count(value)}</strong>
      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>Last month: {count(last)}</span>
    </div>
  );
}

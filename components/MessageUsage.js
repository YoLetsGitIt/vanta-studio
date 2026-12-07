'use client';

import { useEffect, useState } from 'react';
import { getMessageUsage } from '@/lib/api';
import { SkeletonBar } from '@/components/ui/DetailParts';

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
      <p style={s.sectionDesc}>Emails and texts sent to your clients in {month}, out of your monthly allowance.</p>
      {error && <p role="alert" style={{ margin: 0, color: 'var(--color-danger)', fontSize: '0.9rem' }}>{error}</p>}
      {!data && !error && <UsageSkeleton />}
      {data && <>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
          <Tile label="Emails" value={data.this_month?.emails} limit={data.limits?.emails ?? 5000} last={data.last_month?.emails} />
          <Tile label="Texts" value={data.this_month?.texts} limit={data.limits?.texts ?? 300} last={data.last_month?.texts} />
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

// Same shape as the loaded card: two tiles, then the breakdown rows.
function UsageSkeleton() {
  const tile = { display: 'flex', flexDirection: 'column', gap: 10, padding: '14px 16px', border: '1px solid var(--border)', borderRadius: 12, background: 'var(--bg-input)', minWidth: 0 };
  return (
    <div role="status" aria-busy="true" aria-label="Loading usage…" style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
        {[0, 1].map(i => (
          <div key={i} style={tile}>
            <SkeletonBar w="30%" h={10} />
            <SkeletonBar w="45%" h={26} />
            <SkeletonBar h={8} round />
            <SkeletonBar w="70%" h={11} />
          </div>
        ))}
      </div>
      <div>
        {[0, 1, 2, 3].map(i => (
          <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 16, padding: '13px 0', borderBottom: '1px solid var(--border)' }}>
            <SkeletonBar w={`${36 + (i % 2) * 12}%`} h={12} />
            <SkeletonBar w={28} h={12} />
          </div>
        ))}
      </div>
    </div>
  );
}

// Used of the monthly allowance, with a bar: accent, amber from 80%, red once over.
function Tile({ label, value, limit, last }) {
  const used = value || 0;
  const share = limit ? used / limit : 0;
  const fill = share >= 1 ? 'var(--color-danger)' : share >= 0.8 ? 'var(--color-warning)' : 'var(--accent)';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '14px 16px', border: '1px solid var(--border)', borderRadius: 12, background: 'var(--bg-input)', minWidth: 0 }}>
      <span style={{ fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--text-muted)' }}>{label}</span>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
        <strong style={{ fontSize: '1.75rem', fontWeight: 700, color: 'var(--text)', fontVariantNumeric: 'tabular-nums', lineHeight: 1.1 }}>{count(used)}</strong>
        <span style={{ fontSize: '0.9rem', color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>of {count(limit)}</span>
      </div>
      <div
        role="progressbar"
        aria-label={`${label} this month`}
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={Math.min(used, limit)}
        aria-valuetext={`${count(used)} of ${count(limit)}`}
        style={{ height: 8, borderRadius: 999, background: 'var(--border)', overflow: 'hidden' }}
      >
        <div style={{ height: '100%', width: `${Math.min(share, 1) * 100}%`, minWidth: used ? 4 : 0, borderRadius: 999, background: fill }} />
      </div>
      <span style={{ fontSize: '0.8rem', color: share >= 1 ? 'var(--color-danger)' : 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
        {share >= 1 ? `Over this month's ${count(limit)}` : `${count(Math.max(limit - used, 0))} left this month`} · Last month {count(last)}
      </span>
    </div>
  );
}

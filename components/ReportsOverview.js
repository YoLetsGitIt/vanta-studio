'use client';

// Reports → Overview: bookings and clients over the chosen period, each figure with how it
// moved since the period before. The tiles share one colour; only the change is coloured.
import { Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { useLanguage } from '@/lib/i18n';
import { getBookingSourceLabel, getBookingStyle } from '@/lib/bookingType';
import { change } from '@/lib/reportPeriods.mjs';
import { formatMoney } from '@/lib/format';

// $12,400, and cents only when there are some; averages in whole dollars.
function fmt(n, opts) {
  if (n == null || n === '') return '—';
  return formatMoney(n, opts);
}
function formatDate(d) {
  if (!d) return '—';
  return new Date(d + 'T00:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function Change({ now, before, vs, lowerIsBetter }) {
  const c = change(now, before, vs, { lowerIsBetter });
  if (!c) return null;
  const color = c.tone === 'good' ? 'var(--color-success)' : c.tone === 'bad' ? 'var(--color-danger)' : 'var(--text-muted)';
  return <span style={{ fontSize: '0.8rem', fontWeight: 600, color, fontVariantNumeric: 'tabular-nums' }}>{c.text}</span>;
}

export function Tile({ label, value, now, before, vs, lowerIsBetter }) {
  return (
    <div style={st.tile}>
      <span style={st.tileLabel}>{label}</span>
      <span style={st.tileValue}>{value}</span>
      <Change now={now} before={before} vs={vs} lowerIsBetter={lowerIsBetter} />
    </div>
  );
}

export default function ReportsOverview({ stats, prev, vs }) {
  const { t } = useLanguage();
  const a = stats?.appointments, pa = prev?.appointments;
  const c = stats?.customers, pc = prev?.customers;
  const tile = (label, key, value, opts = {}) => (
    <Tile key={label} label={label} value={value ?? (a?.[key] ?? 0)} now={a?.[key]} before={pa ? (pa[key] ?? 0) : null} vs={vs} {...opts} />
  );
  return (
    <>
      <section style={st.section}>
        <h2 style={st.sectionTitle}>Bookings</h2>
        <div className="studio-kpi-grid studio-analytics-kpis" style={st.grid}>
          {tile('Bookings', 'total')}
          {tile(t('status_completed'), 'completed')}
          {tile('Upcoming', 'confirmed')}
          {tile('Requests', 'pending')}
          {tile(t('status_cancelled'), 'cancelled', undefined, { lowerIsBetter: true })}
          {tile('No-shows', 'no_shows', undefined, { lowerIsBetter: true })}
          {tile('Average booking', 'avg_value', fmt(a?.avg_value, { round: true }))}
          {tile('Booking revenue', 'revenue', fmt(a?.revenue))}
        </div>
        {a?.by_source?.length > 0 && <>
          <h3 style={{ margin: '1.5rem 0 0', fontSize: '0.95rem', fontWeight: 600, color: 'var(--text)' }}>Where bookings came from</h3>
          <SourceBreakdown data={a.by_source} />
        </>}
      </section>

      <section style={st.section}>
        <h2 style={st.sectionTitle}>{t('revenue_customer_insights')}</h2>
        <div className="studio-kpi-grid studio-analytics-kpis" style={st.grid}>
          <Tile label={t('revenue_new_clients')} value={c?.new_clients ?? 0} now={c?.new_clients} before={pc ? (pc.new_clients ?? 0) : null} vs={vs} />
          <Tile label={t('revenue_returning_clients')} value={c?.returning_clients ?? 0} now={c?.returning_clients} before={pc ? (pc.returning_clients ?? 0) : null} vs={vs} />
        </div>
        {c?.top_clients?.length > 0 && (
          <>
            <h3 style={st.sectionSub}>{t('revenue_top_clients')}</h3>
            <div style={st.tableScroll}>
              <table aria-label={t('revenue_top_clients')} style={st.table}>
                <thead>
                  <tr>{[t('revenue_client'), t('revenue_visits'), t('revenue_last_visit'), t('revenue_spend'), t('revenue_avg_spend')].map(h => <th key={h} scope="col" style={st.th}>{h}</th>)}</tr>
                </thead>
                <tbody>
                  {c.top_clients.map((cl, i) => (
                    <tr key={cl.email || i} style={st.tr}>
                      <td style={st.td}>
                        <span style={{ color: 'var(--text)', fontWeight: 500 }}>{cl.name || '—'}</span>
                        <span style={st.emailSub}>{cl.email}</span>
                      </td>
                      <td style={st.td}>{cl.total_visits}</td>
                      <td style={st.td}>{formatDate(cl.last_visit)}</td>
                      <td style={{ ...st.td, color: 'var(--text)' }}>{fmt(cl.lifetime_spend)}</td>
                      <td style={st.td}>{fmt(cl.avg_spend, { round: true })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </>
  );
}

function SourceBreakdown({ data }) {
  const total = data.reduce((s, d) => s + d.count, 0);
  // Group legacy aliases by display label while keeping walk-ins distinct.
  const grouped = new Map();
  for (const d of data) {
    const name = getBookingSourceLabel(d.source);
    grouped.set(name, { name, value: (grouped.get(name)?.value ?? 0) + d.count, color: getBookingStyle(d.source).dot });
  }
  const chartData = Array.from(grouped.values());
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '2rem', marginTop: '1rem', flexWrap: 'wrap' }}>
      <div style={{ width: 160, height: 160, flexShrink: 0 }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={chartData} dataKey="value" cx="50%" cy="50%" innerRadius={45} outerRadius={70} paddingAngle={3}>
              {chartData.map((entry, i) => <Cell key={i} fill={entry.color} stroke="none" />)}
            </Pie>
            <Tooltip
              formatter={(value, name) => [`${value} (${Math.round(value / total * 100)}%)`, name]}
              contentStyle={{ background: 'var(--bg-modal)', border: '1px solid var(--border)', borderRadius: 8, fontSize: '0.78rem' }}
              itemStyle={{ color: 'var(--text)' }}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
        {chartData.map(d => (
          <div key={d.name} style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <div style={{ width: 10, height: 10, borderRadius: '50%', background: d.color, flexShrink: 0 }} />
            <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text)', minWidth: 60 }}>{d.name}</span>
            <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>{d.value}</span>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-ghost)' }}>{Math.round(d.value / total * 100)}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const st = {
  section: { display: 'flex', flexDirection: 'column', gap: '1rem' },
  sectionTitle: { margin: 0, fontSize: '1.05rem', fontWeight: 700, color: 'var(--text)', letterSpacing: '-0.01em' },
  sectionSub: { margin: '0.5rem 0 0', fontSize: '0.95rem', color: 'var(--text)', fontWeight: 700 },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: '0.75rem' },
  tile: { background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 12, padding: '1rem 1.1rem', display: 'flex', flexDirection: 'column', gap: '0.3rem', minWidth: 0 },
  tileLabel: { fontSize: '0.875rem', color: 'var(--text-dim)', fontWeight: 600 },
  tileValue: { fontSize: '1.7rem', fontWeight: 700, letterSpacing: '-0.03em', color: 'var(--text)', fontVariantNumeric: 'tabular-nums' },
  tableScroll: { overflowX: 'auto' },
  table: { width: '100%', borderCollapse: 'collapse', background: 'var(--bg-card)', border: '1px solid var(--border-faint)', borderRadius: 10 },
  th: { padding: '0.6rem 1rem', textAlign: 'left', fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-muted)', borderBottom: '1px solid var(--border-faint)' },
  tr: { borderBottom: '1px solid var(--border-faint)' },
  td: { padding: '0.85rem 1rem', fontSize: '0.95rem', color: 'var(--text-dim)', fontWeight: 500, verticalAlign: 'top' },
  emailSub: { display: 'block', fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '0.15rem' },
};

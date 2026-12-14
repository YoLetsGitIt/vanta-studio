'use client';

// Settings → Payments: how clients pay deposits. Any mix of: Stripe (card or PayTo,
// booked automatically; the studio chooses whether the client or the studio pays the
// platform fee), the studio's own PayID, and bank transfer (no platform fee; the studio
// marks those deposits received). Clients see every way that's switched on.
import { useEffect, useState } from 'react';
import Button from '@/components/ui/Button';
import { getDepositMethods, updateDepositMethods } from '@/lib/api';
import { bookingFee, money } from '@/lib/booking-fee.mjs';
import { showFeedback } from '@/lib/feedback';
import SettingsRow, { Facts } from '@/components/settings/SettingsRow';
import st from './DepositPaymentOptions.module.css';

const EXAMPLE_DEPOSIT = '100';
const DETAILS = ['payid', 'payid_name', 'bank_account_name', 'bank_bsb', 'bank_account_number'];
const SWITCHES = ['payid_enabled', 'bank_enabled', 'card_enabled', 'booking_fee_payer'];
const EMPTY = { payid: '', payid_name: '', bank_account_name: '', bank_bsb: '', bank_account_number: '', payid_enabled: false, bank_enabled: false, card_enabled: true, booking_fee_payer: 'client' };

export default function DepositPaymentOptions({ styles: s, stripe }) {
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [example, setExample] = useState(EXAMPLE_DEPOSIT);

  useEffect(() => {
    getDepositMethods()
      .then(data => { const next = fromServer(data); setForm(next); setSaved(next); })
      .catch(e => { setForm({ ...EMPTY }); setSaved({ ...EMPTY }); setError(e.message); });
  }, []);

  if (!form) {
    return (
      <SettingsRow first id="deposits" title="Deposits" description="How clients pay you a deposit when they book.">
        <div style={{ ...s.loadingDot, margin: '16px 0' }} />
      </SettingsRow>
    );
  }

  const stripeActive = !!(stripe.status?.connected && stripe.status?.charges_enabled);
  const dirty = [...DETAILS, ...SWITCHES].some(k => (form[k] ?? '') !== (saved[k] ?? ''));
  const payer = form.booking_fee_payer;
  const setPayer = value => setForm(f => ({ ...f, booking_fee_payer: value }));
  const set = key => e => setForm(f => ({ ...f, [key]: e.target.value }));
  const flip = key => () => setForm(f => ({ ...f, [key]: !f[key] }));
  // What clients are offered once saved.
  const ways = [saved.card_enabled && stripeActive && 'card / PayTo', saved.payid_enabled && saved.payid && 'PayID', saved.bank_enabled && saved.bank_account_number && 'bank transfer'].filter(Boolean);
  const list = ways.length > 1 ? `${ways.slice(0, -1).join(', ')} or ${ways.at(-1)}` : ways[0];
  const summary = ways.length ? `Clients can pay deposits by ${list}.` : 'No way to pay is switched on yet, so you can’t ask for deposits.';
  const summaryOk = ways.length > 0;

  // The example deposit: what the client pays and what reaches the studio's Stripe.
  const deposit = Math.max(0, Math.min(100000, Number(example) || 0));
  const fee = bookingFee(deposit);
  const studioPays = payer === 'business';
  const feeTaken = studioPays ? Math.min(fee, deposit) : fee; // never more than the deposit
  const clientPays = studioPays ? deposit : Math.round((deposit + fee) * 100) / 100;
  const youReceive = studioPays ? Math.round((deposit - feeTaken) * 100) / 100 : deposit;

  async function save(e) {
    e?.preventDefault();
    if (form.payid_enabled && !form.payid.trim()) { setError('Enter your PayID, or switch PayID off.'); return; }
    if (form.bank_enabled && !(form.bank_account_name.trim() && form.bank_bsb.trim() && form.bank_account_number.trim())) {
      setError('Enter the account name, BSB and account number, or switch bank transfer off.'); return;
    }
    setSaving(true);
    setError('');
    try {
      // Details of a method that's off are kept, but a method can't be on without them.
      const body = { ...form, payid_enabled: form.payid_enabled && !!form.payid.trim(), bank_enabled: form.bank_enabled && !!form.bank_account_number.trim() };
      const next = fromServer(await updateDepositMethods(body));
      setForm(next);
      setSaved(next);
      showFeedback('Payment settings saved', 'success');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  // For the label column: what clients are offered once saved, and who pays the fee.
  const savedCard = saved.card_enabled && stripeActive;
  const savedWays = [savedCard && 'Card / PayTo', saved.payid_enabled && saved.payid && 'PayID', saved.bank_enabled && saved.bank_account_number && 'Bank transfer'].filter(Boolean);
  const facts = [
    ['Ways to pay', savedWays.length ? savedWays.join(', ') : 'None yet'],
    ...(savedCard ? [['Platform fee', saved.booking_fee_payer === 'business' ? 'Paid by the studio' : 'Paid by the client']] : []),
  ];
  const cardOn = form.card_enabled && stripeActive;
  const manualWays = [form.payid_enabled && form.payid.trim() && 'PayID', form.bank_enabled && form.bank_account_number.trim() && 'bank transfer'].filter(Boolean);
  const manualOn = manualWays.length > 0;

  return (
    <SettingsRow
      first
      id="deposits"
      title="Deposits"
      description="How clients pay a deposit when they book. They see every way you turn on."
      summary={<Facts items={facts} />}
      summaryTone={summaryOk ? undefined : 'warn'}
      aside={
        <div className={st.preview} aria-label="What your client sees" role="group">
          <label className={st.previewHead} htmlFor="fee-example-deposit">
            <span>What a client pays for a</span>
            <span className={st.previewAmount}>
              <span aria-hidden="true">$</span>
              <input id="fee-example-deposit" inputMode="decimal" value={example} aria-label="Example deposit"
                onChange={e => { const v = e.target.value.replace(/[^\d.]/g, ''); if (/^\d{0,6}(\.\d{0,2})?$/.test(v)) setExample(v); }}
                onBlur={() => { if (!example) setExample(EXAMPLE_DEPOSIT); }} />
            </span>
            <span>deposit</span>
          </label>
          {cardOn && (
            <div className={st.previewRow}>
              <span>Card or PayTo<small>{studioPays ? `Fee covered by you: you receive ${money(youReceive)}` : `Includes the ${money(fee)} platform fee`}</small></span>
              <span>{money(clientPays)}</span>
            </div>
          )}
          {manualOn && (
            <div className={st.previewRow}>
              <span>{manualWays.join(' or ').replace(/^./, c => c.toUpperCase())}<small>No fee, straight to you</small></span>
              <span>{money(deposit)}</span>
            </div>
          )}
          {!cardOn && !manualOn && <p className={st.previewNote}>Nothing yet: turn on a way to pay.</p>}
        </div>
      }
      footer={<>
        {stripe.status?.connected && <button type="button" className={st.textDanger} onClick={stripe.disconnect}>Disconnect Stripe</button>}
        <span style={{ flex: 1 }} />
        {dirty && !saving && <span className={st.unsaved}>Unsaved changes</span>}
        {dirty && <Button size="sm" onClick={save} loading={saving} loadingLabel="Saving…">Save</Button>}
      </>}
    >
      <form onSubmit={save} aria-label="Ways to pay a deposit">
        {/* Card or PayTo through Stripe */}
        <div className={st.method}>
          <div className={st.methodHead}>
            <span aria-hidden="true" className={st.icon}><CardIcon /></span>
            <div className={st.methodText}>
              <span className={st.methodName}>Card or PayTo</span>
              <span className={st.methodDesc}>Through Stripe. Booked as soon as it’s paid. A platform fee applies (3% + 50c).</span>
            </div>
            {stripeActive
              ? <Switch label="Card or PayTo" checked={form.card_enabled} onChange={flip('card_enabled')} disabled={saving} s={s} />
              : stripe.status === null ? <span className={st.methodDesc}>Checking…</span>
              : <Button size="sm" onClick={stripe.connect} loading={stripe.connecting} loadingLabel="Opening Stripe…">{stripe.status?.connected ? 'Finish setup' : 'Connect Stripe'}</Button>}
          </div>
          {stripe.status !== null && !stripeActive && (
            <p className={st.methodNote} role="status">{stripe.status?.connected ? 'Stripe needs a few more details before clients can pay you by card.' : 'Connect Stripe to take card and PayTo. You’ll set it up on Stripe, then come back here.'}</p>
          )}
          {stripe.error && <p role="alert" style={s.errorText}>{stripe.error}</p>}
          {cardOn && (
            <div className={st.subBlock}>
              <span className={st.subTitle} id="fee-payer-label">Who pays the platform fee</span>
              <div role="radiogroup" aria-labelledby="fee-payer-label" className={st.segment}>
                {[['client', 'The client', 'Added on top'], ['business', 'The studio', 'Taken from the deposit']].map(([value, label, sub]) => {
                  const active = payer === value;
                  return (
                    <button key={value} type="button" role="radio" aria-checked={active} disabled={saving}
                      onClick={() => setPayer(value)} className={st.segmentOption} data-active={active || undefined}>
                      <span className={st.segmentLabel}>{label}</span>
                      <span className={st.segmentSub}>{sub}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* PayID */}
        <div className={st.method}>
          <div className={st.methodHead}>
            <span aria-hidden="true" className={st.icon}><BankIcon /></span>
            <div className={st.methodText}>
              <span className={st.methodName}>PayID</span>
              <span className={st.methodDesc}>Straight to you, no platform fee. You mark it received.</span>
            </div>
            <Switch label="PayID" checked={form.payid_enabled} onChange={flip('payid_enabled')} disabled={saving} s={s} />
          </div>
          {form.payid_enabled ? (
            <div className={st.fields}>
              <label className={st.field}>
                <span style={s.label}>PayID</span>
                <input style={s.input} value={form.payid} onChange={set('payid')} placeholder="Email, mobile or ABN" autoComplete="off" maxLength={140} disabled={saving} />
              </label>
              <label className={st.field}>
                <span style={s.label}>Name shown to clients <span className={st.optional}>(optional)</span></span>
                <input style={s.input} value={form.payid_name} onChange={set('payid_name')} placeholder="e.g. Ink Studio Pty Ltd" autoComplete="off" maxLength={140} disabled={saving} />
              </label>
            </div>
          ) : form.payid && <p className={st.methodNote}>Off. {form.payid} is kept for when you switch it back on.</p>}
        </div>

        {/* Bank transfer */}
        <div className={st.method}>
          <div className={st.methodHead}>
            <span aria-hidden="true" className={st.icon}><BankIcon /></span>
            <div className={st.methodText}>
              <span className={st.methodName}>Bank transfer</span>
              <span className={st.methodDesc}>Straight to you, no platform fee. You mark it received.</span>
            </div>
            <Switch label="Bank transfer" checked={form.bank_enabled} onChange={flip('bank_enabled')} disabled={saving} s={s} />
          </div>
          {form.bank_enabled ? (
            <div className={st.fields}>
              <label className={st.field} style={{ flexBasis: '100%' }}>
                <span style={s.label}>Account name</span>
                <input style={s.input} value={form.bank_account_name} onChange={set('bank_account_name')} placeholder="e.g. Ink Studio Pty Ltd" autoComplete="off" maxLength={140} disabled={saving} />
              </label>
              <label className={st.field}>
                <span style={s.label}>BSB</span>
                <input style={s.input} value={form.bank_bsb} onChange={set('bank_bsb')} placeholder="000-000" inputMode="numeric" autoComplete="off" maxLength={7} disabled={saving} />
              </label>
              <label className={st.field}>
                <span style={s.label}>Account number</span>
                <input style={s.input} value={form.bank_account_number} onChange={set('bank_account_number')} placeholder="12345678" inputMode="numeric" autoComplete="off" maxLength={14} disabled={saving} />
              </label>
            </div>
          ) : form.bank_account_number && <p className={st.methodNote}>Off. Your bank details are kept for when you switch it back on.</p>}
        </div>
        {error && <p role="alert" style={{ ...s.errorText, marginTop: 12 }}>{error}</p>}
      </form>
    </SettingsRow>
  );
}

function StripeBadge({ status, active }) {
  if (status === null) return <span style={o.badge}>Checking Stripe…</span>;
  const label = active ? 'Stripe connected' : status?.connected ? 'Stripe setup unfinished' : 'Stripe not connected';
  const tone = active ? 'var(--color-success)' : 'var(--color-warning)';
  return (
    <span style={o.badge}>
      <span aria-hidden="true" style={{ ...o.dot, background: tone }} />
      {label}
    </span>
  );
}

function CardIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2.5" y="5" width="19" height="14" rx="2.5" /><path d="M2.5 10h19M6.5 15h4" />
    </svg>
  );
}

function BankIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 9.5 12 4l9 5.5M5 10v7M9.5 10v7M14.5 10v7M19 10v7M3 20h18" />
    </svg>
  );
}

// A method with no details shows as off, whatever its saved switch says.
function fromServer(data) {
  const d = { ...EMPTY, ...data };
  return {
    ...DETAILS.reduce((acc, k) => ({ ...acc, [k]: d[k] ?? '' }), {}),
    payid_enabled: d.payid_enabled !== false && !!d.payid,
    bank_enabled: d.bank_enabled !== false && !!(d.bank_account_name && d.bank_bsb && d.bank_account_number),
    card_enabled: d.card_enabled !== false,
    booking_fee_payer: d.booking_fee_payer === 'business' ? 'business' : 'client',
  };
}

function Switch({ label, checked, onChange, disabled, s }) {
  return (
    <button type="button" role="switch" aria-label={label} aria-checked={checked} onClick={onChange} disabled={disabled} style={s.switchBtn}>
      <span aria-hidden="true" style={{ ...s.switchTrack, background: checked ? 'var(--switch-on)' : 'var(--switch-off)' }}>
        <span style={{ ...s.switchThumb, transform: checked ? 'translateX(16px)' : 'none' }} />
      </span>
    </button>
  );
}

const o = {
  head: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' },
  headText: { display: 'flex', flexDirection: 'column', gap: '0.35rem', minWidth: 0, flex: '1 1 320px', maxWidth: 620 },
  badge: { display: 'inline-flex', alignItems: 'center', gap: '0.45rem', padding: '0.35rem 0.7rem', borderRadius: 999, border: '1px solid var(--border-faint)', background: 'var(--bg-base)', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text)', whiteSpace: 'nowrap' },
  dot: { width: 8, height: 8, borderRadius: '50%', flexShrink: 0 },
  connect: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', padding: '0.9rem 1rem', borderRadius: 12, border: '1px solid var(--color-warning)', background: 'var(--bg-base)' },
  connectText: { display: 'flex', flexDirection: 'column', gap: '0.2rem', minWidth: 0, flex: '1 1 280px' },
  connectTitle: { fontSize: '0.95rem', fontWeight: 600, color: 'var(--text)' },
  block: { display: 'flex', flexDirection: 'column', gap: '0.7rem', paddingTop: '1rem', borderTop: '1px solid var(--border-faint)' },
  blockTitle: { margin: 0, fontSize: '0.95rem', fontWeight: 600, color: 'var(--text)' },
  hint: { fontSize: '0.84rem', color: 'var(--text-muted)', lineHeight: 1.5 },
  ways: { listStyle: 'none', margin: 0, padding: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '0.6rem' },
  way: { display: 'flex', alignItems: 'flex-start', gap: '0.75rem', padding: '0.85rem 0.95rem', borderRadius: 12, border: '1px solid var(--border-faint)', background: 'var(--bg-base)' },
  wayIcon: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 34, height: 34, borderRadius: 9, flexShrink: 0, background: 'var(--bg-card)', border: '1px solid var(--border-faint)', color: 'var(--text)' },
  wayText: { display: 'flex', flexDirection: 'column', gap: '0.2rem', minWidth: 0 },
  wayName: { fontSize: '0.92rem', fontWeight: 600, color: 'var(--text)' },
  tag: { marginLeft: 6, fontSize: '0.75rem', fontWeight: 500, color: 'var(--text-muted)' },
  note: { margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)' },
  steps: { margin: '0.35rem 0 0', paddingLeft: '1.1rem', display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: 1.45 },
  segment: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, padding: 4, borderRadius: 12, background: 'var(--bg-base)', border: '1px solid var(--border-faint)', maxWidth: 480 },
  segmentOption: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2, padding: '0.55rem 0.75rem', borderRadius: 9, border: '1px solid transparent', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', transition: 'background-color 150ms ease, border-color 150ms ease, color 150ms ease' },
  segmentActive: { background: 'var(--bg-card)', border: '1px solid var(--border)', color: 'var(--text)', boxShadow: '0 1px 2px rgba(0,0,0,0.08)' },
  segmentLabel: { fontSize: '0.9rem', fontWeight: 600 },
  segmentSub: { fontSize: '0.76rem', opacity: 0.8 },
  calc: { display: 'flex', flexDirection: 'column', gap: '0.45rem', padding: '0.85rem 1rem', borderRadius: 12, background: 'var(--bg-base)', border: '1px solid var(--border-faint)', maxWidth: 480 },
  calcRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', fontSize: '0.88rem', color: 'var(--text-muted)', minHeight: 28 },
  calcTotal: { paddingTop: '0.5rem', borderTop: '1px solid var(--border-faint)', fontWeight: 600, color: 'var(--text)' },
  calcYou: { fontWeight: 700, color: 'var(--color-success)' },
  calcNote: { margin: '0.15rem 0 0', fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: 1.45 },
  num: { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' },
  amountInput: { display: 'inline-flex', alignItems: 'center', gap: 4, padding: '0 0.55rem', height: 34, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text)' },
  currency: { fontSize: '0.88rem', color: 'var(--text-muted)' },
  input: { width: 84, border: 'none', background: 'transparent', color: 'var(--text)', fontSize: '0.92rem', fontWeight: 600, fontFamily: 'inherit', textAlign: 'right', fontVariantNumeric: 'tabular-nums' },
  footer: { display: 'flex', alignItems: 'center', gap: '0.75rem' },
  summary: { margin: 0, fontSize: '0.9rem', color: 'var(--text)' },
  summaryToggle: { cursor: 'pointer', fontSize: '0.86rem', fontWeight: 600, color: 'var(--text)' },
  summaryWarn: { color: 'var(--color-warning)' },
  method: { display: 'flex', flexDirection: 'column', gap: '0.75rem', padding: '0.9rem 1rem', borderRadius: 12, border: '1px solid var(--border-faint)', background: 'var(--bg-base)' },
  methodHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' },
  fields: { display: 'flex', flexWrap: 'wrap', gap: '0.75rem' },
  field: { flex: '1 1 220px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: '0.35rem' },
  optional: { fontWeight: 400, color: 'var(--text-secondary)' },
  offNote: { margin: 0, fontSize: '0.82rem', color: 'var(--text-ghost)' },
  disconnect: { display: 'flex', justifyContent: 'flex-end', paddingTop: '0.75rem', borderTop: '1px solid var(--border-faint)' },
};

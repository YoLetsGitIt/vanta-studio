'use client';

// How the client paid, as one row of buttons: Card, Cash, Transfer, Afterpay or Split.
// splits: [{ key, method, amount, typed }]. One row is a single method for the whole
// price (its amount is left to the caller); Split shows a row per method with an amount,
// and when one amount is typed the other untyped row takes what's left.
import styles from './PaymentMethodPicker.module.css';
import { formatMoney } from '@/lib/format';

export const PAYMENT_METHODS = [
  { value: 'card', label: 'Card' },
  { value: 'cash', label: 'Cash' },
  { value: 'bank_transfer', label: 'Transfer' },
  { value: 'afterpay', label: 'Afterpay' },
];
export const PAYMENT_LABELS = Object.fromEntries(PAYMENT_METHODS.map(m => [m.value, m.label]));
export const paymentLabel = m => PAYMENT_LABELS[m] ?? m;

let nextKey = 0;
export const paymentRow = (method = '', amount = '') => ({ key: ++nextKey, method, amount: amount === '' || amount == null ? '' : String(amount), typed: amount !== '' && amount != null });

const cents = n => (Number.isInteger(n) ? String(n) : n.toFixed(2));

export default function PaymentMethodPicker({ splits, onChange, total = 0, labelledBy }) {
  const multi = splits.length > 1;
  const single = multi ? null : splits[0]?.method ?? '';
  const splitsTotal = splits.reduce((n, s) => n + (Number(s.amount) || 0), 0);
  const balanced = Math.abs(total - splitsTotal) < 0.01;

  const pick = method => onChange([{ ...(multi ? paymentRow() : splits[0] ?? paymentRow()), method, amount: '', typed: false }]);
  const startSplit = () => { if (!multi) onChange([paymentRow(single || ''), paymentRow()]); };

  function setRow(key, patch) {
    let rows = splits.map(s => (s.key === key ? { ...s, ...patch } : s));
    if ('amount' in patch) {
      rows = rows.map(s => (s.key === key ? { ...s, typed: patch.amount !== '' } : s));
      // The one row nobody typed in takes what's left of the price.
      const untyped = rows.filter(s => !s.typed);
      if (untyped.length === 1 && total > 0) {
        const left = Math.max(0, total - rows.filter(s => s.typed).reduce((n, s) => n + (Number(s.amount) || 0), 0));
        rows = rows.map(s => (s === untyped[0] ? { ...s, amount: left > 0 ? cents(Math.round(left * 100) / 100) : '' } : s));
      }
    }
    onChange(rows);
  }
  function removeRow(key) {
    const rows = splits.filter(s => s.key !== key);
    onChange(rows.length === 1 ? [{ ...rows[0], amount: '', typed: false }] : rows);
  }

  return (
    <div className={styles.picker}>
      <div className={styles.methods} role="group" aria-labelledby={labelledBy}>
        {PAYMENT_METHODS.map(m => (
          <button key={m.value} type="button" aria-pressed={single === m.value} onClick={() => pick(m.value)}>{m.label}</button>
        ))}
        <button type="button" aria-pressed={multi} onClick={startSplit}>Split</button>
      </div>
      {multi && (
        <div className={styles.rows}>
          {splits.map((s, i) => (
            <div key={s.key} className={styles.row}>
              <select aria-label={`Payment ${i + 1} method`} value={s.method} onChange={e => setRow(s.key, { method: e.target.value })}>
                <option value="">Method…</option>
                {PAYMENT_METHODS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
              <div className={styles.amount}>
                <span aria-hidden="true">$</span>
                <input aria-label={`Payment ${i + 1} amount`} inputMode="decimal" placeholder="0.00" value={s.amount}
                  onChange={e => setRow(s.key, { amount: e.target.value })} />
              </div>
              <button type="button" className={styles.remove} aria-label={`Remove payment ${i + 1}`} onClick={() => removeRow(s.key)}>×</button>
            </div>
          ))}
          <div className={styles.foot}>
            <button type="button" className={styles.add} onClick={() => onChange([...splits, paymentRow()])}>+ Another payment</button>
            {total > 0 && (
              <span className={styles.sum} data-bad={!balanced || undefined} role="status">
                {balanced ? `✓ Adds up to ${formatMoney(splitsTotal)}` : `${formatMoney(splitsTotal)} of ${formatMoney(total)}`}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

'use client';

// The payment step of Finish session, and the whole of Record payment: the final price,
// what the deposit did (paid, asked for but never paid, or none) and what's left to
// collect, then how the client paid. One component, so the two dialogs can't drift apart.
import styles from './FinishSessionModal.module.css';
import PaymentMethodPicker from '@/components/PaymentMethodPicker';
import { formatMoney } from '@/lib/format';

const shortDate = iso => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });

// What the booking's deposit did: { amount, paidAt } when it was paid; { amount, unpaid:
// true } when it was asked for and never paid; null when there wasn't one.
export function depositOf(booking) {
  const amount = Number(booking?.deposit_amount);
  if (!(amount > 0)) return null;
  const paidAt = booking?.deposit_paid_at ?? booking?.deposit_confirmed_at ?? null;
  if (paidAt) return { amount, paidAt };
  return booking?.deposit_required === false ? null : { amount, unpaid: true };
}

// What was recorded, ready to edit: the recorded payments, or else the booking's own
// payment method ("card" → Card for the whole price; "card,cash" → a row per method).
export function recordedSplits(splits, method, price) {
  if (splits?.length) return splits;
  const methods = String(method ?? '').split(',').map(m => m.trim()).filter(Boolean);
  if (methods.length === 1) return [{ method: methods[0], amount: Number(price) > 0 ? Number(price) : '' }];
  return methods.map(m => ({ method: m, amount: '' }));
}

// deposit: from depositOf(); undefined while it isn't known (the row waits). allowFree:
// a $0 price means nothing to record (Finish session); Record payment always records one.
export default function PaymentStep({ id, price, onPrice, splits, onSplits, deposit, allowFree = true }) {
  const total = Number(price) || 0;
  const isFree = allowFree && String(price).trim() !== '' && Number(price) === 0;
  const paidDeposit = deposit && !deposit.unpaid ? deposit.amount : null;
  const balance = total - (paidDeposit ?? 0);
  const paidInFull = paidDeposit != null && total > 0 && Math.abs(balance) < 0.005;
  const over = paidDeposit != null && total > 0 && balance < -0.005;

  return (
    <>
      <section className={styles.section}>
        <label className={styles.label} htmlFor={`${id}-price`}>Final price</label>
        <div className={styles.money}>
          <span aria-hidden="true">$</span>
          <input id={`${id}-price`} inputMode="decimal" placeholder="0.00" value={price} onChange={e => onPrice(e.target.value)} />
        </div>
        {total > 0 && (
          <div className={styles.balance} data-state={paidInFull ? 'paid' : over ? 'over' : undefined} aria-label="What’s left to collect">
            <div className={styles.balanceRow}><span>Price</span><strong>{formatMoney(total)}</strong></div>
            {deposit !== undefined && (
              <div className={styles.balanceRow}>
                <span>{paidDeposit != null ? `Deposit paid${deposit.paidAt ? ` · ${shortDate(deposit.paidAt)}` : ''}` : 'Deposit'}</span>
                {paidDeposit != null ? <strong className={styles.paid}>−{formatMoney(paidDeposit)}</strong>
                  : deposit?.unpaid ? <strong className={styles.unpaid}>{formatMoney(deposit.amount)} · not paid</strong>
                  : <strong>None</strong>}
              </div>
            )}
            <div className={styles.balanceTotal}>
              <span>{over ? 'Over the price by' : 'Left to collect'}</span>
              {paidInFull ? <strong className={styles.paid}>✓ Paid in full</strong> : <strong>{formatMoney(Math.abs(balance))}</strong>}
            </div>
          </div>
        )}
      </section>

      {isFree ? <p className={styles.hint}>Free session. There’s no payment to record.</p> : (
        <section className={styles.section}>
          <h3 className={styles.label} id={`${id}-method`}>Payment method</h3>
          <PaymentMethodPicker splits={splits} total={total} labelledBy={`${id}-method`} onChange={onSplits} />
          {splits.length > 1 && paidDeposit != null && total > 0 && <p className={styles.hint}>Split the whole {formatMoney(total)}, deposit included.</p>}
        </section>
      )}
    </>
  );
}

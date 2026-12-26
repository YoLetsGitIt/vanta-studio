'use client';
import { useState, useId } from 'react';
import { useLanguage } from '@/lib/i18n';
import { elapsedLabel, suggestedMinutes } from '@/lib/walkin-length.mjs';
import Dialog from '@/components/ui/Dialog';
import Button from '@/components/ui/Button';
import Field, { Input, Select } from '@/components/ui/Field';
import FinishSessionModal from '@/components/FinishSessionModal';
import PaymentMethodPicker, { paymentRow } from '@/components/PaymentMethodPicker';
import { formatMoney } from '@/lib/format';

// mode="record": record what was paid for a booking that's already completed (no
// follow-up option); initialSplits prefill a correction. openSince: when a walk-in whose
// length isn't known yet started; asks how long it took (onConfirm's fourth argument).
// bookingId: finishing a booking uses the app's Mark as Complete steps (FinishSessionModal);
// onConfirm then gets (finalPrice, splits, false, durationMinutes, finish).
export default function CompleteBookingModal(props) {
  const { outcome = 'completed', mode = 'complete', bookingId, booking, onConfirm, onCancel, saving } = props;
  if (outcome === 'completed' && mode === 'complete' && (bookingId || booking?.id)) {
    return <FinishSessionModal bookingId={bookingId} booking={booking} saving={saving} onCancel={onCancel}
      onConfirm={(price, splits, minutes, finish) => onConfirm(price, splits, false, minutes, finish)} />;
  }
  return <PaymentModal {...props} />;
}

function PaymentModal({ outcome = 'completed', mode = 'complete', initialPrice, initialSplits, depositAmount, openSince = null, openUntil = null, onConfirm, onCancel, saving }) {
  const { t } = useLanguage();
  const id = useId();
  const [finalPrice, setFinalPrice] = useState(initialPrice > 0 ? String(initialPrice) : '');
  // One method pays the whole price; Split gives each method its amount.
  const [splits, setSplits] = useState(() => (initialSplits?.length > 1
    ? initialSplits.map(s => paymentRow(s.method, s.amount))
    : [paymentRow(initialSplits?.[0]?.method ?? '')]));
  const [followUp, setFollowUp] = useState(false);
  const [minutes, setMinutes] = useState(() => (openSince ? suggestedMinutes(openSince, Date.now(), openUntil) : 0));
  const [error, setError] = useState('');
  const recording = mode === 'record';
  const labelId = `${id}-method`;

  const isNoShow = outcome === 'no_show';

  const total = parseFloat(finalPrice) || 0;
  // $0 typed in: a free session has no payment to record.
  const isFree = !recording && finalPrice.trim() !== '' && Number(finalPrice) === 0;
  const splitsTotal = splits.reduce((sum, s) => sum + (parseFloat(s.amount) || 0), 0);
  const multiSplit = splits.length > 1;
  const balanced = Math.abs(total - splitsTotal) < 0.01;
  const deposit = Number(depositAmount) > 0 ? Number(depositAmount) : null;
  const left = total - (deposit ?? 0);

  function handleSubmit() {
    if (saving) return;
    if (isNoShow) { onConfirm(null, null, false); return; }

    if (isFree) { setError(''); onConfirm(0, [], followUp, openSince ? minutes : null); return; }

    if (!multiSplit) {
      if (!splits[0].method) { setError('Choose how the client paid.'); return; }
      if (!(total > 0)) { setError('Enter the final price.'); return; }
    }
    const filled = multiSplit
      ? splits.filter(s => s.method || s.amount !== '')
      : [{ method: splits[0].method, amount: String(total) }];
    if (multiSplit) {
      if (!filled.length) { setError('Choose how the client paid.'); return; }
      if (filled.some(s => !s.method)) { setError('Choose a method for each payment.'); return; }
      if (filled.some(s => !(parseFloat(s.amount) > 0))) { setError('Enter an amount for each payment.'); return; }
      if (total > 0 && !balanced) { setError(`Payments add up to ${formatMoney(splitsTotal)}, not the final price of ${formatMoney(total)}.`); return; }
    }

    setError('');
    onConfirm(
      finalPrice === '' ? null : parseFloat(finalPrice),
      filled.map(s => ({ method: s.method, amount: parseFloat(s.amount) })),
      followUp,
      openSince ? minutes : null,
    );
  }

  return (
    <Dialog
      title={isNoShow ? t('noshow_title') : recording ? 'Record payment' : t('complete_title')}
      description={isNoShow ? t('noshow_desc') : recording ? 'What the client paid for this booking. It’s used for payouts and Reports.' : t('complete_desc')}
      onClose={onCancel}
      dismissDisabled={saving}
      maxWidth={440}
      footer={isNoShow ? (
        <>
          <Button variant="secondary" onClick={onCancel} disabled={saving}>Go back</Button>
          <Button variant="danger" onClick={handleSubmit} loading={saving} loadingLabel={t('saving')}>
            Record no-show
          </Button>
        </>
      ) : (
        <>
          <Button variant="secondary" onClick={onCancel} disabled={saving}>{t('cancel')}</Button>
          <Button onClick={handleSubmit} loading={saving} loadingLabel={t('saving')}>{recording ? 'Save payment' : isNoShow ? 'Record no-show' : 'Finish session'}</Button>
        </>
      )}
    >
      {!isNoShow && (
        <fieldset disabled={saving} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          {openSince && (
            <div style={{ marginBottom: 'var(--space-4)' }}>
              <Field label="Session length">
                <Select value={minutes} onChange={e => setMinutes(Number(e.target.value))}>
                  {Array.from({ length: 48 }, (_, i) => (i + 1) * 15).map(m => <option key={m} value={m}>{elapsedLabel(m)}</option>)}
                </Select>
              </Field>
            </div>
          )}
          <div style={{ marginBottom: 'var(--space-4)' }}>
            <Field label={t('complete_final_price')}>
              <Input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                placeholder="0.00"
                value={finalPrice}
                onChange={e => setFinalPrice(e.target.value)}
              />
            </Field>
          </div>

          {total > 0 && deposit != null && (
            <div aria-label="What’s left to collect" style={{
              display: 'grid', gridTemplateColumns: '1fr auto', rowGap: 6, columnGap: 'var(--space-3)', fontVariantNumeric: 'tabular-nums',
              padding: 'var(--space-3) var(--space-4)', marginBottom: 'var(--space-4)',
              background: 'var(--bg-input)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', fontSize: '0.875rem',
            }}>
              <span style={{ color: 'var(--text-muted)' }}>Price</span><span style={{ fontWeight: 600, textAlign: 'right' }}>{formatMoney(total)}</span>
              <span style={{ color: 'var(--text-muted)' }}>Deposit paid</span><span style={{ fontWeight: 600, textAlign: 'right', color: 'var(--color-success)' }}>−{formatMoney(deposit)}</span>
              <span style={{ fontWeight: 600 }}>{left < -0.005 ? 'Over the price by' : 'Left to collect'}</span>
              <span style={{ fontWeight: 700, textAlign: 'right', fontSize: '1rem' }}>{Math.abs(left) < 0.005 ? '✓ Paid in full' : formatMoney(Math.abs(left))}</span>
            </div>
          )}

          {isFree && <p role="status" style={{ margin: '0 0 var(--space-4)', fontSize: '0.875rem', color: 'var(--text-muted)' }}>Free session. There’s no payment to record.</p>}
          {!isFree && (
            <div style={{ margin: '0 0 var(--space-4)' }} aria-describedby={error ? `${id}-error` : undefined}>
              <p id={labelId} style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-muted)', margin: '0 0 var(--space-2)' }}>
                {t('complete_payment_method')}
              </p>
              <PaymentMethodPicker splits={splits} total={total} labelledBy={labelId} onChange={rows => { setSplits(rows); setError(''); }} />
              {multiSplit && deposit != null && total > 0 && (
                <p style={{ margin: 'var(--space-2) 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>Split the whole {formatMoney(total)}, deposit included.</p>
              )}
            </div>
          )}

          {!recording && <label style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', minHeight: 44, cursor: 'pointer', fontSize: '0.875rem', color: 'var(--text-muted)' }}>
            <input
              type="checkbox"
              checked={followUp}
              onChange={e => setFollowUp(e.target.checked)}
              style={{ accentColor: 'var(--accent)', width: 18, height: 18, flexShrink: 0 }}
            />
            <span>{t('complete_followup')}</span>
          </label>}
        </fieldset>
      )}
      {error && <p id={`${id}-error`} role="alert" style={{ margin: 'var(--space-3) 0 0', fontSize: '0.875rem', color: 'var(--color-danger)' }}>{error}</p>}
    </Dialog>
  );
}

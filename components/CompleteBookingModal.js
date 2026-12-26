'use client';
import { useState, useId } from 'react';
import { useLanguage } from '@/lib/i18n';
import { elapsedLabel, suggestedMinutes } from '@/lib/walkin-length.mjs';
import Dialog from '@/components/ui/Dialog';
import Button from '@/components/ui/Button';
import Field, { Select } from '@/components/ui/Field';
import FinishSessionModal from '@/components/FinishSessionModal';
import { paymentRow } from '@/components/PaymentMethodPicker';
import PaymentStep from '@/components/PaymentStep';
import styles from './FinishSessionModal.module.css';
import { formatMoney } from '@/lib/format';

// mode="record": record what was paid for a booking that's already completed (no
// follow-up option); initialSplits prefill a correction; deposit (PaymentStep's depositOf)
// shows what the deposit did. openSince: when a walk-in whose
// length isn't known yet started; asks how long it took (onConfirm's fourth argument).
// bookingId: finishing a booking uses the app's steps (FinishSessionModal);
// onConfirm then gets (finalPrice, splits, false, durationMinutes, finish).
export default function CompleteBookingModal(props) {
  const { outcome = 'completed', mode = 'complete', bookingId, booking, onConfirm, onCancel, saving } = props;
  if (outcome === 'completed' && mode === 'complete' && (bookingId || booking?.id)) {
    return <FinishSessionModal bookingId={bookingId} booking={booking} saving={saving} onCancel={onCancel}
      onConfirm={(price, splits, minutes, finish) => onConfirm(price, splits, false, minutes, finish)} />;
  }
  return <PaymentModal {...props} />;
}

function PaymentModal({ outcome = 'completed', mode = 'complete', initialPrice, initialSplits, deposit, depositAmount, openSince = null, openUntil = null, onConfirm, onCancel, saving }) {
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

  const isNoShow = outcome === 'no_show';

  const total = parseFloat(finalPrice) || 0;
  // $0 typed in: a free session has no payment to record.
  const isFree = !recording && finalPrice.trim() !== '' && Number(finalPrice) === 0;
  const splitsTotal = splits.reduce((sum, s) => sum + (parseFloat(s.amount) || 0), 0);
  const multiSplit = splits.length > 1;
  const balanced = Math.abs(total - splitsTotal) < 0.01;
  // Older callers only know the amount of a paid deposit.
  const shownDeposit = deposit !== undefined ? deposit : Number(depositAmount) > 0 ? { amount: Number(depositAmount) } : undefined;

  function handleSubmit() {
    if (saving) return;
    if (isNoShow) { onConfirm(null, null, false); return; }

    if (isFree) { setError(''); onConfirm(0, [], followUp, openSince ? minutes : null); return; }

    if (!multiSplit) {
      if (!(total > 0)) { setError('Enter the final price.'); return; }
      if (!splits[0].method) { setError('Choose how the client paid.'); return; }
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
      maxWidth={isNoShow ? 440 : 480}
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
          <Button onClick={handleSubmit} loading={saving} loadingLabel={t('saving')}>{recording ? 'Save payment' : 'Finish session'}</Button>
        </>
      )}
    >
      {!isNoShow && (
        // The same payment step as Finish session (PaymentStep).
        <fieldset disabled={saving} className={styles.body} aria-describedby={error ? `${id}-error` : undefined}>
          {openSince && (
            <Field label="Session length">
              <Select value={minutes} onChange={e => setMinutes(Number(e.target.value))}>
                {Array.from({ length: 48 }, (_, i) => (i + 1) * 15).map(m => <option key={m} value={m}>{elapsedLabel(m)}</option>)}
              </Select>
            </Field>
          )}
          <PaymentStep id={id} price={finalPrice} onPrice={v => { setFinalPrice(v); setError(''); }}
            splits={splits} onSplits={rows => { setSplits(rows); setError(''); }} deposit={shownDeposit} allowFree={!recording} />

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

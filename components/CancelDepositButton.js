'use client';

import { useState } from 'react';
import Button from '@/components/ui/Button';
import { bookingActions } from '@/lib/bookingActions';
import { requestConfirmation, showError, showFeedback } from '@/lib/feedback';

// Asks, then cancels the booking's deposit (the appointment stays booked). Used by the
// button below and by the booking panel's ••• actions on phones. Resolves true if cancelled.
export async function cancelDeposit(bookingId, onCancelled) {
  const confirmed = await requestConfirmation({
    title: 'Cancel this deposit?',
    message: 'The client will no longer owe this deposit and the appointment will stay booked. Use this if the deposit is waived or they paid the full session price on arrival. Record any full payment when completing the session.',
    confirmLabel: 'Cancel deposit',
  });
  if (!confirmed) return false;
  try {
    await bookingActions.cancelDeposit(bookingId);
    onCancelled?.();
    window.dispatchEvent(new CustomEvent('booking-deposit-cancelled', { detail: { bookingId } }));
    showFeedback('Deposit cancelled. The appointment is still booked.', 'success');
    return true;
  } catch (error) { showError(error); return false; }
}

export default function CancelDepositButton({ bookingId, onCancelled, disabled = false, variant = 'secondary', className = '' }) {
  const [saving, setSaving] = useState(false);
  async function cancel() {
    if (saving) return;
    setSaving(true);
    try { await cancelDeposit(bookingId, onCancelled); }
    finally { setSaving(false); }
  }
  return <Button variant={variant} size="sm" className={className} loading={saving} loadingLabel="Cancelling…" disabled={disabled} onClick={cancel}>Cancel deposit</Button>;
}

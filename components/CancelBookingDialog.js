'use client';

// Cancel booking: says what will happen before it happens. The deposit (refunded
// automatically, sent back by the studio, or nothing to refund, from the server's cancel
// preview), the email to the client (with the reason), and the artist's notification.
// A few common reasons fill the box in one tap.
import { useEffect, useRef, useState } from 'react';
import Dialog from '@/components/ui/Dialog';
import Button from '@/components/ui/Button';
import Field, { Textarea } from '@/components/ui/Field';
import FirstTip from '@/components/FirstTip';
import { getCancelPreview } from '@/lib/api';
import { formatMoney } from '@/lib/format';

const REASONS = ['The client asked to cancel', 'The artist is unavailable', 'The studio is closed that day', 'Booked by mistake'];

function when(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  return `${d.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }).toLowerCase()}`;
}

/** What happens to the deposit, in a sentence. */
export function depositLine(preview, first) {
  if (!preview) return 'Checking the deposit…';
  if (preview.deposit === 'refund') {
    const amount = formatMoney(preview.refund_amount);
    if (!preview.paid_through_vanta) return `${first} paid the ${formatMoney(preview.deposit_amount || preview.refund_amount)} deposit to you directly, so send it back the way they paid. It stays in Needs action until you mark it sent.`;
    if (preview.fee_covered > 0) return `${first} gets ${amount} back automatically: the ${formatMoney(preview.deposit_amount)} deposit and the ${formatMoney(preview.fee_covered)} platform fee, which you cover.`;
    return `${first} gets their ${amount} deposit back automatically.`;
  }
  if (preview.deposit === 'kept') return `You keep the ${formatMoney(preview.deposit_amount)} deposit.`;
  return 'No deposit was paid, so there’s nothing to refund.';
}

export default function CancelBookingDialog({ bookingId, booking = null, saving, onConfirm, onCancel }) {
  const reasonRef = useRef(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);
  const [previewFailed, setPreviewFailed] = useState(false);

  useEffect(() => {
    let live = true;
    if (!bookingId) return undefined;
    getCancelPreview(bookingId).then(p => { if (live) setPreview(p); }).catch(() => { if (live) setPreviewFailed(true); });
    return () => { live = false; };
  }, [bookingId]);

  const name = booking?.requester_name || '';
  const first = name.trim().split(/\s+/)[0] || 'The client';
  const artistFirst = (booking?.artist_name || '').trim().split(/\s+/)[0];
  const meta = [when(booking?.chosen_time), booking?.artist_name].filter(Boolean).join(' · ');
  const hasEmail = Boolean(booking?.requester_email);

  function submit() {
    if (saving) return;
    if (!reason.trim()) { setError('Choose a reason or write one.'); reasonRef.current?.focus(); return; }
    setError('');
    onConfirm(reason.trim());
  }

  return (
    <Dialog
      title={name ? `Cancel ${first}’s booking` : 'Cancel this booking'}
      description={meta || undefined}
      onClose={onCancel}
      dismissDisabled={saving}
      initialFocusRef={reasonRef}
      maxWidth={460}
      footer={(
        <>
          <Button variant="secondary" onClick={onCancel} disabled={saving}>Keep booking</Button>
          <Button variant="danger" onClick={submit} loading={saving} loadingLabel="Cancelling…">Cancel booking</Button>
        </>
      )}
    >
      <FirstTip id="first-cancel" />
      <h3 style={st.heading}>What happens</h3>
      <ul style={st.list} aria-live="polite">
        <li style={st.item}>{previewFailed ? 'Couldn’t check the deposit. Any refund follows your cancellation policy.' : depositLine(preview, first)}</li>
        <li style={st.item}>{hasEmail ? `We email ${first} that it’s cancelled, with your reason.` : `${first} has no email address, so let them know yourself.`}</li>
        {artistFirst && <li style={st.item}>{artistFirst} gets a notification.</li>}
      </ul>
      <div style={st.reasons} role="group" aria-label="Common reasons">
        {REASONS.map(r => (
          <button key={r} type="button" aria-pressed={reason === r} style={{ ...st.reason, ...(reason === r ? st.reasonOn : null) }}
            onClick={() => { setReason(r); setError(''); }} disabled={saving}>{r}</button>
        ))}
      </div>
      <Field label={hasEmail ? `Reason (in the email to ${first})` : 'Reason'} required error={error}>
        <Textarea ref={reasonRef} rows={3} placeholder="Or write your own…" value={reason} disabled={saving}
          onChange={e => { setReason(e.target.value); if (error) setError(''); }} />
      </Field>
    </Dialog>
  );
}

const st = {
  heading: { margin: '0 0 6px', fontSize: 14, fontWeight: 600, color: 'var(--text)' },
  list: { margin: '0 0 16px', padding: '0 0 0 1.1em', display: 'grid', gap: 6 },
  item: { fontSize: 14, lineHeight: 1.5, color: 'var(--text-secondary)' },
  reasons: { display: 'flex', flexWrap: 'wrap', gap: 6, margin: '0 0 12px' },
  reason: { minHeight: 36, padding: '0 12px', borderRadius: 999, borderWidth: '1px', borderStyle: 'solid', borderColor: 'var(--border-strong)', background: 'transparent', color: 'var(--text-secondary)', font: 'inherit', fontSize: 13, fontWeight: 500, cursor: 'pointer', touchAction: 'manipulation' },
  reasonOn: { background: 'var(--text)', color: 'var(--bg-base)', borderColor: 'var(--text)' },
};

'use client';

// The two things a front desk does most, on every screen: New booking, and Walk-in now
// (client's name and email, an artist or whoever is free, started now and open-ended; the
// client then signs the consent form on their phone from a QR code).
import { useEffect, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import Dialog from '@/components/ui/Dialog';
import Button from '@/components/ui/Button';
import Field, { Input, Select } from '@/components/ui/Field';
import { getStudioArtists, startWalkInNow } from '@/lib/api';
import { validEmail, EMAIL_ERROR } from '@/lib/email.mjs';
import { showFeedback } from '@/lib/feedback';
import { ATTENTION_CHANGED_EVENT } from '@/components/GlobalBookingPanel';

export default function DeskActions({ onDone, compact = false }) {
  const [walkIn, setWalkIn] = useState(false);
  return (
    // The sidebar is narrow: one above the other there; side by side in the phone's More sheet.
    <div className="studio-desk-actions" style={{ display: 'grid', gridTemplateColumns: compact ? '1fr 1fr' : '1fr', gap: 6, padding: compact ? 0 : '0 0.75rem' }}>
      <button type="button" className="studio-button studio-button--sm" style={{ whiteSpace: 'nowrap' }} data-guide="new-booking-desk"
        onClick={() => { onDone?.(); window.dispatchEvent(new CustomEvent('vanta:open-new-appointment', { detail: {} })); }}>
        New booking
      </button>
      <button type="button" className="studio-button studio-button--secondary studio-button--sm" style={{ whiteSpace: 'nowrap' }} onClick={() => setWalkIn(true)}>
        Walk-in now
      </button>
      {walkIn && <WalkInNowDialog onClose={() => { setWalkIn(false); onDone?.(); }} />}
    </div>
  );
}

function WalkInNowDialog({ onClose }) {
  const [artists, setArtists] = useState([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [artistId, setArtistId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [started, setStarted] = useState(null);
  useEffect(() => { getStudioArtists('approved').then(d => setArtists(d.artists ?? [])).catch(() => {}); }, []);

  async function start(e) {
    e?.preventDefault();
    if (!name.trim()) { setError('Enter the client’s name.'); return; }
    if (!validEmail(email)) { setError(`Client email: ${EMAIL_ERROR}`); return; }
    setSaving(true); setError('');
    try {
      const result = await startWalkInNow({ name: name.trim(), email: email.trim(), phone: phone.trim(), artistId });
      setStarted(result);
      window.dispatchEvent(new Event('booking-created'));
      window.dispatchEvent(new Event(ATTENTION_CHANGED_EVENT));
      showFeedback(`${name.trim().split(' ')[0]} is in with ${result.artist_name || 'the artist'} now`, 'success');
    } catch (err) { setError(err.message); }
    finally { setSaving(false); }
  }

  if (started) {
    const first = name.trim().split(' ')[0];
    return (
      <Dialog title="Walk-in started" maxWidth={420} onClose={onClose}
        description={`${first} is in with ${started.artist_name || 'the artist'} from now. Ask them to scan this to sign the consent form on their phone.`}
        footer={<Button onClick={onClose}>Done</Button>}>
        {started.consent_url ? (
          <div style={{ display: 'grid', justifyItems: 'center', gap: 12 }}>
            <div style={{ padding: 12, background: '#fff', borderRadius: 12 }} aria-label="QR code for the consent form" role="img">
              <QRCodeCanvas value={started.consent_url} size={200} marginSize={2} />
            </div>
            <a href={started.consent_url} target="_blank" rel="noopener noreferrer" className="studio-link-button">Or open the form on this device</a>
          </div>
        ) : <p style={{ margin: 0, color: 'var(--text-muted)' }}>Send the consent form from the booking.</p>}
      </Dialog>
    );
  }

  return (
    <Dialog title="Walk-in now" maxWidth={440} onClose={onClose} dismissDisabled={saving}
      description="Starts now with no end time. You record how long it took when they’re done."
      footer={<>
        <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
        <Button onClick={start} loading={saving} loadingLabel="Starting…">Start walk-in</Button>
      </>}>
      <form onSubmit={start} style={{ display: 'grid', gap: 'var(--space-3)' }}>
        <Field label="Client name" required>
          <Input value={name} onChange={e => { setName(e.target.value); setError(''); }} autoFocus autoComplete="off" aria-label="Client name" />
        </Field>
        <Field label="Email" required hint="The consent form is linked to this booking.">
          <Input type="email" inputMode="email" autoCapitalize="none" value={email} onChange={e => { setEmail(e.target.value); setError(''); }} aria-label="Email" />
        </Field>
        <Field label="Phone">
          <Input type="tel" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="0412 345 678" aria-label="Phone" />
        </Field>
        <Field label="Artist">
          <Select value={artistId} onChange={e => setArtistId(e.target.value)} aria-label="Artist">
            <option value="">Whoever is free now</option>
            {artists.map(a => { const id = a.artistId ?? a.artist_id ?? a.id; return <option key={id} value={id}>{a.name}</option>; })}
          </Select>
        </Field>
        {error && <p role="alert" className="studio-field-error" style={{ margin: 0 }}>{error}</p>}
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}

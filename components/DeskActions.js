'use client';

// The two things a front desk does most, on every screen: New booking, and Walk-in now
// (the client, found in the client list or added, an artist or whoever is free, started now
// and open-ended; the client then signs the consent form on their phone from a QR code).
import { useEffect, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import Dialog from '@/components/ui/Dialog';
import Button from '@/components/ui/Button';
import Field, { Input, Select } from '@/components/ui/Field';
import PhoneInput from '@/components/ui/PhoneInput';
import ClientSearch from '@/components/ClientSearch';
import { getStudioArtists, startWalkInNow } from '@/lib/api';
import { useStudioClientList } from '@/lib/useNewAppointmentData';
import { formatPhone } from '@/lib/format';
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

const card = {
  display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem',
  background: 'var(--bg-input)', border: '1px solid var(--border)', borderRadius: 10, padding: '0.65rem 0.85rem',
};

function WalkInNowDialog({ onClose }) {
  const [artists, setArtists] = useState([]);
  const clients = useStudioClientList();
  // A regular is found in the client list; someone new is added with their details.
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [artistId, setArtistId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [started, setStarted] = useState(null);
  useEffect(() => { getStudioArtists('approved').then(d => setArtists(d.artists ?? [])).catch(() => {}); }, []);

  const clientName = picked ? picked.name : adding ? name.trim() : '';
  // The consent form goes to an email, so a client on file without one gets it here.
  const clientEmail = picked?.email || email.trim();

  function pick(client) {
    setPicked(client); setQuery(''); setEmail(''); setError('');
  }
  // "+ Add “Mia Carter” as a new client": what was typed fills in their name (or email or phone).
  function addNew(typed) {
    setPicked(null); setAdding(true); setQuery(''); setError('');
    if (typed.includes('@')) setEmail(typed);
    else if (/^[+\d][\d\s()-]{5,}$/.test(typed)) setPhone(typed);
    else setName(typed);
  }
  function backToSearch() {
    setAdding(false); setName(''); setEmail(''); setPhone(''); setError('');
  }

  async function start(e) {
    e?.preventDefault();
    if (!picked && !adding) { setError(query.trim() ? 'Choose the client from the list, or add them as a new client.' : 'Find the client, or add them as a new client.'); return; }
    if (!clientName) { setError('Enter the client’s name.'); return; }
    if (!validEmail(clientEmail)) { setError(`Client email: ${EMAIL_ERROR}`); return; }
    setSaving(true); setError('');
    try {
      const result = await startWalkInNow({ name: clientName, email: clientEmail, phone: picked ? (picked.phone ?? '') : phone, artistId });
      setStarted(result);
      window.dispatchEvent(new Event('booking-created'));
      window.dispatchEvent(new Event(ATTENTION_CHANGED_EVENT));
      showFeedback(`${clientName.split(' ')[0]} is in with ${result.artist_name || 'the artist'} now`, 'success');
    } catch (err) { setError(err.message); }
    finally { setSaving(false); }
  }

  if (started) {
    const first = clientName.split(' ')[0];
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
        {picked ? (<>
          <div className="studio-field">
            <span className="studio-field-label">Client</span>
            <div style={card}>
              <div style={{ minWidth: 0 }}>
                <span style={{ display: 'block', fontWeight: 600, color: 'var(--text)' }}>{picked.name}</span>
                <span style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-muted)', overflowWrap: 'anywhere' }}>{[picked.email, formatPhone(picked.phone)].filter(Boolean).join(' · ') || 'No contact details'}</span>
              </div>
              <button type="button" className="studio-link-button" onClick={() => { setPicked(null); setEmail(''); }} aria-label="Choose another client">Change</button>
            </div>
          </div>
          {!picked.email && (
            <Field label="Email" required hint="The consent form is linked to this booking.">
              <Input type="email" inputMode="email" autoCapitalize="none" value={email} onChange={e => { setEmail(e.target.value); setError(''); }} autoFocus />
            </Field>
          )}
        </>) : adding ? (<>
          <button type="button" className="studio-link-button" style={{ justifySelf: 'start' }} onClick={backToSearch}>← Search clients</button>
          <Field label="Client name" required>
            <Input value={name} onChange={e => { setName(e.target.value); setError(''); }} autoFocus={!name} autoComplete="off" />
          </Field>
          <Field label="Email" required hint="The consent form is linked to this booking.">
            <Input type="email" inputMode="email" autoCapitalize="none" value={email} onChange={e => { setEmail(e.target.value); setError(''); }} />
          </Field>
          <Field label="Phone">
            <PhoneInput value={phone} onChange={setPhone} />
          </Field>
        </>) : (
          <Field label="Client" required hint="Search by name, email or phone, or add someone new.">
            <ClientSearch clients={clients} query={query} onQueryChange={value => { setQuery(value); setError(''); }}
              onPick={pick} onAddNew={addNew} label="Client" placeholder="Search clients" inputClassName="studio-control" autoFocus />
          </Field>
        )}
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

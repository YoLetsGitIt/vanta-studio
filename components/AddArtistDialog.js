'use client';

// Add an artist who doesn't have the Vanta app yet: name, email and (optionally) mobile.
// They can be booked straight away; when they sign up with this email the profile, with
// its bookings and hours, becomes theirs. Also edits those details until they join.
import { useId, useState } from 'react';
import Dialog from '@/components/ui/Dialog';
import { addStudioArtist, inviteArtist, updateAddedArtist } from '@/lib/api';
import { validEmail, EMAIL_ERROR } from '@/lib/email.mjs';
import { tr } from '@/lib/form-i18n.mjs';
import styles from './AddArtistDialog.module.css';

const SERVICES = [
  { id: 'tattoo', label: 'Tattoo' },
  { id: 'piercing', label: 'Piercing' },
  { id: 'both', label: 'Both' },
];

export default function AddArtistDialog({ artist = null, onClose, onSaved }) {
  const editing = Boolean(artist);
  const id = useId();
  const [name, setName] = useState(artist?.name ?? '');
  const [email, setEmail] = useState(artist?.email ?? '');
  const [phone, setPhone] = useState(artist?.phone ?? '');
  const [service, setService] = useState('tattoo');
  const [sendInvite, setSendInvite] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState({});
  const [hasAccount, setHasAccount] = useState(false);
  const [invited, setInvited] = useState('');

  async function submit(event) {
    event.preventDefault();
    const errors = {};
    if (!name.trim()) errors.name = 'Enter their name.';
    if (!validEmail(email)) errors.email = tr(EMAIL_ERROR);
    setFieldError(errors);
    setError('');
    setHasAccount(false);
    if (Object.keys(errors).length) return;
    setBusy(true);
    try {
      if (editing) {
        await updateAddedArtist(artist.artistId, { name: name.trim(), email: email.trim(), phone: phone.trim() });
        onSaved?.({ name: name.trim() });
        return;
      }
      const { artistId } = await addStudioArtist({ name: name.trim(), email: email.trim(), phone: phone.trim(), serviceType: service });
      let inviteFailed = false;
      if (sendInvite) {
        try { await inviteArtist(email.trim()); } catch { inviteFailed = true; }
      }
      onSaved?.({ artistId, name: name.trim(), invited: sendInvite && !inviteFailed, inviteFailed });
    } catch (e) {
      if (e.code === 'has_account') setHasAccount(true);
      setError(e.message || 'Could not add the artist.');
    } finally {
      setBusy(false);
    }
  }

  async function inviteInstead() {
    setBusy(true);
    try {
      await inviteArtist(email.trim());
      setInvited(email.trim());
      setError('');
      setHasAccount(false);
    } catch (e) {
      setError(e.message || 'Could not send the invite.');
    } finally {
      setBusy(false);
    }
  }

  const footer = invited ? (
    <button type="button" className="studio-button" onClick={onClose}>Done</button>
  ) : (
    <>
      <button type="button" className="studio-button studio-button--ghost" onClick={onClose} disabled={busy}>Cancel</button>
      <button type="submit" form={`${id}-form`} className="studio-button" disabled={busy} aria-busy={busy || undefined}>
        {busy ? 'Saving…' : editing ? 'Save' : 'Add artist'}
      </button>
    </>
  );

  return (
    <Dialog
      title={editing ? `Edit ${artist.name || 'artist'}` : 'Add an artist'}
      description={editing
        ? 'You can change these until they join Vanta. After that, their details are theirs.'
        : 'You can book them straight away. When they sign up to Vanta with this email, the profile, its bookings and hours become theirs.'}
      onClose={onClose}
      maxWidth={480}
      footer={footer}
    >
      {invited ? (
        <p role="status" className={styles.done}>Invite sent to {invited}. They’ll join your studio when they enter the code in the Vanta app.</p>
      ) : (
        <form id={`${id}-form`} className={styles.form} onSubmit={submit} noValidate>
          <div className="studio-field">
            <label htmlFor={`${id}-name`} className="studio-field-label">Name</label>
            <input id={`${id}-name`} className="studio-control" value={name} onChange={e => setName(e.target.value)} autoComplete="off" aria-invalid={fieldError.name ? true : undefined} aria-describedby={fieldError.name ? `${id}-name-error` : undefined} />
            {fieldError.name && <span id={`${id}-name-error`} className="studio-field-error">{fieldError.name}</span>}
          </div>
          <div className="studio-field">
            <label htmlFor={`${id}-email`} className="studio-field-label">Email</label>
            <input id={`${id}-email`} className="studio-control" type="email" inputMode="email" autoCapitalize="none" autoCorrect="off" value={email} onChange={e => setEmail(e.target.value)} autoComplete="off" aria-invalid={fieldError.email ? true : undefined} aria-describedby={`${id}-email-hint${fieldError.email ? ` ${id}-email-error` : ''}`} />
            <span id={`${id}-email-hint`} className="studio-field-hint">The email they’ll sign up to Vanta with.</span>
            {fieldError.email && <span id={`${id}-email-error`} className="studio-field-error">{fieldError.email}</span>}
          </div>
          <div className="studio-field">
            <label htmlFor={`${id}-phone`} className="studio-field-label">Mobile <span className={styles.optional}>(optional)</span></label>
            <input id={`${id}-phone`} className="studio-control" type="tel" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} autoComplete="off" />
          </div>
          {!editing && (
            <div className="studio-field" role="group" aria-labelledby={`${id}-service`}>
              <span id={`${id}-service`} className="studio-field-label">What they do</span>
              <div className={styles.segmented}>
                {SERVICES.map(option => (
                  <button key={option.id} type="button" aria-pressed={service === option.id} onClick={() => setService(option.id)}>{option.label}</button>
                ))}
              </div>
            </div>
          )}
          {!editing && (
            <label className={styles.check}>
              <input type="checkbox" checked={sendInvite} onChange={e => setSendInvite(e.target.checked)} />
              <span>Email them your studio code, so they can join in the Vanta app</span>
            </label>
          )}
          {error && (
            <div role="alert" className={styles.error}>
              <p>{error}</p>
              {hasAccount && <button type="button" className="studio-button studio-button--secondary studio-button--sm" onClick={inviteInstead} disabled={busy}>Email them an invite</button>}
            </div>
          )}
        </form>
      )}
    </Dialog>
  );
}

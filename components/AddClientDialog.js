'use client';

// Add one client by hand: a name and an email or mobile. If they're already in the client
// list (same email or mobile), that client is opened instead of making a second one.
import { useId, useState } from 'react';
import Dialog from '@/components/ui/Dialog';
import { ensureStudioClient } from '@/lib/api';
import { validEmail, EMAIL_ERROR } from '@/lib/email.mjs';
import { tr } from '@/lib/form-i18n.mjs';
import styles from './AddArtistDialog.module.css';

export default function AddClientDialog({ onClose, onSaved }) {
  const id = useId();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState({});

  async function submit(event) {
    event.preventDefault();
    const errors = {};
    if (!name.trim()) errors.name = 'Enter their name.';
    if (email.trim() && !validEmail(email)) errors.email = tr(EMAIL_ERROR);
    if (!email.trim() && !phone.trim()) errors.email = 'Add an email or a mobile number, so you can reach them.';
    setFieldError(errors);
    setError('');
    if (Object.keys(errors).length) return;
    setBusy(true);
    try {
      const { client } = await ensureStudioClient(name.trim(), email.trim(), phone.trim());
      onSaved?.(client);
    } catch (e) {
      setError(e.message || 'Could not add the client.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      title="Add a client"
      description="Clients who book are added for you. Add someone here to keep their details before they book."
      onClose={onClose}
      maxWidth={480}
      footer={(
        <>
          <button type="button" className="studio-button studio-button--ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" form={`${id}-form`} className="studio-button" disabled={busy} aria-busy={busy || undefined}>{busy ? 'Saving…' : 'Add client'}</button>
        </>
      )}
    >
      <form id={`${id}-form`} className={styles.form} onSubmit={submit} noValidate>
        <div className="studio-field">
          <label htmlFor={`${id}-name`} className="studio-field-label">Name</label>
          <input id={`${id}-name`} className="studio-control" value={name} onChange={e => setName(e.target.value)} autoComplete="off" aria-invalid={fieldError.name ? true : undefined} aria-describedby={fieldError.name ? `${id}-name-error` : undefined} />
          {fieldError.name && <span id={`${id}-name-error`} className="studio-field-error">{fieldError.name}</span>}
        </div>
        <div className="studio-field">
          <label htmlFor={`${id}-email`} className="studio-field-label">Email</label>
          <input id={`${id}-email`} className="studio-control" type="email" inputMode="email" autoCapitalize="none" autoCorrect="off" value={email} onChange={e => setEmail(e.target.value)} autoComplete="off" aria-invalid={fieldError.email ? true : undefined} aria-describedby={fieldError.email ? `${id}-email-error` : undefined} />
          {fieldError.email && <span id={`${id}-email-error`} className="studio-field-error">{fieldError.email}</span>}
        </div>
        <div className="studio-field">
          <label htmlFor={`${id}-phone`} className="studio-field-label">Mobile</label>
          <input id={`${id}-phone`} className="studio-control" type="tel" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} autoComplete="off" />
        </div>
        {error && <div role="alert" className={styles.error}><p>{error}</p></div>}
      </form>
    </Dialog>
  );
}

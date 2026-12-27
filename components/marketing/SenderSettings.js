'use client';

import { useLanguage } from '@/lib/i18n';

import { useEffect, useState } from 'react';
import Button from '@/components/ui/Button';
import Field, { Input, Textarea, Select } from '@/components/ui/Field';
import { saveMarketingSettings } from '@/lib/api';
import { showFeedback } from '@/lib/feedback';
import styles from './marketing.module.css';
import MailboxConnections from './MailboxConnections';
import { validEmail, EMAIL_ERROR } from '@/lib/email.mjs';

// The address the studio's emails go out from, in words, or null when not set up.
export function senderSummary(settings, mt) {
  if (!settings) return null;
  if (['gmail', 'outlook'].includes(settings.sender_provider)) return settings.mailbox_email || null;
  if (settings.domain_status === 'verified') return `${settings.from_local || 'hello'}@${settings.domain}`;
  return settings.reply_to ? mt('Vanta’s shared address, with replies going to {email}', { email: settings.reply_to }) : null;
}

// Settings → Communication → Email sender: the studio sends from its own Gmail. Until one
// is connected, emails go out from Vanta's address under the studio's name. (Sending
// from a studio domain through Vanta is still supported by the server for studios set
// up before, but isn't offered here for now.)
export default function SenderSettings({ settings = {}, onSaved, onReload }) {
  const { t: mt } = useLanguage();
  const [form, setForm] = useState(settings);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [connections, setConnections] = useState([]);
  const mailbox = ['gmail', 'outlook'].includes(form.sender_provider);
  const dirty = JSON.stringify(form) !== JSON.stringify(settings);
  const set = patch => setForm(prev => ({ ...prev, ...patch }));

  useEffect(() => { setForm(settings); }, [settings]);

  // With a Gmail connected, it's what the studio sends from: nothing extra to choose.
  useEffect(() => {
    if (!mailbox && connections[0]) set({ sender_provider: connections[0].provider });
  }, [mailbox, connections]);

  async function save() {
    if (form.reply_to?.trim() && !validEmail(form.reply_to)) { setError(`Reply-to email: ${EMAIL_ERROR}`); return; }
    setSaving(true); setError('');
    try {
      const res = await saveMarketingSettings(form);
      showFeedback(mt("Sender settings saved."), 'success');
      onSaved(res.settings);
    } catch (err) { setError(err.message); }
    finally { setSaving(false); }
  }

  const sendingFrom = ['gmail', 'outlook'].includes(settings.sender_provider) ? settings.mailbox_email : null;
  return (
    <>
      <section className={styles.card} aria-labelledby="sender-method">
        <div className={styles.sectionHead}>
          <h2 className={styles.cardTitle} id="sender-method">{mt("Send from your Gmail")}</h2>
          <span className={`${styles.pill} ${sendingFrom ? styles.pillOn : ''}`}>{sendingFrom ? mt("Connected") : mt("Not connected")}</span>
        </div>
        <p className={styles.desc}>
          {sendingFrom
            ? <>{mt("Emails to your clients come from")} <strong>{sendingFrom}</strong>{mt(", and replies land in that inbox.")}</>
            : mt("Connect your studio’s Gmail so emails to clients come from your own address. Until then, they come from Vanta under your studio’s name.")}
        </p>
        <p className={styles.hint}>{mt("Gmail sends up to about 100 emails a day.")}</p>
      </section>

      <MailboxConnections onChanged={onReload} onConnections={setConnections} />

      <section className={styles.card} aria-labelledby="sender-id">
        <div>
          <h2 className={styles.cardTitle} id="sender-id">{mt("Sender details")}</h2>
          <p className={styles.desc}>{mt("What clients see in their inbox, and where their replies go.")}</p>
        </div>
        {connections.length > 0 && (
          <Field label={mt("Send from")}><Select value={mailbox ? form.sender_provider : ''} onChange={e => set({ sender_provider: e.target.value })}>
            {connections.map(c => <option key={c.provider} value={c.provider}>{c.provider === 'gmail' ? mt("Gmail") : mt("Outlook")} · {c.email}</option>)}
            {mailbox && !connections.some(c => c.provider === form.sender_provider) && <option value={form.sender_provider}>{form.sender_provider === 'gmail' ? mt("Gmail") : mt("Outlook")} {mt("· reconnect required")}</option>}
          </Select></Field>
        )}
        <div className={styles.row}>
          <Field label={mt("Sender name")} hint={mt("Defaults to your studio name.")}><Input value={form.from_name} maxLength={100} onChange={e => set({ from_name: e.target.value })} /></Field>
          <Field label={mt("Reply-to email")} hint={mailbox ? mt("Optional. Replies go to your connected Gmail when left blank.") : mt("Optional. Where client replies land.")}><Input type="email" value={form.reply_to} onChange={e => set({ reply_to: e.target.value })} /></Field>
        </div>
        <Field label={mt("Postal address for the email footer")} hint={mt("Shown at the bottom of marketing emails. Recommended.")}>
          <Textarea rows={2} value={form.footer_address} maxLength={300} onChange={e => set({ footer_address: e.target.value })} />
        </Field>
        {error && <p className={styles.error} role="alert">{error}</p>}
        {/* Like every Settings card: Unsaved changes · Discard · Save, only once something changed. */}
        {dirty && (
          <div className="settings-savebar" role="group" aria-label={mt("Unsaved changes")}>
            <span className="settings-savebar-note">{mt("Unsaved changes")}</span>
            <Button size="sm" variant="secondary" onClick={() => { setError(''); setForm(settings); }} disabled={saving}>{mt("Discard")}</Button>
            <Button size="sm" onClick={save} loading={saving} loadingLabel={mt("Saving…")}>{mt("Save")}</Button>
          </div>
        )}
      </section>
    </>
  );
}

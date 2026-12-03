'use client';

import { useEffect, useState } from 'react';
import { getConsentCopySetting, updateConsentCopySetting } from '@/lib/api';
import { showFeedback } from '@/lib/feedback';
import { validEmail, EMAIL_ERROR } from '@/lib/email.mjs';

// Settings → Consent form: email the studio a PDF of every consent form a client signs.
// Off until the studio turns it on. The address is the studio's account email unless
// it gives another one.
export default function ConsentCopySettings({ styles: s }) {
  const [setting, setSetting] = useState(null); // { enabled, email, account_email }
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    getConsentCopySetting()
      .then(data => { if (live) { setSetting(data); setAddress(data.email ?? ''); } })
      .catch(() => { if (live) setError('Couldn’t load this setting. Refresh to try again.'); });
    return () => { live = false; };
  }, []);

  async function save(next) {
    setSaving(true); setError('');
    try {
      const data = await updateConsentCopySetting(next);
      setSetting(data); setAddress(data.email ?? '');
      showFeedback(data.enabled ? 'Signed forms will be emailed to you.' : 'Signed forms won’t be emailed.', 'success');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const on = !!setting?.enabled;
  const changed = setting && address.trim().toLowerCase() !== (setting.email ?? '');
  const sendsTo = setting?.email || setting?.account_email;

  return (
    <section className="settings-span-12" style={s.card} aria-labelledby="consent-copy-title">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 id="consent-copy-title" style={s.sectionTitle}>Email signed forms to the studio</h2>
          <p style={{ ...s.sectionDesc, margin: '4px 0 0' }}>
            Each time a client signs your consent form, we email you a PDF of the full signed form. It’s also kept on the client here.
          </p>
        </div>
        <button
          type="button" role="switch" aria-checked={on} aria-labelledby="consent-copy-title"
          disabled={!setting || saving}
          onClick={() => save({ enabled: !on, email: setting.email ?? '' })}
          style={{ width: 52, height: 44, padding: 0, border: 0, background: 'transparent', cursor: !setting || saving ? 'not-allowed' : 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
        >
          <span aria-hidden="true" style={{ display: 'block', flex: 'none', boxSizing: 'border-box', width: 44, height: 24, borderRadius: 999, border: '1px solid var(--switch-edge)', background: on ? 'var(--switch-on)' : 'var(--switch-off)', position: 'relative', transition: 'background 0.2s' }}>
            <span style={{ position: 'absolute', top: 2, left: 2, transform: on ? 'translateX(20px)' : 'translateX(0)', width: 18, height: 18, borderRadius: '50%', background: 'var(--switch-thumb)', boxShadow: '0 1px 3px rgba(0,0,0,0.65)', transition: 'transform 0.2s' }} />
          </span>
        </button>
      </div>

      {on && (
        <form
          noValidate
          style={{ display: 'flex', flexDirection: 'column', gap: 8, borderTop: '1px solid var(--border)', paddingTop: 14 }}
          onSubmit={event => { event.preventDefault(); if (!changed) return; if (!validEmail(address)) { setError(EMAIL_ERROR); return; } save({ enabled: true, email: address.trim() }); }}
        >
          <label htmlFor="consent-copy-email" style={s.label}>Send to</label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              id="consent-copy-email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false}
              style={{ ...s.input, flex: '1 1 240px', minWidth: 0 }}
              value={address} onChange={e => setAddress(e.target.value)}
              placeholder={setting.account_email || 'studio@example.com'}
              aria-describedby="consent-copy-hint"
            />
            {changed && <button type="submit" style={{ ...s.saveBtn, alignSelf: 'stretch', marginTop: 0 }} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>}
          </div>
          <p id="consent-copy-hint" style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
            {sendsTo && <>Forms go to <strong style={{ color: 'var(--text)', fontWeight: 600 }}>{sendsTo}</strong>{setting.email ? '. ' : ', your account email. '}</>}
            {setting.email ? 'Clear the address to use your account email instead. ' : 'Enter another address to send them there instead. '}
            They include clients’ personal and health details, so use an inbox only your team can read.
          </p>
        </form>
      )}
      {error && <p role="alert" style={{ margin: 0, fontSize: '0.8rem', color: 'var(--color-danger)' }}>{error}</p>}
    </section>
  );
}

'use client';

import { useEffect, useState } from 'react';
import { getPostAppointmentSettings, savePostAppointmentSettings } from '@/lib/api';
import Button from '@/components/ui/Button';
import Field, { Input, Textarea } from '@/components/ui/Field';
import { SkeletonBar } from '@/components/ui/DetailParts';

// Settings → After appointment: ask for a review, offer a tip, send aftercare.
// Rough first cut: settings are saved, but nothing is sent to clients yet.
export default function PostAppointmentSettings({ styles: s }) {
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  async function load() {
    setError('');
    try { const value = await getPostAppointmentSettings(); setSaved(value); setDraft(value); }
    catch (err) { setError(err.message); }
  }
  useEffect(() => { load(); }, []);

  const set = (key, value) => { setDraft(d => ({ ...d, [key]: value })); setNotice(''); };
  const dirty = draft && saved && JSON.stringify(draft) !== JSON.stringify(saved);

  async function save(e) {
    e.preventDefault();
    setSaving(true); setError(''); setNotice('');
    try { const value = await savePostAppointmentSettings(draft); setSaved(value); setDraft(value); setNotice('Saved'); }
    catch (err) { setError(err.message); }
    finally { setSaving(false); }
  }

  if (!draft) {
    return (
      <div className="settings-span-12 settings-cell">
        {error
          ? <section style={s.card}><p role="alert" style={s.errorText}>{error}</p><Button size="sm" variant="secondary" onClick={load}>Try again</Button></section>
          : <section style={s.card} role="status" aria-busy="true" aria-label="Loading after-appointment settings…">
              {[0, 1, 2].map(i => <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}><SkeletonBar w="25%" h={16} /><SkeletonBar w="60%" h={12} /></div>)}
            </section>}
      </div>
    );
  }

  const tipText = (draft.tip_percents || []).join(', ');

  return (
    <form onSubmit={save} className="settings-span-12" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <p role="note" style={{ margin: 0, padding: '0.75rem 1rem', borderRadius: 10, border: '1px solid var(--color-warning-border)', background: 'var(--color-warning-surface)', color: 'var(--text)', fontSize: '0.9rem', lineHeight: 1.5 }}>
        Coming soon: these settings are saved, but clients aren't sent anything yet.
      </p>

      <section style={s.card}>
        <Toggle s={s} title="Ask for a review" desc="After the appointment, clients get a link to rate it out of 5 and leave a comment. Low ratings only go to you." on={draft.reviews_enabled} onChange={v => set('reviews_enabled', v)} />
        {draft.reviews_enabled && <>
          <Field label="When to ask" hint="Hours after the appointment ends (1 to 168).">
            <Input type="number" inputMode="numeric" min={1} max={168} value={draft.review_delay_hours} onChange={e => set('review_delay_hours', Number(e.target.value))} style={{ maxWidth: 160 }} />
          </Field>
          <Field label="Google review link" hint="Optional. Clients who rate 4 or 5 stars are offered it.">
            <Input type="url" inputMode="url" placeholder="https://g.page/r/…" value={draft.review_google_url} onChange={e => set('review_google_url', e.target.value)} />
          </Field>
        </>}
      </section>

      <section style={s.card}>
        <Toggle s={s} title="Offer tips" desc="The same page lets clients add a tip by card, as a share of the session price or an amount they choose." on={draft.tips_enabled} onChange={v => set('tips_enabled', v)} />
        {draft.tips_enabled && <>
          <Field label="Tip buttons (%)" hint="Up to 4, separated by commas.">
            <Input inputMode="numeric" value={tipText} onChange={e => set('tip_percents', e.target.value.split(',').map(v => parseInt(v.trim(), 10)).filter(n => !Number.isNaN(n)))} style={{ maxWidth: 220 }} />
          </Field>
          <Field label="Tips go to">
            <select className="studio-control" value={draft.tips_to} onChange={e => set('tips_to', e.target.value)} style={{ maxWidth: 260 }}>
              <option value="artist">The artist who did the work</option>
              <option value="studio">The studio</option>
            </select>
          </Field>
        </>}
      </section>

      <section style={s.card}>
        <Toggle s={s} title="Send aftercare" desc="Sent to the client when the booking is marked complete, with the instructions for their session type." on={draft.aftercare_enabled} onChange={v => set('aftercare_enabled', v)} />
        {draft.aftercare_enabled && <>
          <Field label="Tattoo aftercare">
            <Textarea rows={6} maxLength={10000} value={draft.aftercare_tattoo} onChange={e => set('aftercare_tattoo', e.target.value)} placeholder="Leave the wrap on for 2–4 hours, then wash gently with unscented soap…" />
          </Field>
          <Field label="Piercing aftercare">
            <Textarea rows={6} maxLength={10000} value={draft.aftercare_piercing} onChange={e => set('aftercare_piercing', e.target.value)} placeholder="Clean twice a day with saline spray. Don't twist the jewellery…" />
          </Field>
          <Field label="Aftercare pamphlet link" hint="Optional. A link to your own PDF or web page.">
            <Input type="url" inputMode="url" placeholder="https://" value={draft.aftercare_link} onChange={e => set('aftercare_link', e.target.value)} />
          </Field>
        </>}
      </section>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <Button type="submit" loading={saving} loadingLabel="Saving…" disabled={!dirty}>Save</Button>
        {notice && <span role="status" style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>{notice}</span>}
        {error && <p role="alert" style={s.errorText}>{error}</p>}
      </div>
    </form>
  );
}

function Toggle({ s, title, desc, on, onChange }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16 }}>
      <div style={{ minWidth: 0 }}>
        <h2 style={s.sectionTitle}>{title}</h2>
        <p style={s.sectionDesc}>{desc}</p>
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label={title} onClick={() => onChange(!on)} style={s.switchBtn}>
        <span aria-hidden="true" style={{ ...s.switchTrack, background: on ? 'var(--switch-on)' : 'var(--switch-off)' }}>
          <span style={{ ...s.switchThumb, transform: on ? 'translateX(16px)' : 'translateX(0)' }} />
        </span>
      </button>
    </div>
  );
}

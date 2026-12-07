'use client';

import { useEffect, useState } from 'react';
import { getPostAppointmentSettings, savePostAppointmentSettings, uploadMarketingPhoto } from '@/lib/api';
import ConsentFormEditor from '@/components/forms/ConsentFormEditor';
import Button from '@/components/ui/Button';
import Field, { Input } from '@/components/ui/Field';
import { SkeletonBar } from '@/components/ui/DetailParts';

// Settings → After appointment: ask for a review, accept optional tips, send aftercare.
// Rough first cut: settings are saved, but nothing is sent to clients yet.
const PAGES = [
  { id: 'tattoo', key: 'aftercare_tattoo', label: 'Tattoo' },
  { id: 'piercing', key: 'aftercare_piercing', label: 'Piercing' },
];

// Starter aftercare pages. Common general advice; studios edit them to match how they work.
const h = label => ({ type: 'heading', label });
const p = label => ({ type: 'paragraph', label });
const n = label => ({ type: 'note', label });
const TEMPLATES = {
  tattoo: {
    title: 'Caring for your new tattoo',
    blocks: [
      h('The first day'),
      p('Leave the wrap on for as long as your artist told you (usually 2–4 hours, or longer for a second-skin bandage).'),
      p('Wash your hands, then gently wash the tattoo with lukewarm water and a fragrance-free soap. Pat it dry with a clean paper towel.'),
      h('The next 2–4 weeks'),
      p('Wash it 2–3 times a day and put on a thin layer of fragrance-free moisturiser. Less is more: it shouldn’t look shiny or wet.'),
      p('Peeling and itching are normal. Don’t pick, scratch or peel the flakes.'),
      n('No swimming, baths, saunas or direct sun until it has fully healed. After that, use SPF 50 to keep it bright.'),
      h('When to get in touch'),
      p('Some redness and swelling for a few days is normal. If it gets worse, feels hot, oozes, or you feel unwell, see a doctor and let us know.'),
    ],
  },
  piercing: {
    title: 'Caring for your new piercing',
    blocks: [
      h('Cleaning'),
      p('Spray sterile saline (wound wash) on the piercing twice a day. Leave it for a minute, then gently pat dry with clean gauze or a paper towel.'),
      p('Don’t twist or move the jewellery. Skip alcohol, hydrogen peroxide, tea tree oil and ointments.'),
      h('Day to day'),
      p('Wash your hands before touching it. Keep hair, phones, hats and headphones clean, and try not to sleep on it.'),
      n('No pools, ocean, spas or baths until it has healed.'),
      h('Healing time'),
      p('It depends on the placement: about 6–8 weeks for a lobe, and 6–12 months for cartilage. Don’t change the jewellery until we’ve checked it.'),
      p('If it gets very red, hot, swollen or painful, or you feel unwell, see a doctor and let us know. Don’t take the jewellery out unless you’re told to.'),
    ],
  },
};
const fromTemplate = id => ({
  title: TEMPLATES[id].title,
  blocks: TEMPLATES[id].blocks.map((b, i) => ({ ...b, id: `t_${Date.now()}_${i}` })),
});

export default function PostAppointmentSettings({ styles: s, bg, accent, studioName }) {
  const [page, setPage] = useState('tattoo');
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
  const current = PAGES.find(p => p.id === page);
  const doc = draft?.[current.key] || { title: '', blocks: [] };
  const setDoc = changes => set(current.key, { ...doc, ...changes });
  const [confirmTemplate, setConfirmTemplate] = useState(false);
  const useTemplate = () => { set(current.key, fromTemplate(page)); setConfirmTemplate(false); };
  const empty = !doc.title && doc.blocks.length === 0;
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
        In production: we're still building this. Set it up now and it'll be ready to go when it launches. Clients won't receive anything until then.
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
        <Toggle s={s} title="Accept tips" desc="Clients who'd like to say thanks can add an optional tip by card on the same page. It's never asked for or added to their bill." on={draft.tips_enabled} onChange={v => set('tips_enabled', v)} />
        {draft.tips_enabled && <>
          <Field label="Suggested amounts (%)" hint="Up to 4, separated by commas. Clients can also enter their own amount or skip.">
            <Input inputMode="numeric" value={tipText} onChange={e => set('tip_percents', e.target.value.split(',').map(v => parseInt(v.trim(), 10)).filter(n => !Number.isNaN(n)))} style={{ maxWidth: 220 }} />
          </Field>
          <Field label="Who receives tips">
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
          <div role="tablist" aria-label="Aftercare page" style={{ display: 'inline-flex', gap: 4, padding: 3, borderRadius: 10, background: 'var(--bg-input)', border: '1px solid var(--border)', alignSelf: 'flex-start' }}>
            {PAGES.map(p => {
              const count = (draft[p.key]?.blocks || []).length;
              return (
                <button key={p.id} type="button" role="tab" aria-selected={page === p.id} onClick={() => { setPage(p.id); setConfirmTemplate(false); }}
                  style={{ font: 'inherit', fontSize: '0.85rem', fontWeight: 600, padding: '0.4rem 0.9rem', borderRadius: 8, border: 0, cursor: 'pointer', touchAction: 'manipulation',
                    background: page === p.id ? 'var(--bg-card)' : 'transparent', color: page === p.id ? 'var(--text)' : 'var(--text-muted)',
                    boxShadow: page === p.id ? '0 1px 2px rgba(0,0,0,0.08)' : 'none' }}>
                  {p.label}{count ? '' : ' · empty'}
                </button>
              );
            })}
          </div>
          <p style={{ ...s.sectionDesc, margin: 0 }}>This is what {current.label.toLowerCase()} clients get. Click anything to change it, use + to add text, notes or images, and drag to reorder.</p>
          {empty ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', padding: '0.75rem 1rem', borderRadius: 10, border: '1px dashed var(--border)' }}>
              <span style={{ fontSize: '0.9rem', color: 'var(--text-muted)', minWidth: 0 }}>Start from our {current.label.toLowerCase()} aftercare and change it to suit you, or build your own below.</span>
              <Button size="sm" onClick={useTemplate}>Use the starter</Button>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap', fontSize: '0.85rem' }}>
              {confirmTemplate ? <>
                <span style={{ color: 'var(--text-muted)' }}>Replace this page with the starter?</span>
                <Button size="sm" variant="secondary" onClick={() => setConfirmTemplate(false)}>Keep mine</Button>
                <Button size="sm" variant="danger" onClick={useTemplate}>Replace</Button>
              </> : (
                <Button size="sm" variant="ghost" onClick={() => setConfirmTemplate(true)}>Start over from the starter</Button>
              )}
            </div>
          )}
          <ConsentFormEditor
            key={page}
            variant="aftercare"
            name={doc.title}
            onName={title => setDoc({ title })}
            fields={doc.blocks}
            onFields={blocks => setDoc({ blocks })}
            onUpload={uploadMarketingPhoto}
            bg={bg}
            accent={accent}
            studioName={studioName}
          />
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

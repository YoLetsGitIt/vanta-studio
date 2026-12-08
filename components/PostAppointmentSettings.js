'use client';

import { useEffect, useRef, useState } from 'react';
import { getPostAppointmentSettings, savePostAppointmentSettings, uploadMarketingPhoto, uploadAftercarePdf, previewAftercarePdf, previewPostAppointmentEmail } from '@/lib/api';
import ConsentFormEditor from '@/components/forms/ConsentFormEditor';
import Button from '@/components/ui/Button';
import Field, { Input } from '@/components/ui/Field';
import { SkeletonBar } from '@/components/ui/DetailParts';

// Settings → After appointment: the post-appointment email. Review, optional tip and
// aftercare all go in ONE email, each part only when it's on.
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
// Aftercare for a session type is exactly one of these.
const SOURCES = [
  { id: 'build', label: 'Build a page', hint: 'We turn it into a PDF for you' },
  { id: 'pdf', label: 'Upload a PDF', hint: 'Your own pamphlet' },
  { id: 'link', label: 'Web link', hint: 'A page on your website' },
];
const sourceOf = doc => doc?.source || 'build';
const isEmpty = doc => {
  const src = sourceOf(doc);
  if (src === 'pdf') return !doc?.pdf_url;
  if (src === 'link') return !doc?.link?.trim();
  return !doc?.title && !(doc?.blocks || []).length;
};

const fromTemplate = id => ({
  source: 'build',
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
  const source = sourceOf(doc);
  const empty = !doc.title && (doc.blocks || []).length === 0;
  const [busy, setBusy] = useState('');
  const [fileError, setFileError] = useState('');
  const pdfInput = useRef(null);
  async function pickPdf(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy('upload'); setFileError('');
    try { setDoc({ pdf_url: await uploadAftercarePdf(file), pdf_name: file.name }); }
    catch (err) { setFileError(err.message); }
    finally { setBusy(''); }
  }
  async function previewPdf() {
    setBusy('preview'); setFileError('');
    // Open the tab now so pop-up blockers allow it, then point it at the PDF.
    const tab = window.open('', '_blank');
    try {
      const url = URL.createObjectURL(await previewAftercarePdf(doc));
      if (tab) tab.location.href = url; else window.location.href = url;
    } catch (err) { tab?.close(); setFileError(err.message); }
    finally { setBusy(''); }
  }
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
  const parts = [
    draft.aftercare_enabled && 'aftercare',
    draft.reviews_enabled && 'a review request',
    draft.tips_enabled && 'an optional tip',
  ].filter(Boolean);

  return (
    <form onSubmit={save} className="settings-span-12" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <p role="note" style={{ margin: 0, padding: '0.75rem 1rem', borderRadius: 10, border: '1px solid var(--color-warning-border)', background: 'var(--color-warning-surface)', color: 'var(--text)', fontSize: '0.9rem', lineHeight: 1.5 }}>
        In production: we're still building this. Set it up now and it'll be ready to go when it launches. Clients won't receive anything until then.
      </p>

      <section style={s.card}>
        <Toggle s={s} title="Post-appointment email"
          desc={draft.email_enabled
            ? `One email to the client after their appointment, with whichever parts below you turn on. ${parts.length ? `Right now it has: ${parts.join(', ')}.` : 'Turn on at least one part to send it.'}`
            : 'Optional. Turn it on to email clients after their appointment with aftercare, a review request or an optional tip.'}
          on={!!draft.email_enabled} onChange={v => set('email_enabled', v)} />
        {draft.email_enabled && <Field label="When to send" hint="After the booking is marked complete.">
          <select className="studio-control" value={draft.email_delay_hours ?? 2} onChange={e => set('email_delay_hours', Number(e.target.value))} style={{ maxWidth: 260 }}>
            {SEND_TIMES.map(t => <option key={t.hours} value={t.hours}>{t.label}</option>)}
          </select>
        </Field>}
      </section>

      {draft.email_enabled && <>
      <section style={s.card}>
        <Toggle s={s} title="Ask for a review" desc="Adds “How did we do?” to the email. Clients tap a star and can leave a comment. Low ratings only go to you." on={draft.reviews_enabled} onChange={v => set('reviews_enabled', v)} />
        {draft.reviews_enabled && <>
          <Field label="Google review link" hint="Optional. Clients who rate 4 or 5 stars are offered it.">
            <Input type="url" inputMode="url" placeholder="https://g.page/r/…" value={draft.review_google_url} onChange={e => set('review_google_url', e.target.value)} />
          </Field>
        </>}
      </section>

      <section style={s.card}>
        <Toggle s={s} title="Accept tips" desc="Adds a short, optional “Say thanks” part to the email for clients who'd like to leave a tip by card. It's never asked for or added to their bill." on={draft.tips_enabled} onChange={v => set('tips_enabled', v)} />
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
        <Toggle s={s} title="Include aftercare" desc="Adds the aftercare for their session type (tattoo or piercing) to the email." on={draft.aftercare_enabled} onChange={v => set('aftercare_enabled', v)} />
        {draft.aftercare_enabled && <>
          <div role="tablist" aria-label="Aftercare page" style={{ display: 'inline-flex', gap: 4, padding: 3, borderRadius: 10, background: 'var(--bg-input)', border: '1px solid var(--border)', alignSelf: 'flex-start' }}>
            {PAGES.map(p => {
              const blank = isEmpty(draft[p.key]);
              return (
                <button key={p.id} type="button" role="tab" aria-selected={page === p.id} onClick={() => { setPage(p.id); setConfirmTemplate(false); }}
                  style={{ font: 'inherit', fontSize: '0.85rem', fontWeight: 600, padding: '0.4rem 0.9rem', borderRadius: 8, border: 0, cursor: 'pointer', touchAction: 'manipulation',
                    background: page === p.id ? 'var(--bg-card)' : 'transparent', color: page === p.id ? 'var(--text)' : 'var(--text-muted)',
                    boxShadow: page === p.id ? '0 1px 2px rgba(0,0,0,0.08)' : 'none' }}>
                  {p.label}{blank ? ' · empty' : ''}
                </button>
              );
            })}
          </div>
          <div role="radiogroup" aria-label={`Where ${current.label.toLowerCase()} aftercare comes from`} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
            {SOURCES.map(o => {
              const on = source === o.id;
              return (
                <button key={o.id} type="button" role="radio" aria-checked={on} onClick={() => { setDoc({ source: o.id }); setFileError(''); }}
                  style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2, textAlign: 'left', padding: '0.65rem 0.8rem', borderRadius: 10, cursor: 'pointer', font: 'inherit', touchAction: 'manipulation',
                    border: `1.5px solid ${on ? 'var(--accent)' : 'var(--border)'}`, background: on ? 'color-mix(in srgb, var(--accent) 8%, transparent)' : 'transparent', color: 'var(--text)' }}>
                  <strong style={{ fontSize: '0.88rem' }}>{o.label}</strong>
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{o.hint}</span>
                </button>
              );
            })}
          </div>
          <p style={{ ...s.sectionDesc, margin: 0 }}>{current.label} clients get one of these. Choosing another replaces this one when you save.</p>

          {source === 'build' && <>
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
                </> : <>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmTemplate(true)}>Start over from the starter</Button>
                  <Button size="sm" variant="secondary" onClick={previewPdf} loading={busy === 'preview'} loadingLabel="Making PDF…">Preview PDF</Button>
                </>}
              </div>
            )}
            <ConsentFormEditor
              key={page}
              variant="aftercare"
              name={doc.title || ''}
              onName={title => setDoc({ title })}
              fields={doc.blocks || []}
              onFields={blocks => setDoc({ blocks })}
              onUpload={uploadMarketingPhoto}
              bg={bg}
              accent={accent}
              studioName={studioName}
            />
          </>}

          {source === 'pdf' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '0.9rem 1rem', borderRadius: 10, border: `1px ${doc.pdf_url ? 'solid' : 'dashed'} var(--border)` }}>
              <input ref={pdfInput} type="file" accept="application/pdf" hidden onChange={pickPdf} />
              {doc.pdf_url ? <>
                <span aria-hidden="true" style={{ fontSize: '0.7rem', fontWeight: 800, letterSpacing: '0.04em', padding: '0.5rem 0.45rem', borderRadius: 6, background: 'var(--color-danger)', color: '#fff' }}>PDF</span>
                <a href={doc.pdf_url} target="_blank" rel="noreferrer" style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text)', fontWeight: 600, fontSize: '0.9rem' }}>{doc.pdf_name || 'Aftercare.pdf'}</a>
                <Button size="sm" variant="secondary" onClick={() => pdfInput.current?.click()} loading={busy === 'upload'} loadingLabel="Uploading…">Replace</Button>
              </> : <>
                <span style={{ flex: 1, minWidth: 0, fontSize: '0.9rem', color: 'var(--text-muted)' }}>Your own aftercare pamphlet, up to 10 MB. Clients get a link to it.</span>
                <Button size="sm" onClick={() => pdfInput.current?.click()} loading={busy === 'upload'} loadingLabel="Uploading…">Choose PDF</Button>
              </>}
            </div>
          )}

          {source === 'link' && (
            <Field label="Aftercare page" hint="A page on your website. Clients get this link.">
              <Input type="url" inputMode="url" autoCapitalize="none" autoCorrect="off" placeholder="https://yourstudio.com/aftercare" value={doc.link || ''} onChange={e => setDoc({ link: e.target.value })} />
            </Field>
          )}

          {fileError && <p role="alert" style={{ ...s.errorText, margin: 0 }}>{fileError}</p>}
        </>}
      </section>

      {parts.length > 0 && <EmailPreview s={s} draft={draft} />}
      </>}

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <Button type="submit" loading={saving} loadingLabel="Saving…" disabled={!dirty}>Save</Button>
        {notice && <span role="status" style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>{notice}</span>}
        {error && <p role="alert" style={s.errorText}>{error}</p>}
      </div>
    </form>
  );
}

const SEND_TIMES = [
  { hours: 0, label: 'Straight away' },
  { hours: 1, label: '1 hour later' },
  { hours: 2, label: '2 hours later' },
  { hours: 4, label: '4 hours later' },
  { hours: 24, label: 'The next day' },
  { hours: 48, label: '2 days later' },
  { hours: 72, label: '3 days later' },
];

// The email as the client would get it, from the unsaved settings, with example names.
function EmailPreview({ s, draft }) {
  const [type, setType] = useState('tattoo');
  const [email, setEmail] = useState(null);
  const [error, setError] = useState('');
  const key = JSON.stringify(draft);
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      previewPostAppointmentEmail(JSON.parse(key), type)
        .then(v => { if (live) { setEmail(v); setError(''); } })
        .catch(err => { if (live) setError(err.message); });
    }, 400);
    return () => { live = false; clearTimeout(timer); };
  }, [key, type]);
  return (
    <section style={s.card} aria-labelledby="pa-email-preview">
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0 }}>
          <h2 id="pa-email-preview" style={s.sectionTitle}>Preview</h2>
          <p style={s.sectionDesc}>What a client gets, with example names. Updates as you change things.</p>
        </div>
        <div role="tablist" aria-label="Preview for" style={{ display: 'inline-flex', gap: 4, padding: 3, borderRadius: 10, background: 'var(--bg-input)', border: '1px solid var(--border)' }}>
          {['tattoo', 'piercing'].map(t => (
            <button key={t} type="button" role="tab" aria-selected={type === t} onClick={() => setType(t)}
              style={{ font: 'inherit', fontSize: '0.85rem', fontWeight: 600, padding: '0.35rem 0.8rem', borderRadius: 8, border: 0, cursor: 'pointer', touchAction: 'manipulation',
                background: type === t ? 'var(--bg-card)' : 'transparent', color: type === t ? 'var(--text)' : 'var(--text-muted)', boxShadow: type === t ? '0 1px 2px rgba(0,0,0,0.08)' : 'none' }}>
              {t === 'tattoo' ? 'Tattoo' : 'Piercing'}
            </button>
          ))}
        </div>
      </div>
      {error && <p role="alert" style={{ ...s.errorText, margin: 0 }}>{error}</p>}
      {!email && !error && <SkeletonBar h={320} />}
      {email && (email.html ? <>
        <p style={{ margin: 0, fontSize: '0.9rem' }}><span style={{ color: 'var(--text-muted)' }}>Subject:</span> <strong>{email.subject}</strong></p>
        <iframe title="Post-appointment email preview" srcDoc={email.html} sandbox="" style={{ width: '100%', height: 560, border: '1px solid var(--border)', borderRadius: 12, background: '#11151b' }} />
      </> : <p style={{ ...s.sectionDesc, margin: 0 }}>Nothing is sent to {type} clients with these settings.</p>)}
    </section>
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

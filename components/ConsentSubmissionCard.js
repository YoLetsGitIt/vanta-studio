'use client';

import { useState } from 'react';
import Button from '@/components/ui/Button';
import Dialog from '@/components/ui/Dialog';
import { Pill, Fact, detailStyles as d } from '@/components/ui/DetailParts';
import { downloadConsentPdf } from '@/lib/api';
import { showError } from '@/lib/feedback';

const headStyle = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', width: '100%', minHeight: 44, padding: 0, background: 'none', border: 'none', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', color: 'inherit' };
const rowStyle = { display: 'flex', alignItems: 'center', gap: '0.7rem', width: '100%', padding: '0.6rem 0.75rem', background: 'var(--bg-input)', border: '1px solid var(--border)', borderRadius: 10, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', color: 'inherit' };
const docIconStyle = { width: 32, height: 32, borderRadius: 8, display: 'grid', placeItems: 'center', flexShrink: 0, background: 'var(--bg-card)', border: '1px solid var(--border)', color: 'var(--text-dim)' };
const signatureStyle = { maxWidth: '100%', height: 64, objectFit: 'contain', borderRadius: 6, background: 'rgba(255,255,255,0.05)', border: '1px solid var(--border)', display: 'block' };

// Answers that weren't the expected answer (set on Yes/No questions in the form
// builder), from every form given, one line each: "Heart condition? Yes (expected No)".
export function ConsentFlagNotice({ submissions = [] }) {
  const seen = new Set();
  const flags = submissions.flatMap(sub => sub.flags ?? []).filter(f => {
    const key = `${f.label}|${f.answer}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (!flags.length) return null;
  return (
    <div role="note" style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', padding: '0.6rem 0.75rem', borderRadius: 10, background: 'var(--color-warning-surface)', border: '1px solid var(--color-warning-border, var(--color-warning))' }}>
      <span style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--color-warning)' }}>
        ⚠ {flags.length === 1 ? '1 answer to check' : `${flags.length} answers to check`} before the session
      </span>
      {flags.map(f => (
        <span key={`${f.field_id}|${f.label}|${f.answer}`} style={{ fontSize: '0.85rem', color: 'var(--text)', lineHeight: 1.45 }}>
          {f.label} <strong>{f.answer}</strong> <span style={{ color: 'var(--text-muted)' }}>(expected {f.expected})</span>
        </span>
      ))}
    </div>
  );
}

// One signed consent form as the client completed it: the whole form as signed (headings,
// text, every question and answer, the agreement), photo ID, signatures, the signing
// record and a PDF.
// Shows its name and signing date; opening it shows the whole form in a window of its own,
// so the side panel behind stays put.
// compact: one row per form, for the booking and client panels.
// clientName: the signer is left off the compact row when it's the client themself.
export default function ConsentSubmissionCard({ sub, templates = [], compact = false, clientName }) {
  const fields = templates.find(t => t.id === sub.template_id)?.fields ?? [];
  // The address (when the form asked for it) is shown as one line; its parts stay stored.
  const labelFor = id => (id === '__address__' ? 'Address' : fields.find(f => f.id === id)?.label || id);
  const answers = Object.entries(sub.answers ?? {}).filter(([k, v]) => k !== '__agreed__' && k !== '__address_parts__' && v !== '' && v != null);
  const flagFor = id => (sub.flags ?? []).find(f => f.field_id === id);
  const flagged = (sub.flags ?? []).length;
  // The form exactly as it was signed, when the server sent it: every heading, paragraph
  // and question in order, answered or not. Older records fall back to the answers alone.
  const formFields = Array.isArray(sub.form_fields) && sub.form_fields.length ? sub.form_fields : null;
  // The parent or guardian's questions (a minor's record), shown with the guardian.
  const guardianFields = Array.isArray(sub.guardian_form_fields) ? sub.guardian_form_fields : [];
  const inForm = new Set([...(formFields ?? []), ...guardianFields].map(f => (f.type === 'address' ? '__address__' : f.id)));
  const extra = formFields ? answers.filter(([k]) => !inForm.has(k)) : [];
  const answerText = (v, type) => {
    if (type === 'checkbox') return v === true || v === 'true' || (v && v !== 'false') ? 'Yes' : 'No';
    if (v === '' || v == null) return null;
    if (String(v).startsWith('ids/')) return 'Photo ID provided';
    return v === true || v === 'true' ? 'Yes' : String(v);
  };
  const renderAnswer = (k, label, v, type) => {
    if (sub.photo_id_urls?.[k]) return (
      <div key={k}>
        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '0 0 0.3rem' }}>{label}</p>
        <a href={sub.photo_id_urls[k]} target="_blank" rel="noopener noreferrer" title="Open full size">
          <img src={sub.photo_id_urls[k]} alt="Client photo ID" style={{ maxWidth: '100%', maxHeight: 220, borderRadius: 8, border: '1px solid var(--border)', display: 'block' }} />
        </a>
      </div>
    );
    const flag = flagFor(k);
    const text = answerText(v, type);
    return (
      <div key={k} style={{ display: 'flex', flexDirection: 'column', gap: '0.1rem', ...(flag ? { paddingLeft: '0.6rem', borderLeft: '3px solid var(--color-warning)' } : {}) }}>
        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{flag?.label || label}</span>
        <span style={{ fontSize: '0.9rem', color: flag ? 'var(--color-warning)' : text == null ? 'var(--text-muted)' : 'var(--text)', fontWeight: flag ? 650 : 400, lineHeight: 1.5, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>
          {text ?? 'Not answered'}
          {flag && <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}> · expected {flag.expected}</span>}
        </span>
      </div>
    );
  };
  const [open, setOpen] = useState(false);
  const signed = `Signed ${new Date(sub.submitted_at).toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' })}${sub.signer_name ? ` by ${sub.signer_name}` : ''}`;
  const pdfName = `consent-${(sub.signer_name || 'form').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.pdf`;

  // compact: a row with the form's name, when and by whom it was signed, opening the form.
  const signedOn = new Date(sub.submitted_at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
  const trigger = compact ? (
    <button type="button" className="studio-consent-row" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={`View ${sub.template_name || 'consent form'}, ${signed}`} style={rowStyle}>
      <span aria-hidden="true" style={docIconStyle}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 17h4" /></svg>
      </span>
      <span style={{ display: 'flex', flexDirection: 'column', gap: '0.1rem', minWidth: 0, flex: 1 }}>
        <span className="studio-consent-row-head" style={{ ...d.itemTitle, display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: 0 }}>
          <span className="studio-consent-row-name" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sub.template_name || 'Consent form'}</span>
          {sub.is_minor && <Pill tone="warning">Minor</Pill>}
          {flagged > 0 && <span className="studio-consent-row-flag"><Pill tone="warning">⚠ Check {flagged === 1 ? '1 answer' : `${flagged} answers`}</Pill></span>}
        </span>
        <span className="studio-consent-row-meta" style={{ ...d.hint, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          Signed {signedOn}{sub.signer_name && sub.signer_name.trim().toLowerCase() !== String(clientName ?? '').trim().toLowerCase() ? ` · ${sub.signer_name}` : ''}
        </span>
      </span>
      <span aria-hidden="true" className="studio-row-chevron" style={{ color: 'var(--text-muted)', fontSize: '1.1rem', lineHeight: 1, flexShrink: 0 }}>›</span>
    </button>
  ) : null;

  return (
    <div style={compact ? undefined : d.subCard}>
      {trigger}
      {!compact && <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" style={headStyle}>
        <span style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', minWidth: 0 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)' }}>{sub.template_name || 'Consent form'}</span>
            {sub.is_minor && <Pill tone="warning">Minor</Pill>}
            {flagged > 0 && <Pill tone="warning">⚠ Check {flagged === 1 ? '1 answer' : `${flagged} answers`}</Pill>}
          </span>
          <span style={d.hint}>{signed}</span>
        </span>
        <span style={{ color: 'var(--color-info)', fontSize: '0.85rem', fontWeight: 600, flexShrink: 0 }}>View</span>
      </button>}
      {open && (
      <Dialog
        title={sub.template_name || 'Consent form'}
        description={signed}
        onClose={() => setOpen(false)}
        maxWidth={640}
        footer={<>
          <Button variant="secondary" onClick={() => downloadConsentPdf(sub.id, pdfName).catch(showError)}>Download PDF</Button>
          <Button onClick={() => setOpen(false)}>Close</Button>
        </>}
      >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      {sub.is_minor && <div><Pill tone="warning">Minor</Pill></div>}
      <ConsentFlagNotice submissions={[sub]} />
      {formFields ? (
        <div className="studio-consent-form" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {formFields.map(f => {
            if (f.type === 'heading') return <h3 key={f.id} style={{ margin: '0.4rem 0 0', fontSize: '1rem', fontWeight: 700, color: 'var(--text)' }}>{f.label}</h3>;
            if (f.type === 'paragraph') return <p key={f.id} style={{ margin: 0, fontSize: '0.88rem', lineHeight: 1.55, color: 'var(--text-dim)', whiteSpace: 'pre-wrap' }}>{f.label}</p>;
            return renderAnswer(f.id, f.label, f.type === 'address' ? sub.answers?.__address__ : sub.answers?.[f.id], f.type);
          })}
          {extra.map(([k, v]) => renderAnswer(k, labelFor(k), v))}
          {sub.answers?.__agreed__ && (
            <p style={{ margin: 0, fontSize: '0.9rem', fontWeight: 600, color: 'var(--text)' }}>☑ I have read and agreed to the above.</p>
          )}
        </div>
      ) : answers.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {answers.map(([k, v]) => renderAnswer(k, labelFor(k), v))}
        </div>
      )}
      {sub.client_signature_url && (
        <div>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '0 0 0.3rem' }}>Client signature</p>
          <img src={sub.client_signature_url} alt="Client signature" style={signatureStyle} />
        </div>
      )}
      {sub.guardian_name && (
        <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.6rem', display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
          <span style={d.subLabel}>Guardian</span>
          {guardianFields.map(f => {
            if (f.type === 'heading') return <h3 key={f.id} style={{ margin: '0.3rem 0 0', fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)' }}>{f.label}</h3>;
            if (f.type === 'paragraph') return <p key={f.id} style={{ margin: 0, fontSize: '0.85rem', lineHeight: 1.55, color: 'var(--text-dim)', whiteSpace: 'pre-wrap' }}>{f.label}</p>;
            return renderAnswer(f.id, f.label, sub.answers?.[f.id], f.type);
          })}
          <Fact label={sub.guardian_relationship ?? 'Guardian'}>{sub.guardian_name}</Fact>
          {sub.guardian_email && <span style={d.hint}>{sub.guardian_email}</span>}
          {sub.guardian_phone && <span style={d.hint}>{sub.guardian_phone}</span>}
          {sub.guardian_photo_id_url && (
            <a href={sub.guardian_photo_id_url} target="_blank" rel="noopener noreferrer" title="Open full size">
              <img src={sub.guardian_photo_id_url} alt="Guardian photo ID" style={{ maxWidth: '100%', maxHeight: 220, borderRadius: 8, border: '1px solid var(--border)', display: 'block' }} />
            </a>
          )}
          {sub.guardian_signature_url && <img src={sub.guardian_signature_url} alt="Guardian signature" style={signatureStyle} />}
        </div>
      )}
      {(sub.esign_statement || sub.signer_name) && (
        <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.6rem', display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
          <span style={d.subLabel}>Signing record</span>
          <span style={d.hint}>{signed}</span>
          {sub.esign_statement && <span style={{ ...d.hint, lineHeight: 1.5 }}>{sub.esign_statement}</span>}
        </div>
      )}
      {!formFields && answers.length === 0 && !sub.client_signature_url && <p style={d.hint}>No answers were saved with this form.</p>}
      </div>
      </Dialog>
      )}
    </div>
  );
}

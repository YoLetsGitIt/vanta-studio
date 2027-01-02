'use client';

import { guardianFieldsOf, answersToSend, missingGuardianAnswer, clientFields } from '@/lib/guardianForm.mjs';
import { useState, useEffect, useRef, Suspense } from 'react';
import BrandLoader from '@/components/BrandLoader';
import { useSearchParams } from 'next/navigation';
import { getClientSupabase, finishClientSession } from '@/lib/supabase';
import { getStudioPublic, getStudioConsentTemplates } from '@/lib/api';
import { formTheme, formThemeMode } from '@/lib/formTheme';
import SignaturePad from '@/components/SignaturePad';
import DateOfBirthInput from '@/components/ui/DateOfBirthInput';
import PhoneInput from '@/components/ui/PhoneInput';
import ClientAccountActions from '@/components/ClientAccountActions';
import ClientAuthGate from '@/components/ClientAuthGate';
import PhotoIdField from '@/components/PhotoIdField';
import AddressFields, { EMPTY_ADDRESS, addressProblem } from '@/components/forms/AddressFields';
import { addressAnswers, addressFieldOf, withAddressField } from '@/lib/consent-address';
import { uploadPhotoIdAnswers, signStudioPhotoId } from '@/lib/photoId';
import AppPromo from '@/components/AppPromo';
import { validEmail, EMAIL_ERROR } from '@/lib/email.mjs';
import { tr } from '@/lib/form-i18n.mjs';
import { trParts, useFormLang } from '@/lib/useFormLang';
import { problem, unreachable } from '@/lib/net-error.mjs';

// Server messages arrive lower-case with no full stop ("consent link is invalid or has expired").
// Chinese/Japanese/Korean text is left as it is.
function asSentence(text) {
  if (!text) return text;
  const t = text.charAt(0).toUpperCase() + text.slice(1);
  return /[A-Za-z0-9)]$/.test(t) ? `${t}.` : t;
}

// The studio's reusable consent QR code lands here (/consent?s=<studioId>). Clients sign
// in to use their account's details, or continue as a guest and type their email, like
// a walk-in: no account needed.
const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL;

async function signatureUploadSign(studioId, files) {
  const res = await fetch(`${BACKEND}/studios/${studioId}/signature-upload-sign`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ files }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? tr('Failed to get upload URL'));
  return data.uploads;
}

// Same profile-creation call the vanta-website /bookings sign-up makes, so a QR
// sign-up gets a real Vanta app account. Idempotent on the backend.
async function createProfile(session, name) {
  try {
    await fetch(`${BACKEND}/auth/users/me`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ name: name || 'User', accountType: 'user', termsAcceptedVersion: '1.0' }),
    });
  } catch {}
}

// Signed in: the account's email. A guest (no accessToken): the email they typed.
async function submitStudioConsent(studioId, accessToken, signerName, dob, phone, marketing, submissions, guestEmail) {
  const res = await fetch(`${BACKEND}/studios/${studioId}/consent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
    body: JSON.stringify({ signer_name: signerName, dob, phone, marketing_email: !!marketing.email, marketing_sms: !!marketing.sms, submissions, ...(accessToken ? {} : { email: guestEmail }) }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? tr('Failed to submit consent'));
  return data;
}

function ConsentForm({ onStyle }) {
  const searchParams = useSearchParams();
  const studioId = searchParams.get('s');

  const [session, setSession]     = useState(undefined); // undefined = still checking
  // A guest signs without an account and types their email.
  const [guest, setGuest]         = useState(false);
  const [guestEmail, setGuestEmail] = useState('');
  const [dob, setDob]             = useState('');
  const [signerName, setSignerName] = useState('');
  const [phone, setPhone]         = useState('');
  // Asked at the first consent form's address field; given to every form that asks.
  const [address, setAddress]     = useState(EMPTY_ADDRESS);
  const [info, setInfo]           = useState(null);
  const [loadErr, setLoadErr]     = useState('');
  const [loadOffline, setLoadOffline] = useState(false);
  const [templateState, setTemplateState] = useState({});
  const [guardianFirst, setGuardianFirst] = useState('');
  const [guardianLast, setGuardianLast] = useState('');
  const guardianName = `${guardianFirst.trim()} ${guardianLast.trim()}`.trim();
  const [guardianRelationship, setGuardianRelationship] = useState('');
  const [guardianEmail, setGuardianEmail]         = useState('');
  const [guardianPhone, setGuardianPhone]         = useState('');
  const [guardianSigBlobs, setGuardianSigBlobs]   = useState({});
  // The parent or guardian's photo ID: one photo, given to every form that needs a guardian.
  const [guardianId, setGuardianId]               = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone]           = useState(false);
  const [submitErr, setSubmitErr] = useState('');
  const [marketingEmail, setMarketingEmail] = useState(false);
  const [marketingSMS, setMarketingSMS] = useState(false);

  // Set once the form is sent: the page signs the client out itself and goes on to the
  // done screen, so it stops following the sign-in from then on.
  const leaving = useRef(false);
  useEffect(() => {
    const supabase = getClientSupabase();
    supabase.auth.getSession().then(({ data }) => { if (!leaving.current) setSession(data.session ?? null); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, next) => { if (!leaving.current) setSession(next ?? null); });
    return () => sub.subscription.unsubscribe();
  }, []);

  // Derive name / phone / DOB from the signed-in account: the Vanta profile first,
  // then whatever was entered at sign-up. `known` stays null until that's resolved.
  const [known, setKnown] = useState(null);
  const accountUser = useRef(null);
  useEffect(() => {
    if (!session) { setKnown(null); return; }
    let cancelled = false;
    (async () => {
      const m = session.user?.user_metadata ?? {};
      let profile = null;
      try {
        let res = await fetch(`${BACKEND}/auth/users/me`, { headers: { Authorization: `Bearer ${session.access_token}` } });
        if (res.status === 404) {
          await createProfile(session, m.full_name || m.name || '');
          res = await fetch(`${BACKEND}/auth/users/me`, { headers: { Authorization: `Bearer ${session.access_token}` } });
        }
        if (res.ok) profile = await res.json();
      } catch {}
      const k = {
        name: [profile?.name, m.full_name, m.name].find(value => value?.trim() && value.trim() !== 'User')?.trim() || '',
        phone: profile?.phone?.trim() || m.phone?.trim() || '',
        dob: m.dob?.trim() || '',
      };
      if (cancelled) return;
      if (accountUser.current !== session.user.id) {
        setSignerName(k.name);
        setPhone(k.phone);
        setDob(k.dob);
        accountUser.current = session.user.id;
      }
      setKnown(k);
    })();
    return () => { cancelled = true; };
  }, [session]);

  useEffect(() => {
    if (!studioId) { setLoadErr(tr('This consent link is missing its studio.')); return; }
    Promise.all([getStudioPublic(studioId), getStudioConsentTemplates(studioId, true)])
      .then(([studio, tpl]) => {
        onStyle?.(studio.form_style ?? studio.consent_style ?? null);
        setInfo({ studio_id: studioId, studio_name: studio.name, logo_url: studio.logo_url ?? '', templates: (tpl.templates ?? []).map(withAddressField) });
      })
      .catch(e => { setLoadOffline(unreachable(e)); setLoadErr(unreachable(e) ? tr('Please check your connection and try again.') : tr('This consent link is invalid.')); });
  }, [studioId]);

  function setAnswer(templateId, fieldId, value) {
    setTemplateState(prev => ({
      ...prev,
      [templateId]: { ...prev[templateId], answers: { ...(prev[templateId]?.answers ?? {}), [fieldId]: value } },
    }));
  }

  function setSigBlob(templateId, blob) {
    setTemplateState(prev => ({ ...prev, [templateId]: { ...prev[templateId], sigBlob: blob } }));
  }

  function setGuardianSigBlob(templateId, blob) {
    setGuardianSigBlobs(prev => ({ ...prev, [templateId]: blob }));
  }

  const isMinor = (() => {
    if (!dob) return false;
    const birth = new Date(dob + 'T12:00:00');
    const cutoff = new Date();
    cutoff.setFullYear(cutoff.getFullYear() - 18);
    return birth > cutoff;
  })();
  // Under 18, and a form here doesn't take under-18 clients ("Accept clients under 18" off).
  const minorTurnedAway = isMinor && (info?.templates ?? []).some(t => !t.requires_minor_guardian);
  const minorMessage = tr('{studio} doesn’t take clients under 18, so this form can’t be signed. If your date of birth is wrong, fix it and try again.', { studio: info?.studio_name || '' });

  async function handleSubmit(e) {
    e.preventDefault();
    const templates = info?.templates ?? [];
    if (!signerName.trim()) { setSubmitErr(tr('Please enter your full name.')); return; }
    if (!session && !validEmail(guestEmail)) { setSubmitErr(guestEmail.trim() ? tr(EMAIL_ERROR) : tr('Please provide your email address.')); return; }
    if (!dob) { setSubmitErr(tr('Please enter your date of birth.')); return; }
    if (minorTurnedAway) { setSubmitErr(minorMessage); return; }
    if (phone.replace(/\D/g, '').length < 7) { setSubmitErr(tr('Please enter a valid phone number.')); return; }
    if (templates.some(t => addressFieldOf(t))) {
      const problem = addressProblem(address, templates.some(t => addressFieldOf(t)?.required));
      if (problem) { setSubmitErr(`${tr('Address')}: ${problem.charAt(0).toLowerCase()}${problem.slice(1)}`); return; }
    }

    for (const t of templates) {
      const ts = templateState[t.id] ?? {};
      for (const field of clientFields(t, isMinor)) {
        if (field.required && field.type !== 'address' && !ts.answers?.[field.id]) {
          setSubmitErr(tr('Please fill in: {field}', { field: field.label }));
          return;
        }
      }
      if (!ts.answers?.__agreed__) {
        setSubmitErr(tr('Please confirm you have read and agreed to “{form}”.', { form: t.name }));
        return;
      }
      if (t.requires_signature && !ts.sigBlob) {
        setSubmitErr(tr('Signature required for “{form}”.', { form: t.name }));
        return;
      }
      if (isMinor && t.requires_minor_guardian) {
        if (!guardianFirst.trim() || !guardianLast.trim()) { setSubmitErr(tr('Please give the parent’s first and last name.')); return; }
        const missing = missingGuardianAnswer(t, ts.answers, isMinor);
        if (missing) { setSubmitErr(tr('Please fill in: {field}', { field: missing.label })); return; }
        if (!guardianId) { setSubmitErr(tr('Please add a photo of the parent or guardian’s ID.')); return; }
        if (guardianEmail.trim() && !validEmail(guardianEmail)) { setSubmitErr(tr('Guardian email: {error}', { error: tr(EMAIL_ERROR) })); return; }
        if (!guardianSigBlobs[t.id]) { setSubmitErr(tr('Guardian signature required for “{form}”.', { form: t.name })); return; }
      }
    }

    setSubmitting(true);
    setSubmitErr('');
    try {
      async function uploadSig(blob) {
        const [slot] = await signatureUploadSign(info.studio_id, [{ mime_type: 'image/png', byte_size: blob.size }]);
        const resp = await fetch(slot.upload_url, { method: 'PUT', headers: { 'Content-Type': 'image/png' }, body: blob });
        if (!resp.ok) throw new Error(tr('Signature upload failed — please try again.'));
        return slot.storage_object_path;
      }

      let guardianIdPath = '';
      if (guardianId && isMinor && templates.some(t => t.requires_minor_guardian)) {
        guardianIdPath = (await uploadPhotoIdAnswers({ guardian: guardianId }, file => signStudioPhotoId(BACKEND, info.studio_id, file))).guardian;
      }
      const submissions = [];
      for (const t of templates) {
        const ts = templateState[t.id] ?? {};
        let clientSigPath = '';
        let guardianSigPath = '';
        const needsGuardian = isMinor && t.requires_minor_guardian;
        if (t.requires_signature && ts.sigBlob) clientSigPath = await uploadSig(ts.sigBlob);
        if (needsGuardian && guardianSigBlobs[t.id]) guardianSigPath = await uploadSig(guardianSigBlobs[t.id]);
        const answers = await uploadPhotoIdAnswers(answersToSend(t, ts.answers, isMinor), file => signStudioPhotoId(BACKEND, info.studio_id, file));
        Object.assign(answers, addressAnswers(addressFieldOf(t), address));
        submissions.push({
          template_id:            t.id,
          answers,
          is_minor:               isMinor,
          client_signature_path:  clientSigPath,
          guardian_name:          needsGuardian ? guardianName : '',
          guardian_relationship:  needsGuardian ? guardianRelationship : '',
          guardian_email:         needsGuardian ? guardianEmail : '',
          guardian_phone:         needsGuardian ? guardianPhone : '',
          guardian_signature_path: guardianSigPath,
          guardian_photo_id_path: needsGuardian ? guardianIdPath : '',
        });
      }

      await submitStudioConsent(studioId, session?.access_token, signerName.trim(), dob, phone.trim(), { email: marketingEmail, sms: marketingSMS }, submissions, guestEmail.trim());
      // Remember their details on their account so they aren't asked again, then sign them
      // out of this device: on a shared one (the front desk) the next person starts fresh.
      if (session) {
        leaving.current = true;
        await finishClientSession({ full_name: signerName.trim(), name: signerName.trim(), dob, phone: phone.trim() });
      }
      setDone(true);
    } catch (e) {
      setSubmitErr(problem(e, 'Something went wrong. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  }

  if (loadErr) {
    return (
      <div style={s.card}>
        <div aria-hidden="true" style={s.statusIcon}>✕</div>
        <h1 style={s.heading}>{loadOffline ? tr('Something went wrong') : tr('Link unavailable')}</h1>
        <p style={s.muted}>{tr(loadErr)}</p>
        {loadOffline
          ? <button type="button" style={s.btn} onClick={() => window.location.reload()}>{tr('Try again')}</button>
          : <p style={s.hint}>{tr('Ask your studio for their consent QR code again.')}</p>}
      </div>
    );
  }

  if (done && info) {
    return (
      <div style={s.card}>
        <div aria-hidden="true" style={{ ...s.statusIcon, color: 'var(--color-success)' }}>✓</div>
        <h1 style={s.heading}>{tr('Consent recorded')}</h1>
        <p style={s.muted}>
          {trParts('Your consent has been recorded for {studio}.', { studio: <strong style={{ color: 'var(--text)' }}>{info.studio_name}</strong> })}
        </p>
        {/* The same app promo clients see after booking on the website. */}
        <AppPromo />
      </div>
    );
  }

  if (!info || session === undefined || (session && !known)) {
    return <BrandLoader />;
  }

  if (!session && !guest) {
    return <ClientAuthGate collectMarketing studioId={studioId} studioName={info.studio_name} logoUrl={info.logo_url} onGuest={() => setGuest(true)} />;
  }

  const templates = info.templates ?? [];

  return (
    <div style={s.card}>
      {info.logo_url && <img src={info.logo_url} alt={tr('{studio} logo', { studio: info.studio_name })} style={{ maxHeight: 56, maxWidth: 200, objectFit: 'contain', display: 'block', marginBottom: '0.6rem' }} />}
      <p style={s.studioTag}>{info.studio_name}</p>
      <h1 style={s.heading}>{tr('Consent form')}</h1>

      <form onSubmit={handleSubmit} style={s.form}>
        {session ? <ClientAccountActions email={session.user?.email} /> : (
          <button type="button" onClick={() => setGuest(false)} style={s.backBtn}>← {tr('Back to sign-in options')}</button>
        )}
        <div style={s.detailsSection}>
          <p style={s.templateTitle}>{tr('Your details')}</p>
          <p style={{ ...s.hint, margin: '0.25rem 0 0.85rem' }}>{session ? tr('Review your details and update anything that has changed.') : tr('No account needed. {studio} keeps these details with your consent form.', { studio: info.studio_name })}</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            <div>
              <label htmlFor="consent-name" style={{ ...s.label, marginBottom: '0.3rem' }}>{tr('Full name')}{'\u00a0'}<span style={{ color: 'var(--color-danger)' }}>*</span></label>
              <input id="consent-name" style={s.input} type="text" required autoComplete="name" value={signerName} onChange={e => setSignerName(e.target.value)} placeholder={tr('Your name')} />
            </div>
            <div>
              <p style={{ ...s.label, marginBottom: '0.3rem' }}>{tr('Date of birth')}{'\u00a0'}<span style={{ color: 'var(--color-danger)' }}>*</span></p>
              <DateOfBirthInput style={s.input} value={dob} onChange={setDob} />
              {minorTurnedAway && <p role="alert" style={{ margin: '0.4rem 0 0', fontSize: '0.85rem', lineHeight: 1.45, color: 'var(--color-danger)' }}>{minorMessage}</p>}
            </div>
            <div>
              <label htmlFor="consent-email" style={{ ...s.label, marginBottom: '0.3rem' }}>{tr('Email')}{!session && <>{'\u00a0'}<span style={{ color: 'var(--color-danger)' }}>*</span></>}</label>
              {session
                ? <input id="consent-email" style={s.input} type="email" readOnly autoComplete="email" value={session.user?.email || ''} />
                : <input id="consent-email" style={s.input} type="email" required autoComplete="email" inputMode="email" autoCapitalize="none" value={guestEmail} onChange={e => setGuestEmail(e.target.value)} placeholder="you@example.com" />}
              {/@privaterelay\.appleid\.com$/i.test(session?.user?.email || '') && <span style={{ display: 'block', marginTop: 6, color: 'var(--text-muted)', fontSize: '0.78rem', lineHeight: 1.5 }}>{tr('Your private Apple email. Messages are forwarded to your inbox.')}</span>}
            </div>
            <div>
              <label htmlFor="consent-phone" style={{ ...s.label, marginBottom: '0.3rem' }}>{tr('Phone number')}{'\u00a0'}<span style={{ color: 'var(--color-danger)' }}>*</span></label>
              <PhoneInput id="consent-phone" className="" selectClassName="" inputStyle={s.input}
                selectStyle={{ ...s.input, width: 'auto', paddingRight: '1.8rem', cursor: 'pointer' }}
                required autoComplete="tel-national" value={phone} onChange={setPhone}
                placeholder={tr('Your phone number')} countryLabel={tr('Phone country code')} />
            </div>
          </div>
        </div>

        {templates.length === 0 && (
          <p style={s.muted}>
            {tr('By submitting you confirm that you have read and agree to the studio’s consent policy and consent to receive the agreed studio services.')}
          </p>
        )}

        {templates.map(t => {
          const ts = templateState[t.id] ?? {};
          return (
            <div key={t.id} style={s.templateBox}>
              <div style={s.templateHeader}>
                <span style={s.templateTitle}>{t.name}</span>
                <span style={{ ...s.typeBadge, ...(typeBadgeColor[t.type] ?? typeBadgeColor.consent) }}>
                  {t.type === 'health' ? tr('Health') : t.type === 'waiver' ? tr('Waiver') : tr('Consent')}
                </span>
              </div>

              <div style={s.fieldStack}>
                {clientFields(t, isMinor).map(field => field.type === 'address' ? (
                  // Asked once, in the first form that asks; later forms are given it.
                  templates.find(x => addressFieldOf(x)) === t && field === addressFieldOf(t) ? (() => {
                    const required = templates.some(x => addressFieldOf(x)?.required);
                    return (
                      <AddressFields key={field.id} value={address} onChange={setAddress} required={required} inputStyle={s.input} legend={field.label || tr('Address')}
                        labelStyle={{ ...s.label, marginBottom: 0 }} legendExtra={required ? null : <span style={{ fontWeight: 400, opacity: 0.7 }}> {tr('(optional)')}</span>} />
                    );
                  })() : null
                ) : (
                  <ConsentFormField
                    key={field.id}
                    field={field}
                    value={ts.answers?.[field.id] ?? ''}
                    onChange={v => setAnswer(t.id, field.id, v)}
                  />
                ))}
              </div>

              {/* Always-required agreement checkbox */}
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', cursor: 'pointer', marginTop: '1rem' }}>
                <input
                  type="checkbox"
                  checked={!!ts.answers?.__agreed__}
                  onChange={e => setAnswer(t.id, '__agreed__', e.target.checked ? 'true' : '')}
                  style={{ accentColor: 'var(--cf-accent)', flexShrink: 0, width: 16, height: 16, minWidth: 'auto' }}
                />
                <span style={{ fontSize: '0.8rem', color: 'rgba(var(--ink-rgb), 0.7)', lineHeight: 1.5 }}>
                  {tr('I have read and agreed to the above')}{'\u00a0'}<span style={{ color: 'var(--color-danger)' }}>*</span>
                </span>
              </label>

              {t.requires_signature && (
                <div style={{ marginTop: '1.25rem' }}>
                  <p style={{ ...s.label, marginBottom: '0.4rem' }}>
                    {isMinor && t.requires_minor_guardian ? tr('Client signature') : tr('Signature')}{'\u00a0'}<span style={{ color: 'var(--color-danger)' }}>*</span>
                  </p>
                  <p style={{ ...s.hint, margin: '0 0 0.5rem' }}>{tr('By signing, I agree that my electronic signature is legally binding and I consent to sign this form electronically.')}</p>
                  <ConsentSignaturePad onCapture={blob => setSigBlob(t.id, blob)} />
                </div>
              )}

              {isMinor && t.requires_minor_guardian && (
                <div style={s.guardianBox}>
                  <p style={s.guardianTitle}>{tr('Parent / Guardian Consent Required')}</p>
                  <p style={{ fontSize: '0.8rem', color: 'rgba(var(--ink-rgb), 0.62)', margin: '0 0 0.75rem', lineHeight: 1.55 }}>
                    {tr('The client is under 18. A parent or legal guardian must give their name and a photo of their ID, and sign below.')}
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                    {guardianFieldsOf(t, isMinor).map(field => (
                      <ConsentFormField key={field.id} field={field} value={ts.answers?.[field.id] ?? ''} onChange={v => setAnswer(t.id, field.id, v)} />
                    ))}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                      <label style={{ ...s.label, display: 'block' }}>{tr('Parent first name')}{'\u00a0'}<span style={{ color: 'var(--color-danger)' }}>*</span>
                        <input style={{ ...s.input, marginTop: '0.3rem' }} type="text" autoComplete="off" value={guardianFirst} onChange={e => setGuardianFirst(e.target.value)} />
                      </label>
                      <label style={{ ...s.label, display: 'block' }}>{tr('Parent last name')}{'\u00a0'}<span style={{ color: 'var(--color-danger)' }}>*</span>
                        <input style={{ ...s.input, marginTop: '0.3rem' }} type="text" autoComplete="off" value={guardianLast} onChange={e => setGuardianLast(e.target.value)} />
                      </label>
                    </div>
                    <PhotoIdField label={tr('Parent photo ID')} hint={tr('A clear photo of the parent or guardian’s driver’s licence, passport or other photo ID. Only the studio can see it.')} required value={guardianId} onChange={setGuardianId} labelStyle={{ ...s.label, marginBottom: 0 }} accent="var(--cf-accent)" />
                    <div>
                      <p style={{ ...s.label, marginBottom: '0.4rem' }}>{tr('Parent signature')}{'\u00a0'}<span style={{ color: 'var(--color-danger)' }}>*</span></p>
                      <ConsentSignaturePad onCapture={blob => setGuardianSigBlob(t.id, blob)} />
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}

        <fieldset style={{ border: 'none', padding: 0, display: 'grid', gap: 12 }}>
          <legend style={{ ...s.label, marginBottom: 12 }}>{tr('Stay in touch (optional)')}</legend>
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, color: 'rgba(var(--ink-rgb), 0.7)', fontSize: '0.8rem', lineHeight: 1.6 }}>
            <input type="checkbox" checked={marketingEmail} onChange={event => setMarketingEmail(event.target.checked)} />
            {tr('Send me offers and updates from {studio} by email.', { studio: info.studio_name })}
          </label>
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, color: 'rgba(var(--ink-rgb), 0.7)', fontSize: '0.8rem', lineHeight: 1.6 }}>
            <input type="checkbox" checked={marketingSMS} onChange={event => setMarketingSMS(event.target.checked)} />
            {tr('Send me offers and updates from {studio} by text.', { studio: info.studio_name })}
          </label>
        </fieldset>

        {submitErr && <p role="alert" style={s.error}>{asSentence(tr(submitErr))}</p>}

        <button type="submit" disabled={submitting} style={{ ...s.btn, opacity: submitting ? 0.6 : 1 }}>
          {submitting ? tr('Submitting…') : tr('Submit consent')}
        </button>

      </form>
    </div>
  );
}



const typeBadgeColor = {
  health:  { background: 'rgba(99,102,241,0.15)', color: 'var(--color-info)' },
  waiver:  { background: 'rgba(245,158,58,0.15)', color: 'var(--color-warning)' },
  consent: { background: 'rgba(76,201,138,0.15)', color: 'var(--color-success)' },
};

function ConsentFormField({ field, value, onChange }) {
  switch (field.type) {
    case 'photo_id':
      return <PhotoIdField label={field.label} required={field.required} value={value} onChange={onChange} labelStyle={s.label} accent="var(--cf-accent)" />;
    case 'heading':
      return <p style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text)', margin: 0 }}>{field.label}</p>;
    case 'paragraph':
      return (
        <p style={{ fontSize: '0.83rem', color: 'rgba(var(--ink-rgb), 0.7)', margin: 0, lineHeight: 1.75, whiteSpace: 'pre-wrap' }}>
          {field.label}
        </p>
      );
    case 'checkbox':
      return (
        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.65rem', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={!!value}
            onChange={e => onChange(e.target.checked ? 'true' : '')}
            style={{
              flexShrink: 0, marginTop: 3,
              width: 18, height: 18, minWidth: 'auto',
              padding: 0, border: 'none', background: 'none', borderRadius: 0,
              accentColor: 'var(--cf-accent)', cursor: 'pointer',
            }}
          />
          <span style={{ fontSize: '0.83rem', color: 'rgba(var(--ink-rgb), 0.8)', lineHeight: 1.6 }}>
            {field.label}{field.required && <span style={{ color: 'var(--color-danger)', marginLeft: 2 }}>{'\u2060'}*</span>}
          </span>
        </label>
      );
    case 'yesno':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          <span style={s.label}>
            {field.label}{field.required && <span style={{ color: 'var(--color-danger)', marginLeft: 2 }}>{'\u2060'}*</span>}
          </span>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            {['Yes', 'No'].map(opt => (
              <button key={opt} type="button" onClick={() => onChange(opt)}
                style={{
                  padding: '0.4rem 1.1rem', borderRadius: 8, cursor: 'pointer',
                  border: `1px solid ${value === opt ? 'var(--cf-accent)' : 'rgba(var(--ink-rgb), 0.12)'}`,
                  background: value === opt ? 'var(--cf-accent-soft)' : 'rgba(var(--ink-rgb), 0.04)',
                  color: value === opt ? 'var(--cf-accent)' : 'rgba(var(--ink-rgb), 0.62)',
                  fontSize: '0.82rem', fontWeight: 600, fontFamily: 'inherit',
                }}>{tr(opt)}</button>
            ))}
          </div>
        </div>
      );
    case 'textarea':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          <span style={s.label}>
            {field.label}{field.required && <span style={{ color: 'var(--color-danger)', marginLeft: 2 }}>{'\u2060'}*</span>}
          </span>
          <textarea
            style={{ ...s.input, minHeight: 72, resize: 'vertical' }}
            value={value}
            onChange={e => onChange(e.target.value)}
            placeholder={tr('Your answer…')}
          />
        </div>
      );
    default:
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          <span style={s.label}>
            {field.label}{field.required && <span style={{ color: 'var(--color-danger)', marginLeft: 2 }}>{'\u2060'}*</span>}
          </span>
          <input type="text" style={s.input} value={value} onChange={e => onChange(e.target.value)} placeholder={tr('Your answer…')} />
        </div>
      );
  }
}

export default function ConsentPage() {
  useFormLang();
  useEffect(() => {
    // globals.css sets overflow:hidden on both html and body for the main site
    const html = document.documentElement;
    const body = document.body;
    const prevHtml = html.style.overflow;
    const prevBody = body.style.overflow;
    html.style.overflow = 'auto';
    body.style.overflow = 'auto';
    return () => {
      html.style.overflow = prevHtml;
      body.style.overflow = prevBody;
    };
  }, []);

  const [style, setStyle] = useState(null);
  return (
    <main data-theme={formThemeMode(style)} style={{ ...s.page, ...consentTheme(style) }}>
      <Suspense fallback={<BrandLoader />}>
        <ConsentForm onStyle={setStyle} />
      </Suspense>
    </main>
  );
}

// The studio's form colours, with the consent page's own light look as the default.
function consentTheme(style) {
  return formTheme(style, { card: '#ffffff', page: '#f6f5f2' });
}

function ConsentSignaturePad({ onCapture }) {
  return (
    <SignaturePad
      onCapture={onCapture}
      ariaLabel={tr('Draw your signature')}
      hint={tr('Draw your signature above')}
      clearText={tr('Clear')}
      styles={{ wrap: s.sigWrap, canvas: s.sigCanvas, footer: s.sigFooter, hint: { fontSize: '0.72rem', color: 'rgba(var(--ink-rgb), 0.62)' }, clear: s.sigClear }}
    />
  );
}

const s = {
  backBtn: { alignSelf: 'flex-start', background: 'none', border: 'none', padding: '0.25rem 0', color: 'var(--text-muted)', fontSize: '0.85rem', fontFamily: 'inherit', cursor: 'pointer' },
  page: {
    minHeight: '100dvh',
    display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
    background: 'var(--cf-page)',
    padding: '2.5rem 1rem 4rem',
    fontFamily: 'var(--font-body), system-ui, -apple-system, sans-serif',
  },
  card: {
    background: 'var(--cf-card)',
    border: '1px solid rgba(var(--ink-rgb), 0.08)',
    borderRadius: 16,
    padding: '2rem 1.75rem',
    width: '100%', maxWidth: 540,
    display: 'flex', flexDirection: 'column', gap: '0.65rem',
  },
  statusIcon: {
    fontSize: '2rem', textAlign: 'center', marginBottom: '0.25rem',
  },
  studioTag: {
    margin: 0,
    fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.1em',
    textTransform: 'uppercase', color: 'var(--cf-accent)',
  },
  heading: {
    margin: 0,
    fontSize: '1.4rem', fontWeight: 700, color: 'var(--text)',
    letterSpacing: '-0.01em',
  },
  muted: {
    margin: 0,
    fontSize: '0.855rem', color: 'rgba(var(--ink-rgb), 0.62)', lineHeight: 1.6,
  },
  hint: {
    margin: 0,
    fontSize: '0.78rem', color: 'rgba(var(--ink-rgb), 0.62)',
  },
  form: {
    display: 'flex', flexDirection: 'column', gap: '1.5rem', marginTop: '0.5rem',
  },
  label: {
    fontSize: '0.77rem', fontWeight: 600, color: 'rgba(var(--ink-rgb), 0.62)',
    margin: 0,
  },
  input: {
    background: 'rgba(var(--ink-rgb), 0.06)',
    border: '1px solid rgba(var(--ink-rgb), 0.12)',
    borderRadius: 8, padding: '0.65rem 0.85rem',
    fontSize: '0.9rem', color: 'var(--text)', outline: 'none',
    width: '100%', minWidth: 0, minHeight: 44, boxSizing: 'border-box',
    fontFamily: 'inherit',
  },
  // Sections of the one consent card: the client's details, then each studio form,
  // split by a divider rather than boxed separately.
  templateBox: {
    borderTop: '1px solid rgba(var(--ink-rgb), 0.08)',
    paddingTop: '1.5rem',
    display: 'flex', flexDirection: 'column',
  },
  detailsSection: {
    display: 'flex', flexDirection: 'column',
  },
  templateHeader: {
    display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem',
  },
  templateTitle: {
    fontSize: '0.92rem', fontWeight: 700, color: 'var(--text)',
  },
  typeBadge: {
    fontSize: '0.67rem', fontWeight: 700, letterSpacing: '0.07em',
    textTransform: 'uppercase', padding: '0.18rem 0.5rem',
    borderRadius: 5,
  },
  fieldStack: {
    display: 'flex', flexDirection: 'column', gap: '1rem',
  },
  sigWrap: {
    background: 'rgba(var(--ink-rgb), 0.04)',
    border: '1px solid rgba(var(--ink-rgb), 0.1)',
    borderRadius: 10,
    overflow: 'hidden',
  },
  sigCanvas: {
    display: 'block',
    width: '100%',
    height: 130,
    cursor: 'crosshair',
    touchAction: 'none',
  },
  sigFooter: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '0.4rem 0.75rem',
    borderTop: '1px solid rgba(var(--ink-rgb), 0.06)',
  },
  sigClear: {
    background: 'none', border: 'none', padding: '0.2rem 0.4rem',
    fontSize: '0.72rem', color: 'rgba(var(--ink-rgb), 0.62)',
    cursor: 'pointer', fontFamily: 'inherit',
  },
  guardianBox: {
    marginTop: '1.25rem',
    padding: '1rem',
    background: 'rgba(245,158,58,0.06)',
    border: '1px solid rgba(245,158,58,0.18)',
    borderRadius: 10,
  },
  guardianTitle: {
    margin: '0 0 0.4rem',
    fontSize: '0.88rem', fontWeight: 700,
    color: 'var(--color-warning)',
  },
  btn: {
    background: 'var(--cf-accent)', border: 'none', borderRadius: 10,
    padding: '0.8rem', fontSize: '0.92rem', fontWeight: 700,
    color: 'var(--cf-accent-text)', cursor: 'pointer', transition: 'opacity 0.15s',
  },
  error: {
    margin: 0, fontSize: '0.8rem', color: 'var(--color-danger)',
  },
  expiry: {
    margin: 0, fontSize: '0.7rem', color: 'rgba(var(--ink-rgb), 0.62)', textAlign: 'center',
  },
};

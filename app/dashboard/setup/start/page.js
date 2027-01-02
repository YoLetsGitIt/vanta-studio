'use client';

// Guided setup: one thing per screen, from "where are you coming from?" to "your booking
// link is live". Shown on a new studio's first sign-in, and any time from Setup. The step
// is in the address (?step=hours) so a trip to Settings and back lands where you were.
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { getArtistInvites, getMyStudioAccount, getStudioArtists, getStudioHours, getStudioOnboarding, startStripeOnboarding, updateStudioHours, updateStudioProfile } from '@/lib/api';
import { clearSetupReturn, rememberSetupReturn } from '@/lib/studioSetup';
import ReadyCheck, { CopyButton } from '@/components/ReadyCheck';
import InviteArtistsDialog from '@/components/InviteArtistsDialog';
import AddArtistDialog from '@/components/AddArtistDialog';
import AddressAutocomplete from '@/components/AddressAutocomplete';
import StudioLogoUpload from '@/components/StudioLogoUpload';
import BookingManagementSettings from '@/components/BookingManagementSettings';
import AppointmentTypesSettings from '@/components/AppointmentTypesSettings';
import st from '@/components/StudioSetup.module.css';

const SOURCES = [
  { id: 'acuity', label: 'Acuity Scheduling', how: 'In Acuity, export your client list (and bookings, if you want past bookings) as a CSV.' },
  { id: 'jotform', label: 'Jotform', how: 'In Jotform, open your consent or booking form’s submissions and download them as a CSV.' },
  { id: 'google', label: 'Google Forms', how: 'In Google Forms, open Responses and choose View in Sheets (or Link to Sheets). In the sheet, choose File → Download → Comma-separated values (.csv).' },
  { id: 'square', label: 'Square or Fresha', how: 'Export your customer list from your Square or Fresha dashboard as a CSV.' },
  { id: 'csv', label: 'A spreadsheet', how: 'Save your spreadsheet as a CSV file: one row per client, with columns like name, email and phone.' },
  { id: 'fresh', label: 'Starting fresh', how: '' },
];
const SOURCE_KEY = 'vanta-setup-source';

const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const defaultHours = () => DAY_NAMES.map((_, i) => ({ day_of_week: i, open_time: '10:00', close_time: '18:00', is_closed: i === 6 }));

function readSource() {
  try { return sessionStorage.getItem(SOURCE_KEY) || ''; } catch { return ''; }
}

export default function GuidedSetup() {
  const [source, setSourceState] = useState('');
  const [step, setStepState] = useState('');
  const [state, setState] = useState(null);

  const steps = useMemo(() => [
    { id: 'welcome', label: 'Start' },
    ...(source && source !== 'fresh' ? [{ id: 'import', label: 'Import' }] : []),
    { id: 'details', label: 'Details' },
    { id: 'hours', label: 'Hours' },
    { id: 'artists', label: 'Artists' },
    { id: 'bookings', label: 'Bookings' },
    { id: 'payments', label: 'Payments' },
    { id: 'done', label: 'Done' },
  ], [source]);

  const refresh = useCallback(() => getStudioOnboarding().then(setState).catch(() => {}), []);

  useEffect(() => {
    setSourceState(readSource());
    const wanted = new URLSearchParams(window.location.search).get('step');
    setStepState(wanted || 'welcome');
    clearSetupReturn();
    refresh();
  }, [refresh]);

  const go = useCallback(id => {
    setStepState(id);
    window.history.replaceState({}, '', id === 'welcome' ? '/dashboard/setup/start' : `/dashboard/setup/start?step=${id}`);
    window.scrollTo({ top: 0 });
    refresh();
  }, [refresh]);

  function chooseSource(id) {
    setSourceState(id);
    try { sessionStorage.setItem(SOURCE_KEY, id); } catch { /* private mode */ }
  }

  const index = Math.max(0, steps.findIndex(s => s.id === step));
  const current = steps[index]?.id || 'welcome';
  const next = () => go(steps[Math.min(steps.length - 1, index + 1)].id);
  const back = () => go(steps[Math.max(0, index - 1)].id);
  const here = `/dashboard/setup/start?step=${current}`;
  const away = () => rememberSetupReturn(here);
  const facts = state?.facts;

  if (!step) return null;

  return (
    <div className={st.wizard}>
      <div className={st.wizardTop}>
        <ol className={st.progress} aria-label="Setup steps">
          {steps.map((s, i) => (
            <li key={s.id} data-state={i < index ? 'done' : i === index ? 'current' : 'todo'} aria-current={i === index ? 'step' : undefined}>
              <span className={st.progressBar} aria-hidden="true" />
              <span className={st.progressLabel}>{s.label}</span>
            </li>
          ))}
        </ol>
        <Link href="/dashboard/setup" className={st.exit}>Exit setup</Link>
      </div>

      <div className={st.stepBody} key={current}>
        {current === 'welcome' && <Welcome source={source} onChoose={chooseSource} onNext={next} />}
        {current === 'import' && <ImportStep source={source} facts={facts} onAway={away} onBack={back} onNext={next} />}
        {current === 'details' && <DetailsStep onBack={back} onNext={next} />}
        {current === 'hours' && <HoursStep onBack={back} onNext={next} />}
        {current === 'artists' && <ArtistsStep facts={facts} onAway={away} onBack={back} onNext={next} onRefresh={refresh} />}
        {current === 'bookings' && <BookingsStep facts={facts} onAway={away} onBack={back} onNext={next} />}
        {current === 'payments' && <PaymentsStep facts={facts} onBack={back} onNext={next} />}
        {current === 'done' && <DoneStep facts={facts} onBack={back} />}
      </div>
    </div>
  );
}

function StepHead({ eyebrow, title, lead }) {
  return (
    <header className={st.stepHead}>
      {eyebrow && <p className={st.eyebrow}>{eyebrow}</p>}
      <h1 className={st.stepTitle}>{title}</h1>
      {lead && <p className={st.stepLead}>{lead}</p>}
    </header>
  );
}

function Nav({ onBack, onNext, nextLabel = 'Continue', busy = false, disabled = false, skip }) {
  return (
    <div className={st.nav}>
      {onBack ? <button type="button" className="studio-button studio-button--ghost" onClick={onBack}>Back</button> : <span />}
      <div className={st.navRight}>
        {skip && <button type="button" className="studio-button studio-button--ghost" onClick={skip.onClick}>{skip.label}</button>}
        <button type="button" className="studio-button" onClick={onNext} disabled={busy || disabled}>{busy ? 'Saving…' : nextLabel}</button>
      </div>
    </div>
  );
}

function Done({ children }) {
  return <p className={st.doneLine}><span aria-hidden="true">✓</span> {children}</p>;
}

function Welcome({ source, onChoose, onNext }) {
  return (
    <>
      <StepHead eyebrow="Welcome to Vanta Studio" title="Let’s get your studio ready for bookings"
        lead="About 10 minutes. You can stop at any point and pick up from Setup." />
      <fieldset className={st.choices}>
        <legend className={st.question}>Are you moving from another booking system?</legend>
        {SOURCES.map(s => (
          <label key={s.id} className={st.choice} data-on={source === s.id || undefined}>
            <input type="radio" name="source" value={s.id} checked={source === s.id} onChange={() => onChoose(s.id)} />
            <span>{s.id === 'fresh' ? 'No, I’m starting fresh' : s.label}</span>
          </label>
        ))}
      </fieldset>
      {/* Continue is the filled button; skipping the question is the quiet one beside it. */}
      <Nav onNext={onNext} disabled={!source} skip={source ? null : { label: 'Skip this question', onClick: onNext }} />
    </>
  );
}

function ImportStep({ source, facts, onAway, onBack, onNext }) {
  const how = SOURCES.find(s => s.id === source)?.how;
  return (
    <>
      <StepHead eyebrow="Bring your clients across" title="Import your clients first"
        lead="Clients you import are matched to their bookings and consent forms later, so nobody is added twice." />
      <ol className={st.howList}>
        <li>{how}</li>
        <li>Open the importer and upload the file. You’ll match the columns, then check everything before it’s saved.</li>
        <li>Come back here to carry on.</li>
      </ol>
      {facts?.imported_clients > 0 && <Done>{facts.imported_clients} {facts.imported_clients === 1 ? 'client' : 'clients'} imported.</Done>}
      <Link className="studio-button studio-button--secondary" href="/dashboard/import?from=setup-start" onClick={onAway}>Open the importer</Link>
      <Nav onBack={onBack} onNext={onNext} nextLabel={facts?.imported_clients > 0 ? 'Continue' : 'Import later'} />
    </>
  );
}

// The address and logo, entered here (they used to open Settings → Studio). The address
// comes from Apple Maps search, with its map position, as in Settings.
function DetailsStep({ onBack, onNext }) {
  const [studio, setStudio] = useState(null); // { name, address }
  const [address, setAddress] = useState('');
  const [coords, setCoords] = useState({ lat: null, lng: null });
  const [logoUrl, setLogoUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    getMyStudioAccount()
      .then(account => {
        const saved = account.studio?.addressString ?? '';
        setStudio({ name: account.studio?.name ?? '', address: saved });
        setAddress(saved);
        setLogoUrl(account.studio?.logo_url ?? '');
      })
      .catch(() => setStudio({ name: '', address: '' }));
  }, []);

  const changed = studio && address.trim() !== studio.address;
  async function save() {
    if (!changed) { onNext(); return; }
    if (!studio.name) { setError('Your studio details couldn’t be loaded. Add the address in Settings → Studio.'); return; }
    setSaving(true); setError('');
    try {
      await updateStudioProfile(studio.name, address.trim(), undefined, undefined, undefined, undefined, undefined, undefined, coords.lat, coords.lng);
      onNext();
    } catch (e) { setError(e.message || 'Couldn’t save the address. Please try again.'); }
    finally { setSaving(false); }
  }

  return (
    <>
      <StepHead eyebrow="Studio details" title="Where are you?"
        lead="Your address and logo show on your booking link, consent forms and emails. Clients use the address to find you." />
      {!studio ? <div className={st.skeleton} /> : (
        <div className={st.detailsForm}>
          <div className="studio-field">
            <label className="studio-field-label" htmlFor="setup-address">Studio address</label>
            <AddressAutocomplete id="setup-address" className="studio-control" value={address}
              onChange={value => { setAddress(value); setCoords({ lat: null, lng: null }); setError(''); }}
              onSelect={(value, lat, lng) => { setAddress(value); setCoords({ lat, lng }); }} />
            <p className="studio-field-hint">Start typing and choose your address from the list.</p>
          </div>
          <div className="studio-field">
            <span className="studio-field-label">Logo <span className={st.optional}>(optional)</span></span>
            <StudioLogoUpload logoUrl={logoUrl} studioName={studio.name} onChange={setLogoUrl} />
          </div>
        </div>
      )}
      {error && <p role="alert" className={st.error}>{error}</p>}
      <Nav onBack={onBack} onNext={save} nextLabel={changed ? 'Save and continue' : 'Continue'} busy={saving || !studio} />
    </>
  );
}

function HoursStep({ onBack, onNext }) {
  const [hours, setHours] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    getStudioHours()
      .then(data => setHours(data.hours?.length === 7 ? data.hours : defaultHours()))
      .catch(() => setHours(defaultHours()));
  }, []);

  const set = (i, field, value) => setHours(h => h.map((d, j) => (j === i ? { ...d, [field]: value } : d)));
  const bad = hours?.find(d => !d.is_closed && d.open_time >= d.close_time);

  async function save() {
    if (bad) { setError(`${DAY_NAMES[bad.day_of_week]} closes before it opens.`); return; }
    setSaving(true); setError('');
    try { await updateStudioHours(hours); onNext(); }
    catch (e) { setError(e.message || 'Could not save your hours. Please try again.'); }
    finally { setSaving(false); }
  }

  return (
    <>
      <StepHead eyebrow="Opening hours" title="When are you open?"
        lead="Clients can only pick times when you’re open. You can change these any time in Settings → Studio." />
      {!hours ? <div className={st.skeleton} /> : (
        <div className={st.hours}>
          {hours.map((day, i) => (
            <div key={day.day_of_week} className={st.hourRow} data-closed={day.is_closed || undefined}>
              <span className={st.dayName}>{DAY_NAMES[day.day_of_week]}</span>
              <label className={st.openToggle}>
                <input type="checkbox" checked={!day.is_closed} onChange={e => set(i, 'is_closed', !e.target.checked)} />
                <span>{day.is_closed ? 'Closed' : 'Open'}</span>
              </label>
              {!day.is_closed && (
                <span className={st.times}>
                  <input type="time" aria-label={`${DAY_NAMES[day.day_of_week]} opening time`} value={day.open_time.slice(0, 5)} onChange={e => set(i, 'open_time', e.target.value)} />
                  <span aria-hidden="true">–</span>
                  <input type="time" aria-label={`${DAY_NAMES[day.day_of_week]} closing time`} value={day.close_time.slice(0, 5)} onChange={e => set(i, 'close_time', e.target.value)} />
                </span>
              )}
            </div>
          ))}
        </div>
      )}
      {error && <p role="alert" className={st.error}>{error}</p>}
      <Nav onBack={onBack} onNext={save} nextLabel="Save and continue" busy={saving || !hours} />
    </>
  );
}

function ArtistsStep({ facts, onAway, onBack, onNext, onRefresh }) {
  const [invites, setInvites] = useState(null);
  const [artists, setArtists] = useState([]);
  const [dialog, setDialog] = useState(false);
  const [adding, setAdding] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    getArtistInvites().then(setInvites).catch(() => setInvites({}));
    let live = true;
    // Artists join from their phones while this is open: check every few seconds.
    const load = () => getStudioArtists('approved').then(list => { if (live) setArtists(Array.isArray(list) ? list : list?.artists ?? []); }).catch(() => {});
    load();
    const timer = setInterval(() => { load(); onRefresh(); }, 8000);
    return () => { live = false; clearInterval(timer); };
  }, [onRefresh, reload]);

  const code = invites?.code || '';
  const message = code && `Join our studio on Vanta: in the Vanta app, tap Edit profile, then Join with a studio code, and enter ${code}. Get the app at vanta.tattoo`;

  return (
    <>
      <StepHead eyebrow="Artists" title="Bring your artists in"
        lead="Add them here and book them straight away, or send your studio code so they join from the Vanta app. Either way, their bookings stay with them." />
      <div className={st.addCard}>
        <div>
          <h2 className={st.cardTitle}>Add them yourself</h2>
          <p className={st.cardLead}>Name and email. You can book them now, and the profile becomes theirs when they sign up to Vanta with that email.</p>
        </div>
        <button type="button" className="studio-button" onClick={() => setAdding(true)}>Add artist</button>
      </div>
      <div className={st.codeCard}>
        <span className={st.codeLabel}>Your studio code</span>
        <span className={st.code} aria-label="Studio code">{code || '···-···'}</span>
        <p className={st.codeHow}>In the Vanta app: Edit profile → Join with a studio code.</p>
        <div className={st.codeActions}>
          <CopyButton text={code} label="Copy code" className="studio-button studio-button--secondary" />
          <CopyButton text={message} label="Copy message to send" className="studio-button studio-button--secondary" />
          <button type="button" className="studio-button studio-button--ghost" onClick={() => setDialog(true)}>Email an invite</button>
        </div>
      </div>

      <h2 className={st.subTitle}>Your artists</h2>
      {artists.length === 0
        ? <p className={st.muted} role="status">No one yet. Artists you add, and artists who join with your code, show here.</p>
        : <ul className={st.people} role="status">{artists.map(a => <li key={a.id}><span className={st.avatar} aria-hidden="true">{(a.name || '?').slice(0, 1)}</span>{a.name || a.email}{a.notJoined && <span className={st.notJoined}>Not on Vanta yet</span>}</li>)}</ul>}
      {facts?.pending_artists > 0 && (
        <p className={st.muted}>{facts.pending_artists} waiting for approval. <Link href="/dashboard/artists" onClick={onAway}>Review requests</Link></p>
      )}
      {dialog && <InviteArtistsDialog onClose={() => setDialog(false)} />}
      {adding && <AddArtistDialog onClose={() => setAdding(false)} onSaved={() => { setAdding(false); setReload(n => n + 1); onRefresh(); }} />}
      <Nav onBack={onBack} onNext={onNext} nextLabel={artists.length ? 'Continue' : 'I’ll do this later'} />
    </>
  );
}

// Who confirms times and the booking types are set right here (each used to be a trip to
// Settings and back). Only the consent form builder, which needs Settings' full editor,
// still opens there: one trip, and Back to setup returns to this step.
const SETTINGS_LOOK = {
  card: { display: 'flex', flexDirection: 'column', gap: '1rem', minWidth: 0, background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 16, padding: '1.25rem 1.35rem' },
  sectionTitle: { fontSize: '1.05rem', fontWeight: 700, color: 'var(--text)', margin: '0 0 0.1rem' },
  sectionDesc: { fontSize: '0.9rem', color: 'var(--text-dim)', margin: 0, lineHeight: 1.55 },
  loadingDot: { width: 8, height: 8, borderRadius: '50%', background: 'var(--border)', margin: '2rem auto' },
  errorText: { fontSize: '0.85rem', color: 'var(--color-danger)', margin: 0 },
  // Booking types' title is hidden in Settings (the tab names it); here it's the card's title.
  visuallyHidden: { fontSize: '1.05rem', fontWeight: 700, color: 'var(--text)', margin: '0 0 0.1rem' },
};

function BookingsStep({ facts, onAway, onBack, onNext }) {
  const consentCount = facts?.consent_forms ?? 0;
  return (
    <>
      <StepHead eyebrow="Bookings" title="Decide how bookings work"
        lead="Who replies to requests, what you offer, and the form clients sign. You can change any of it later in Settings." />
      <div className={st.inlineSettings}>
        <BookingManagementSettings styles={SETTINGS_LOOK} />
        <AppointmentTypesSettings styles={SETTINGS_LOOK} />
        <section className={st.task} aria-labelledby="setup-consent-title">
          <div className={st.taskCopy}>
            <strong id="setup-consent-title">Consent form{consentCount > 0 && <span className={st.taskStatus}>✓ {consentCount} {consentCount === 1 ? 'form' : 'forms'}</span>}</strong>
            <span>The form clients sign before their booking. It’s built in Settings, where you see it as clients will; Back to setup brings you here.</span>
          </div>
          <Link className="studio-button studio-button--secondary studio-button--sm" href="/dashboard/settings?tab=consent" onClick={onAway}>{consentCount > 0 ? 'Review form' : 'Build your form'}</Link>
        </section>
      </div>
      <Nav onBack={onBack} onNext={onNext} />
    </>
  );
}

function PaymentsStep({ facts, onBack, onNext }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function connect() {
    setBusy(true); setError('');
    try {
      const { onboarding_url: url } = await startStripeOnboarding(`${window.location.origin}/dashboard/setup/start?step=payments`);
      window.location.href = url;
    } catch (e) { setError(e.message); setBusy(false); }
  }
  return (
    <>
      <StepHead eyebrow="Payments" title="Take deposits by card"
        lead="Connect Stripe to take card deposits when clients book, and to pay your artists out. You can skip this and connect it later in Settings → Payments." />
      {facts?.stripe_connected
        ? <Done>Stripe is connected.</Done>
        : <button type="button" className="studio-button studio-button--secondary" onClick={connect} disabled={busy}>{busy ? 'Opening Stripe…' : 'Connect Stripe'}</button>}
      {error && <p role="alert" className={st.error}>{error}</p>}
      <Nav onBack={onBack} onNext={onNext} nextLabel={facts?.stripe_connected ? 'Continue' : 'Skip for now'} />
    </>
  );
}

function DoneStep({ facts, onBack }) {
  return (
    <>
      <StepHead eyebrow="Last step" title="Check what clients see"
        lead="Here’s anything that still stops clients from booking, and your booking link. Open it to see your studio the way clients do." />
      <ReadyCheck facts={facts} returnTo="/dashboard/setup/start?step=done" />
      <div className={st.nav}>
        <button type="button" className="studio-button studio-button--ghost" onClick={onBack}>Back</button>
        <div className={st.navRight}>
          <Link className="studio-button studio-button--secondary" href="/dashboard/help">Try a practice booking</Link>
          <Link className="studio-button studio-button--secondary" href="/dashboard/schedule?tour=1">Take the tour</Link>
          <Link className="studio-button" href="/dashboard/schedule">Go to your schedule</Link>
        </div>
      </div>
    </>
  );
}

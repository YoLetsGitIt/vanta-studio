'use client';

import { useState, useEffect, useMemo, useCallback, useRef, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { getStudioClients, getStudioClient, getClientConsents, getNotes, addNote, deleteNote, ensureStudioClient, patchStudioClient, updateStudioClientContact, generateConsentLink, listConsentTemplates, getClientConsentSubmissions, getBatchClientConsentSubmissions } from '@/lib/api';

const TATTOO_STYLES = [
  'Traditional', 'Neo Traditional', 'Blackwork', 'Fine Line', 'Realism',
  'Japanese', 'Watercolor', 'Geometric', 'Tribal', 'Dotwork',
  'Illustrative', 'New School', 'Biomechanical', 'Lettering', 'Minimalist',
];
import { statusColors, displayStatusOf, statusLabel } from '@/lib/status';
import { formatDob, ageFromDob, formatPhone, formatMoney, hasArtist, dayMonth } from '@/lib/format';
import { invalidate } from '@/lib/cache';
import { COUNTRIES, splitPhone, joinPhone } from '@/lib/phoneCountries';
import DateOfBirthInput from '@/components/ui/DateOfBirthInput';
import AddressFields, { addressFrom, addressLines, addressPayload, addressProblem, formatAddress } from '@/components/forms/AddressFields';
import { useLanguage } from '@/lib/i18n';
import { showError } from '@/lib/feedback';
import Button, { CloseButton } from '@/components/ui/Button';
import { Select } from '@/components/ui/Field';
import MarketingConsent from '@/components/MarketingConsent';
import ConsentSubmissionCard, { ConsentFlagNotice } from '@/components/ConsentSubmissionCard';
import ClientEmailAction from '@/components/marketing/ClientEmailAction';
import DuplicateClientsReview from '@/components/DuplicateClientsReview';
import AddClientDialog from '@/components/AddClientDialog';
import Link from 'next/link';
import { Pill, Section, Fact, SkeletonBar, DetailSkeleton, PanelBackdrop, detailStyles } from '@/components/ui/DetailParts';
import ClientFormUpdates from '@/components/ClientFormUpdates';

import panelLayout from '@/components/ui/DetailPanelLayout.module.css';
import { sessionKindLabel } from '@/lib/appointmentTypes';
import { validEmail, EMAIL_ERROR } from '@/lib/email.mjs';
import { bookingConsentState, consentBookingOf } from '@/lib/bookingConsent.mjs';
import { useConsentDelivery } from '@/lib/consentDelivery';

const CLIENTS_PER_PAGE = 25;

// "6 Nov", or "6 Nov 2025" when it's not this year.
function shortDate(value) {
  const d = new Date(value);
  return d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}

// Client list orderings. Clients without the value being sorted on go last.
const time = value => (value ? new Date(value).getTime() : NaN);
// The two dates the list shows, with an older server's single "latest booking" date as the
// fallback (that one counted cancelled and future bookings).
const nextOf = c => (c.visitsKnown ? c.nextBooking : (c.lastBooking && new Date(c.lastBooking) > new Date() ? c.lastBooking : null));
const lastOf = c => (c.visitsKnown ? c.lastVisit : c.lastBooking);
// Clients without the date go last.
function byDate(get, earliestFirst) {
  return (a, b) => {
    const x = time(get(a)), y = time(get(b));
    if (Number.isNaN(x) && Number.isNaN(y)) return 0;
    if (Number.isNaN(x)) return 1;
    if (Number.isNaN(y)) return -1;
    return earliestFirst ? x - y : y - x;
  };
}
const thenName = (...steps) => (a, b) => {
  for (const step of steps) { const r = step(a, b); if (r) return r; }
  return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
};

// "Next booking" first: who's coming soonest, then everyone else by their last visit.
const CLIENT_SORTS = {
  next: { label: 'Next booking', compare: thenName(byDate(nextOf, true), byDate(lastOf, false)) },
  last: { label: 'Last visit', compare: thenName(byDate(lastOf, false)) },
  longest: { label: 'Longest since last visit', compare: thenName(byDate(lastOf, true)) },
  sessions: { label: 'Most sessions', compare: (a, b) => b.sessionCount - a.sessionCount || a.name.localeCompare(b.name) },
  name: { label: 'Name (A–Z)', compare: (a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }) },
};

function ClientsInner() {
  const { t } = useLanguage();
  const params = useSearchParams();
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('next');
  useEffect(() => {
    const saved = window.localStorage.getItem('vanta:clients-sort');
    // "recent" (Most recent booking) became Next booking.
    if (saved && CLIENT_SORTS[saved === 'recent' ? 'next' : saved]) setSortBy(saved === 'recent' ? 'next' : saved);
  }, []);
  function changeSort(value) {
    setSortBy(value);
    window.localStorage.setItem('vanta:clients-sort', value);
  }
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [addOpen, setAddOpen] = useState(false);
  const [selectedClient, setSelectedClient] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  // When the detail panel opened, so whichever panel element is showing continues the
  // same opening slide (see the panel CSS) instead of starting it again.
  const panelOpenedAt = useRef(0);
  if (!selected) panelOpenedAt.current = 0;
  else if (!panelOpenedAt.current) panelOpenedAt.current = Date.now();
  const panelDelay = selected ? `-${Date.now() - panelOpenedAt.current}ms` : undefined;
  const [consents, setConsents] = useState({});
  const [consentVersion, setConsentVersion] = useState('1');
  const consentDelivery = useConsentDelivery(); // 'auto' | 'manual' | 'in_studio'
  const [consentTemplates, setConsentTemplates] = useState([]);
  const [marketingOverrides, setMarketingOverrides] = useState({});
  const [submissionsByEmail, setSubmissionsByEmail] = useState({});

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError('');
      try {
        const [contactData, templateData] = await Promise.all([
          getStudioClients(),
          listConsentTemplates().catch(() => ({ templates: [] })),
        ]);
        setConsentTemplates(templateData.templates ?? []);
        const c = contactData.clients ?? [];
        setContacts(c);
      } catch (e) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [loadAttempt]);

  const clients = useMemo(() => {
    return contacts.map(contact => ({
        id: contact.id,
        name: contact.name,
        email: contact.email ?? null,
        phone: contact.phone ?? null,
        bookingCount: Number(contact.booking_count ?? 0),
        lastBooking: contact.last_booking ?? null,
        // Sessions they came in for, the next booking and the last visit (worked out like the
        // panel's numbers). An older backend sends none of these: then the old line shows.
        visitsKnown: contact.session_count !== undefined,
        sessionCount: Number(contact.session_count ?? contact.booking_count ?? 0),
        nextBooking: contact.next_booking ?? null,
        lastVisit: contact.last_visit ?? null,
        // The next booking's consent (one under way today counts); an older backend sends
        // none, and then the old client-level chip shows.
        consentKnown: contact.consent_booking !== undefined,
        consentBooking: contact.consent_booking ?? null,
        age: ageFromDob(contact.dob),
        imported: contact.source === 'import' || contact.source === 'imported',
        contactId: contact.id,
        marketingKnown: contact.email_marketing_opt_in !== undefined,
        marketingOptIn: contact.email_marketing_opt_in === true,
        smsMarketingOptIn: contact.sms_marketing_opt_in === true,
        unsubscribed: contact.email_unsubscribed === true,
        smsOptedOut: contact.sms_opted_out === true,
      })).sort(CLIENT_SORTS[sortBy]?.compare ?? CLIENT_SORTS.next.compare);
  }, [contacts, sortBy]);

  const marketingFor = useCallback(client => {
    if (!client || !client.marketingKnown) return null;
    const override = marketingOverrides[client.id];
    return { optIn: override?.optIn ?? client.marketingOptIn, smsOptIn: override?.smsOptIn ?? client.smsMarketingOptIn, unsubscribed: client.unsubscribed, smsOptedOut: client.smsOptedOut };
  }, [marketingOverrides]);

  const filtered = useMemo(() => {
    if (!search.trim()) return clients;
    const q = search.toLowerCase();
    return clients.filter(
      c =>
        c.name.toLowerCase().includes(q) ||
        c.email?.toLowerCase().includes(q) ||
        c.phone?.includes(q),
    );
  }, [clients, search]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / CLIENTS_PER_PAGE));
  const paginatedClients = useMemo(() => {
    const start = (page - 1) * CLIENTS_PER_PAGE;
    return filtered.slice(start, start + CLIENTS_PER_PAGE);
  }, [filtered, page]);

  useEffect(() => {
    setPage(1);
  }, [search, sortBy]);

  useEffect(() => {
    setPage(current => Math.min(current, pageCount));
  }, [pageCount]);

  useEffect(() => {
    const requested = params.get('client');
    if (!requested || clients.length === 0) return;
    const match = clients.find(client => client.email === requested || client.name === requested || client.id === requested);
    if (match) setSelected(match.id);
  }, [params, clients]);

  useEffect(() => {
    if (!selected) { setSelectedClient(null); return; }
    let active = true;
    setSelectedClient(null);
    setDetailLoading(true);
    getStudioClient(selected)
      .then(data => {
        if (!active) return;
        const detail = data.client ?? {};
        setSelectedClient({
          ...detail,
          contactId: detail.id,
          bookings: data.bookings ?? [],
          formUpdates: data.form_updates ?? [],
          designPreferences: parseStyles(detail.design_preferences),
          painTolerance: detail.pain_tolerance ?? null,
        });
      })
      .catch(showError)
      .finally(() => { if (active) setDetailLoading(false); });
    return () => { active = false; };
  }, [selected]);

  useEffect(() => {
    const emails = paginatedClients.map(client => client.email).filter(Boolean);
    if (emails.length === 0) return;
    getClientConsents(emails).then(data => {
      setConsents(current => ({ ...current, ...(data.consents ?? {}) }));
      setConsentVersion(data.current_version ?? '1');
    }).catch(showError);
    // Each row's chip comes with the list now; the forms were only for the old chip.
    if (paginatedClients.every(client => client.consentKnown)) return;
    getBatchClientConsentSubmissions(emails).then(data => {
      const map = {};
      for (const sub of (data.submissions ?? [])) {
        if (!sub.client_email) continue;
        if (!map[sub.client_email]) map[sub.client_email] = [];
        map[sub.client_email].push(sub);
      }
      setSubmissionsByEmail(current => ({ ...current, ...map }));
    }).catch(showError);
  }, [paginatedClients]);

  // Client data export disabled for now — re-enable when the export flow is finalised.
  // function exportCSV() {
  //   const rows = [
  //     ['Name', 'Email', 'Phone', 'DOB', 'Total Bookings', 'Last Booking'],
  //     ...clients.map(c => [
  //       c.name,
  //       c.email ?? '',
  //       c.phone ?? '',
  //       c.dob ?? '',
  //       c.bookings.length,
  //       c.lastBooking ? new Date(c.lastBooking).toLocaleDateString('en-AU') : '',
  //     ]),
  //   ];
  //   const csv = rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  //   const a = document.createElement('a');
  //   a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  //   a.download = 'clients.csv';
  //   a.click();
  // }

  const handleSendConsentLink = useCallback(async (email, templateId, dob, bookingId) => {
    return generateConsentLink(email, templateId, dob, { bookingId });
  }, []);

  return (
    <div className="studio-feature-page studio-clients-page" style={s.page}>
      <div className="studio-feature-header" style={s.header}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h1 style={s.title}>{t('nav_clients')}</h1>
          <button type="button" className="studio-button studio-button--secondary studio-button--sm" onClick={() => setAddOpen(true)}>{t('clients_add')}</button>
          {/* Client data export disabled for now — re-enable when the export flow is finalised.
          <button
            onClick={exportCSV}
            disabled={clients.length === 0}
            style={s.exportBtn}
            title="Export client list as CSV"
          >
            Export CSV
          </button>
          */}
        </div>
        <DuplicateClientsReview onMerged={() => setLoadAttempt(value => value + 1)} />
        {addOpen && (
          <AddClientDialog
            onClose={() => setAddOpen(false)}
            onSaved={client => {
              setAddOpen(false);
              invalidate('clients:contacts');
              setLoadAttempt(value => value + 1);
              if (client?.id) setSelected(client.id);
            }}
          />
        )}
        <div style={s.searchWrap}>
          <input
            type="search"
            aria-label={t('clients_search')}
            placeholder={t('clients_search')}
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={s.searchInput}
          />
          <Select aria-label="Sort clients" value={sortBy} onChange={e => changeSort(e.target.value)} style={s.sortSelect}>
            {Object.entries(CLIENT_SORTS).map(([value, option]) => <option key={value} value={value}>{option.label}</option>)}
          </Select>
        </div>
      </div>

      <div style={s.layout}>
        <div className="studio-feature-body studio-client-list" style={s.list}>
          {loading && <p role="status" style={s.msg}>{t('loading')}</p>}
          {error && <div role="alert" style={s.msg}><p style={{ color: 'var(--status-rejected)' }}>{error}</p><Button onClick={() => setLoadAttempt(value => value + 1)}>{t('Try again')}</Button></div>}
          {!loading && !error && filtered.length === 0 && (contacts.length > 0 ? (
            <p style={s.msg}>{t('clients_no_match')}</p>
          ) : (
            <section className="studio-empty-next" aria-labelledby="clients-empty-title">
              <h2 id="clients-empty-title">{t('clients_empty_title')}</h2>
              <p>{t('clients_empty_body')}</p>
              <div className="studio-empty-next-actions">
                <Link className="studio-button" href="/dashboard/import?from=clients">{t('clients_import')}</Link>
                <button type="button" className="studio-button studio-button--secondary" onClick={() => setAddOpen(true)}>{t('clients_add')}</button>
              </div>
            </section>
          ))}
          {paginatedClients.map(client => {
            const key = client.id;
            const active = selected === key;
            const consent = client.email ? consents[client.email] : null;
            const clientSubs = client.email ? (submissionsByEmail[client.email] ?? []) : [];
            const consentStatus = getConsentStatus(consent, consentVersion, clientSubs, consentTemplates);
            // A session still to come (not a cancelled one), or one today: they're in the chair or
            // about to be. The old "latest booking date" counted cancelled and future bookings, so
            // a client with only a cancelled booking showed red and one in the chair showed nothing.
            const today = new Date().toDateString();
            const comingUp = client.visitsKnown
              ? Boolean(client.nextBooking || (client.lastVisit && new Date(client.lastVisit).toDateString() === today))
              : Boolean(client.lastBooking && new Date(client.lastBooking) > new Date());
            return (
              <div
                key={key}
                className="studio-client-row"
                role="button"
                tabIndex={0}
                aria-expanded={active}
                aria-controls={active ? 'client-detail' : undefined}
                onClick={() => setSelected(prev => prev === key ? null : key)}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelected(prev => prev === key ? null : key);
                  }
                }}
                style={{ ...s.row, background: active ? 'var(--bg-row-active)' : undefined, borderColor: active ? 'var(--border-strong)' : 'var(--border-faint)' }}
              >
                <div style={s.clientAvatar}>
                  {client.name.charAt(0).toUpperCase()}
                </div>
                <div style={s.clientInfo}>
                  <div style={s.clientNameLine}>
                    <span style={s.clientName}>{client.name}</span>
                    {client.age != null && <span style={s.clientAge}>{client.age} yrs</span>}
                    {client.age != null && client.age < 18 && <span style={{ ...s.badge, ...s.badgeYellow }}>Under 18</span>}
                    {client.consentKnown
                      ? <BookingConsentChip booking={client.consentBooking} delivery={consentDelivery} />
                      : <ConsentBadge status={consentStatus} comingUp={comingUp} />}
                    <MarketingBadge marketing={marketingFor(client)} />
                    {client.imported && <span style={{ ...s.badge, ...s.badgeGrey }}>{t('clients_imported')}</span>}
                  </div>
                  <span style={s.clientMeta}>
                    {[client.email, formatPhone(client.phone)].filter(Boolean).join(' · ') || 'No contact details'}
                  </span>
                </div>
                <div className="studio-client-stats" style={s.clientStats}>
                  {client.visitsKnown ? (<>
                    {/* Sessions they came in for: not requests, cancellations or no-shows. */}
                    <span style={s.sessionCount}>
                      <strong style={s.sessionNumber}>{client.sessionCount}</strong> {t(client.sessionCount === 1 ? 'clients_session' : 'clients_sessions')}
                    </span>
                    <span style={s.lastBooked}>
                      {client.nextBooking ? t('clients_next_on', { date: shortDate(client.nextBooking) })
                        : client.lastVisit ? t('clients_last_visit_on', { date: shortDate(client.lastVisit) })
                          : client.bookingCount > 0 ? t('clients_no_visits') : t('clients_no_bookings')}
                    </span>
                  </>) : (<>
                    <span style={s.sessionCount}>
                      <strong style={s.sessionNumber}>{client.bookingCount}</strong> {client.bookingCount === 1 ? 'session' : 'sessions'}
                    </span>
                    <span style={s.lastBooked}>
                      {client.lastBooking ? `Last booked ${shortDate(client.lastBooking)}` : 'No bookings yet'}
                    </span>
                  </>)}
                </div>
                <span aria-hidden="true" className="studio-client-chevron" style={s.rowChevron}>›</span>
              </div>
            );
          })}
          {!loading && !error && filtered.length > 0 && (
            <div style={s.pagination}>
              <span style={s.pageSummary}>
                {`${(page - 1) * CLIENTS_PER_PAGE + 1}–${Math.min(page * CLIENTS_PER_PAGE, filtered.length)} of ${filtered.length}`}
              </span>
              <div className="studio-client-pagination" style={s.pageActions}>
                <button
                  type="button"
                  onClick={() => setPage(current => Math.max(1, current - 1))}
                  disabled={page === 1}
                  style={{ ...s.pageButton, opacity: page === 1 ? 0.4 : 1 }}
                >
                  Previous
                </button>
                <span style={s.pageNumber}>Page {page} of {pageCount}</span>
                <button
                  type="button"
                  onClick={() => setPage(current => Math.min(pageCount, current + 1))}
                  disabled={page === pageCount}
                  style={{ ...s.pageButton, opacity: page === pageCount ? 0.4 : 1 }}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>

        {/* The loading panel and the loaded one are different elements; a negative delay lets the
            loaded one carry on the opening slide from where it is, rather than slide in twice. */}
        {(detailLoading || selectedClient) && <PanelBackdrop onClose={() => setSelected(null)} />}

        {detailLoading && (
          <aside id="client-detail" className={`studio-client-detail ${panelLayout.panel}`} aria-label="Loading client details" aria-busy="true" style={{ ...s.panel, animationDelay: panelDelay }}>
            <div className="studio-client-head" style={s.panelHeader}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', minWidth: 0 }}>
                <span style={s.panelTitle}>{clients.find(c => c.id === selected)?.name ?? <SkeletonBar w={180} h={22} />}</span>
                <SkeletonBar w={220} h={14} />
              </div>
              <CloseButton aria-label="Close client details" onClick={() => setSelected(null)} />
            </div>
            <div className={panelLayout.body} style={s.panelBody}><DetailSkeleton label="Loading client details…" /></div>
          </aside>
        )}
        {!detailLoading && selectedClient && (
          <ClientDetail
            client={selectedClient}
            marketing={marketingFor(clients.find(c => c.id === selected))}
            onMarketingChange={next => setMarketingOverrides(current => ({ ...current, [selected]: next }))}
            clientKey={selected}
            panelDelay={panelDelay}
            onClose={() => setSelected(null)}
            consentTemplates={consentTemplates}
            listConsentBooking={clients.find(c => c.id === selected)?.consentBooking ?? null}
            consentDelivery={consentDelivery}
            legacyConsent={selectedClient.email ? consents[selectedClient.email] : null}
            onSendConsentLink={handleSendConsentLink}
            onContactSaved={updated => {
              setSelectedClient(current => ({ ...current, ...updated }));
              setContacts(list => list.map(c => (c.id === selected ? { ...c, ...updated } : c)));
              invalidate('clients:contacts'); // booking panels re-read the contact book
            }}
          />
        )}
      </div>
    </div>
  );
}

export default function ClientsPage() {
  return (
    <Suspense>
      <ClientsInner />
    </Suspense>
  );
}

function getConsentStatus(consent, currentVersion, submissions = [], templates = []) {
  // New system (template-based submissions) takes priority.
  if (submissions.length > 0) {
    const activeTemplate = templates[0];
    if (activeTemplate) {
      const sub = submissions.find(s => s.template_id === activeTemplate.id);
      if (sub) {
        const outdated = new Date(sub.submitted_at) < new Date(activeTemplate.updated_at);
        return outdated ? 'outdated' : 'current';
      }
    }
    // Has submissions but none match the active template — treat as current.
    return 'current';
  }
  // Fall back to old version-based system.
  if (!consent) return 'none';
  if (consent.consent_version === currentVersion) return 'current';
  return 'outdated';
}

// Red only when it matters: no form (or an old one) with a booking still to come.
// Without one there's nothing to act on, so no chip at all.
function ConsentBadge({ status, comingUp }) {
  const { t } = useLanguage();
  if (status === 'current') return <span style={{ ...s.badge, ...s.badgeGreen }}>{t('clients_consented')}</span>;
  if (!comingUp) return null;
  if (status === 'outdated') return <span style={{ ...s.badge, ...s.badgeYellow }}>{t('clients_outdated')}</span>;
  return <span style={{ ...s.badge, ...s.badgeRed }}>{t('clients_no_consent')}</span>;
}

// The next booking's consent (see lib/bookingConsent.mjs): green once signed, red only on the
// day, amber once a form is out, grey before that (or "Signs in studio" where clients sign on
// the studio's device), and no chip when no form is due.
const CONSENT_CHIPS = {
  signed: { key: 'clients_consented', tone: 'badgeGreen', pill: 'success' },
  due: { key: 'clients_no_consent', tone: 'badgeRed', pill: 'danger' },
  sent: { key: 'clients_consent_sent', tone: 'badgeYellow', pill: 'warning' },
  later: { key: 'clients_consent_not_yet', tone: 'badgeGrey' },
  inStudio: { key: 'clients_consent_in_studio', tone: 'badgeGrey' },
};

function consentChipFor(state, delivery) {
  if (!state) return null;
  return CONSENT_CHIPS[state === 'later' && delivery === 'in_studio' ? 'inStudio' : state];
}

function BookingConsentChip({ booking, delivery }) {
  const { t } = useLanguage();
  const chip = consentChipFor(bookingConsentState(booking), delivery);
  if (!chip) return null;
  return <span style={{ ...s.badge, ...s[chip.tone] }}>{t(chip.key)}</span>;
}

function MarketingBadge({ marketing }) {
  if (!marketing) return null;
  if (marketing.unsubscribed) return <span style={{ ...s.badge, ...s.badgeGrey }}>Unsubscribed</span>;
  if (marketing.optIn || marketing.smsOptIn) return <span style={{ ...s.badge, ...s.badgeGreen }}>Marketing</span>;
  return null;
}

// Edit first name, last name, email, phone (with its country code) and date of birth.
// A client with a Vanta account keeps the email from their account; renaming them only
// changes the studio's name for them.
function ContactEditor({ client, onSave, onCancel }) {
  const hasAccount = Boolean(client.user_id && client.user_id !== '00000000-0000-0000-0000-000000000000' && client.is_stub === false);
  const [firstName, setFirstName] = useState(() => (client.name ?? '').trim().split(/\s+/)[0] ?? '');
  const [lastName, setLastName] = useState(() => (client.name ?? '').trim().split(/\s+/).slice(1).join(' '));
  const [email, setEmail] = useState(client.email ?? '');
  const initialPhone = splitPhone(client.phone);
  const [phoneCountry, setPhoneCountry] = useState(initialPhone.country);
  const [phoneNumber, setPhoneNumber] = useState(initialPhone.number);
  const [dob, setDob] = useState(client.dob ? String(client.dob).slice(0, 10) : '');
  // The address as a standard address form. Older clients may only have a one-line
  // address (no parts); it's shown above the empty form and kept unless it's replaced.
  const [address, setAddress] = useState(() => addressFrom(client.address_parts));
  const [addressTouched, setAddressTouched] = useState(false);
  const oldAddress = !client.address_parts && client.address ? client.address : '';
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const phone = joinPhone(phoneCountry, phoneNumber);
  const emailBad = email.trim() && !validEmail(email);
  const phoneBad = phoneNumber.trim() && phone.replace(/[^0-9]/g, '').length < 8;
  const problem = !firstName.trim() ? 'Enter the client’s first name.' : emailBad ? EMAIL_ERROR : phoneBad ? 'Enter a valid phone number.' : addressTouched ? addressProblem(address) : '';
  const input = { width: '100%', boxSizing: 'border-box', minHeight: 44, padding: '0.6rem 0.75rem', borderRadius: 10, border: '1px solid var(--border-strong)', background: 'var(--bg-input)', color: 'var(--text)', font: 'inherit', fontSize: '0.95rem' };
  const label = { fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-dim)' };
  const field = { display: 'flex', flexDirection: 'column', gap: '0.35rem', minWidth: 0 };

  async function save(event) {
    event.preventDefault();
    if (problem || saving) { setError(problem); return; }
    setSaving(true); setError('');
    const name = [firstName.trim(), lastName.trim()].filter(Boolean).join(' ');
    try { await onSave({ name, email: email.trim(), phone, dob, ...(addressTouched ? { addressParts: addressPayload(address) } : {}) }); }
    catch (e) { setError(e.message); }
    finally { setSaving(false); }
  }

  return (
    <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem' }}>
        <label style={field}><span style={label}>First name</span>
          <input style={input} value={firstName} onChange={e => setFirstName(e.target.value)} autoComplete="off" /></label>
        <label style={field}><span style={label}>Last name</span>
          <input style={input} value={lastName} onChange={e => setLastName(e.target.value)} autoComplete="off" /></label>
      </div>
      <label style={field}><span style={label}>Email</span>
        <input style={input} type="email" value={email} onChange={e => setEmail(e.target.value)} disabled={hasAccount} autoComplete="off" /></label>
      {hasAccount && <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '-0.4rem' }}>Their email comes from their Vanta account.</span>}
      <div style={field}><span style={label} id="client-phone-label">Phone</span>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <select aria-label="Phone country code" style={{ ...input, width: 'auto', flex: '0 0 auto', paddingRight: '1.8rem' }} value={phoneCountry} onChange={e => setPhoneCountry(e.target.value)}>
            {COUNTRIES.map(c => <option key={c.id} value={c.id}>{c.flag} {c.dial}</option>)}
          </select>
          <input aria-labelledby="client-phone-label" style={{ ...input, flex: 1 }} type="tel" inputMode="tel" value={phoneNumber} onChange={e => setPhoneNumber(e.target.value)} placeholder="400 000 000" autoComplete="off" />
        </div>
      </div>
      <div style={field}><span style={label}>Date of birth</span>
        <DateOfBirthInput style={input} required={false} value={dob} onChange={setDob} /></div>
      <AddressFields value={address} onChange={next => { setAddress(next); setAddressTouched(true); }}
        inputStyle={input} labelStyle={label} fieldStyle={field} autoComplete={false}
        legendExtra={oldAddress ? <span style={{ display: 'block', fontWeight: 400, color: 'var(--text-muted)', marginTop: '0.2rem' }}>Saved as “{oldAddress}”. Fill in the parts to replace it.</span> : null} />
      {error && <p role="alert" style={{ margin: 0, fontSize: '0.85rem', color: 'var(--color-danger)' }}>{error}</p>}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
        <Button type="button" variant="secondary" size="sm" onClick={onCancel} disabled={saving}>Cancel</Button>
        <Button type="submit" size="sm" loading={saving} loadingLabel="Saving…">Save</Button>
      </div>
    </form>
  );
}

function ClientDetail({ client, marketing, onMarketingChange, clientKey, panelDelay, onClose, consentTemplates = [], listConsentBooking = null, consentDelivery = 'auto', legacyConsent = null, onSendConsentLink, onContactSaved }) {
  const { t } = useLanguage();
  const [linkGeneratingId, setLinkGeneratingId] = useState(null);
  const [linkSentId,       setLinkSentId]       = useState(null);
  const [sentHere,         setSentHere]         = useState({}); // booking id → when a link went out from this panel
  const [submissions,      setSubmissions]      = useState([]);
  const [submissionsReady, setSubmissionsReady] = useState(false);
  const [notes,       setNotes]       = useState(null); // null = loading
  const [noteInput,   setNoteInput]   = useState('');
  const [noteAdding,  setNoteAdding]  = useState(false);
  const [noteErr,     setNoteErr]     = useState('');

  const [editingContact, setEditingContact] = useState(false);
  const [showOlderForms, setShowOlderForms] = useState(false);
  const [showAllBookings, setShowAllBookings] = useState(false);
  const [formUpdates, setFormUpdates] = useState(client.formUpdates ?? []);
  useEffect(() => { setEditingContact(false); setShowOlderForms(false); setShowAllBookings(false); }, [client.id]);
  useEffect(() => { setFormUpdates(client.formUpdates ?? []); }, [client.id, client.formUpdates]);

  // Profile fields
  const [contactId,      setContactId]      = useState(client.contactId ?? null);
  const [styles,         setStyles]         = useState(client.designPreferences ?? []);
  const [hasAllergies,   setHasAllergies]   = useState(!!(client.allergies));
  const [allergyDetails, setAllergyDetails] = useState(client.allergies ?? '');
  const [pain,           setPain]           = useState(client.painTolerance ?? '');
  const [profSaving,     setProfSaving]     = useState(false);
  const [profSaved,      setProfSaved]      = useState(false);
  const [profErr,        setProfErr]        = useState('');

  useEffect(() => {
    setContactId(client.contactId ?? null);
    setStyles(client.designPreferences ?? []);
    setHasAllergies(!!(client.allergies));
    setAllergyDetails(client.allergies ?? '');
    setPain(client.painTolerance ?? '');
    setProfSaved(false);
    setProfErr('');
  }, [client.email]);

  useEffect(() => {
    if (!client.email) { setNotes([]); return; }
    setNotes(null);
    getNotes('client', client.email)
      .then(d => setNotes(d.notes ?? []))
      .catch(() => setNotes([]));
  }, [client.email]);

  useEffect(() => {
    if (!client.email) { setSubmissions([]); setSubmissionsReady(true); return; }
    setSubmissions([]);
    setSubmissionsReady(false);
    getClientConsentSubmissions(client.email)
      .then(d => setSubmissions(d.submissions ?? []))
      .catch(() => setSubmissions([]))
      .finally(() => setSubmissionsReady(true));
  }, [client.email]);

  async function handleAddNote() {
    if (!noteInput.trim() || !client.email) return;
    setNoteAdding(true);
    setNoteErr('');
    try {
      const d = await addNote('client', client.email, noteInput.trim());
      setNotes(prev => [d.note, ...(prev ?? [])]);
      setNoteInput('');
    } catch (e) {
      setNoteErr(e.message);
    } finally {
      setNoteAdding(false);
    }
  }

  async function handleDeleteNote(id) {
    try {
      await deleteNote(id);
      setNotes(prev => (prev ?? []).filter(n => n.id !== id));
    } catch (error) { showError(error); }
  }

  async function handleSaveProfile() {
    setProfSaving(true);
    setProfErr('');
    try {
      let id = contactId;
      if (!id) {
        const { client: c } = await ensureStudioClient(client.name, client.email ?? '', client.phone ?? '');
        id = c.id;
        setContactId(id);
      }
      await patchStudioClient(id, {
        design_preferences: styles.length > 0 ? JSON.stringify(styles) : null,
        allergies: hasAllergies ? (allergyDetails || null) : null,
        pain_tolerance: pain !== '' ? pain : null,
      });
      setProfSaved(true);
      setTimeout(() => setProfSaved(false), 2500);
    } catch (e) {
      setProfErr(e.message);
    } finally {
      setProfSaving(false);
    }
  }

  // By the booking's own date (its session time), or when it was asked for if it has no
  // time yet; the request date alone put old requests above recent sessions.
  const bookingDate = b => b.chosen_time ?? b.created_at;
  const sorted = [...client.bookings].sort(
    (a, b) => new Date(bookingDate(b)) - new Date(bookingDate(a)),
  );

  // The link is for the next booking, so the form signed from it counts for that booking.
  async function handleSendLink(templateId, bookingId) {
    if (!client.email) return;
    setLinkGeneratingId(templateId);
    try {
      const sent = await onSendConsentLink(client.email, templateId, client.dob || undefined, bookingId);
      if (sent?.emailed !== false) {
        setLinkSentId(templateId);
        setSentHere(current => ({ ...current, [bookingId]: new Date().toISOString() }));
      }
      setTimeout(() => setLinkSentId(null), 3000);
    } catch (e) {
      showError(e);
    } finally {
      setLinkGeneratingId(null);
    }
  }

  const now = new Date();
  const gone = b => ['cancelled', 'deposit_expired', 'rejected', 'completed'].includes(b.status) || b.outcome;
  // The next booking still to come (with a time).
  const nextBooking = [...client.bookings].filter(b => b.chosen_time && new Date(b.chosen_time) > now && !gone(b))
    .sort((a, b) => new Date(a.chosen_time) - new Date(b.chosen_time))[0] ?? null;
  // Consent is per booking: the pill and the link are for the next booking (one under way
  // today counts), the same rule as the list's chip. Forms from earlier visits are listed
  // below but don't count for it.
  const consentBooking = consentBookingOf(client.bookings, now);
  const fromList = listConsentBooking && consentBooking && listConsentBooking.id === consentBooking.id ? listConsentBooking : null;
  const consentNow = consentBooking && submissionsReady ? bookingConsentState({
    ...consentBooking,
    signed: Boolean(fromList?.signed) || submissions.some(sub => sub.booking_id === consentBooking.id),
    sent_at: sentHere[consentBooking.id] ?? fromList?.sent_at ?? null,
  }, now) : null;
  const consentChip = consentChipFor(consentNow, consentDelivery);
  const router = useRouter();
  const spent = client.bookings.filter(b => b.outcome === 'completed').reduce((n, b) => n + (Number(b.final_price) || 0), 0);
  const noShows = client.bookings.filter(b => b.outcome === 'no_show').length;
  const shortDay = d => new Date(d).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: new Date(d).getFullYear() === now.getFullYear() ? undefined : 'numeric' });
  // The last time they were in: a session that has happened (not cancelled or a no-show).
  const lastVisit = sorted.find(b => b.chosen_time && new Date(b.chosen_time) <= new Date()
    && !['cancelled', 'deposit_expired', 'rejected'].includes(b.status) && b.outcome !== 'no_show')?.chosen_time ?? null;
  const age = ageFromDob(client.dob);

  return (
    <aside id="client-detail" className={`studio-client-detail ${panelLayout.panel}`} aria-label={`${client.name} details`} style={{ ...s.panel, animationDelay: panelDelay }}>
      <div className="studio-client-head" style={s.panelHeader}>
        <div style={s.headerIdentity}>
          <div aria-hidden="true" style={s.headerAvatar}>{client.name.charAt(0).toUpperCase()}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <span style={s.panelTitle}>{client.name}</span>
              {age != null && age < 18 && <Pill tone="warning">Under 18</Pill>}
            </div>
            {client.bookings.length === 0 ? (
              <span style={s.headerStatLabel}>No bookings yet</span>
            ) : (
              <dl className="studio-client-numbers" style={s.headerStats}>
                {[
                  [nextBooking ? shortDay(nextBooking.chosen_time) : 'None', 'Next booking'],
                  [lastVisit ? shortDay(lastVisit) : 'None', 'Last visit'],
                  [formatMoney(spent), 'Total spent'],
                  [noShows, noShows === 1 ? 'No-show' : 'No-shows', noShows > 0],
                ].map(([value, label, warn], i) => (
                  <div key={label} style={{ ...s.headerStat, ...(i > 0 ? s.headerStatDivided : { paddingLeft: 0 }) }}>
                    <dt style={s.headerStatLabel}>{label}</dt>
                    <dd style={{ ...s.headerStatValue, ...(warn ? { color: 'var(--color-danger)' } : null), ...(value === 'None' ? { color: 'var(--text-muted)' } : null) }}>{value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </div>
        <div className="studio-client-head-actions" style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', flexShrink: 0 }}>
          <button type="button" className="studio-button studio-button--sm" onClick={() => {
            // Book again: New booking with this client, and the artist they saw last.
            const last = [...client.bookings].filter(b => b.chosen_time).sort((a, b) => new Date(b.chosen_time) - new Date(a.chosen_time))[0];
            window.dispatchEvent(new CustomEvent('vanta:open-new-appointment', { detail: { slot: {
              client: { id: client.id, name: client.name, email: client.email ?? '', phone: client.phone ?? '', dob: client.dob ? String(client.dob).slice(0, 10) : '' },
              artistId: last && hasArtist(last.artist_id) ? last.artist_id : '',
            } } }));
          }}>{client.bookings.length ? t('clients_book_again') : t('sched_new_booking')}</button>
          <CloseButton aria-label="Close client details" onClick={onClose} />
        </div>
      </div>
      <div className={panelLayout.body} style={s.panelBody}>
        <div className={panelLayout.cards}>
        <ClientFormUpdates updates={formUpdates} onResolved={async (update, action) => {
          setFormUpdates(list => list.filter(u => u.id !== update.id));
          if (action !== 'apply') return;
          if (update.field === 'allergies') {
            setHasAllergies(Boolean(update.value));
            setAllergyDetails(update.value ?? '');
            onContactSaved?.({ allergies: update.value || null });
            return;
          }
          // The address is saved with its parts; show what the record has now.
          try {
            const { client: fresh } = await getStudioClient(clientKey);
            if (fresh) onContactSaved?.({ address: fresh.address ?? null, address_parts: fresh.address_parts ?? null });
          } catch { onContactSaved?.({ address: update.value || null, address_parts: null }); }
        }} />
        {editingContact ? (
        <Section title="Contact">
          <ContactEditor
            client={client}
            onCancel={() => setEditingContact(false)}
            onSave={async ({ addressParts, ...fields }) => {
              let id = contactId ?? client.id;
              try {
                await updateStudioClientContact(id, fields);
              } catch (e) {
                if (e.status !== 404) throw e;
                // No contact-book record yet (e.g. a client known only from bookings): make one.
                const { client: c } = await ensureStudioClient(client.name, client.email ?? '', client.phone ?? '');
                id = c.id;
                setContactId(id);
                await updateStudioClientContact(id, fields);
              }
              const addressSaved = addressParts ? { address: formatAddress(addressParts) || null, address_parts: Object.keys(addressParts).length ? addressParts : null } : {};
              if (addressParts) await patchStudioClient(id, { address_parts: addressParts });
              onContactSaved?.({ name: fields.name, email: fields.email || null, phone: fields.phone || null, dob: fields.dob || null, ...addressSaved });
              setEditingContact(false);
            }}
          />
        </Section>
        ) : (
        <Section title="Contact" aside={<button type="button" style={detailStyles.textLink} onClick={() => setEditingContact(true)}>Edit</button>}>
          <Fact label="Email">{client.email
            ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                {client.email}
                <ClientEmailAction key={clientKey} clientKey={clientKey} name={client.name} email={client.email} marketing={marketing} />
              </span>
            : <span style={{ color: 'var(--text-muted)' }}>{t('clients_no_email')}</span>}</Fact>
          <Fact label="Phone">
            {client.phone ? (
              <button onClick={() => { const a = document.createElement('a'); a.href = `sms:${client.phone}`; a.click(); }} style={s.phoneBtn}>
                {formatPhone(client.phone)} <span aria-hidden="true">↗</span>
              </button>
            ) : <span style={{ color: 'var(--text-muted)' }}>{t('clients_no_phone')}</span>}
          </Fact>
          {client.dob && <Fact label={t('clients_dob')}>{formatDob(String(client.dob).slice(0, 10))}{age != null ? ` (${age} yrs)` : ''}</Fact>}
          {client.address && <Fact label="Address">{client.address_parts
            ? addressLines(client.address_parts).map(line => <span key={line} style={{ display: 'block' }}>{line}</span>)
            : client.address}</Fact>}
        </Section>
        )}

        {/* ── Consent: the next booking's, then the signed forms (newest first, each opens in a window) ── */}
        {(consentChip || submissions.length > 0 || legacyConsent?.agreed_at) && (() => {
          const sorted = [...submissions].sort((x, y) => new Date(y.submitted_at || 0) - new Date(x.submitted_at || 0));
          const shown = showOlderForms ? sorted : sorted.slice(0, 1);
          const template = consentTemplates[0];
          const unsigned = ['due', 'sent', 'later'].includes(consentNow);
          const needsForm = Boolean(template && client.email && unsigned);
          const who = (client.name ?? '').trim().split(/\s+/)[0] || 'This client';
          const forWhen = consentNow === 'due' ? 'today’s session' : shortDay(consentBooking?.chosen_time);
          return (
            <Section title="Consent" aside={consentChip && <Pill tone={consentChip.pill}>{t(consentChip.key)}</Pill>}>
              {unsigned && (
                <p style={{ ...detailStyles.hint, margin: 0, lineHeight: 1.45 }}>
                  {consentNow === 'due' ? `${who} hasn’t signed a consent form for today’s session.` : `${who} hasn’t signed a consent form for ${forWhen} yet.`}
                </p>
              )}
              <ConsentFlagNotice submissions={submissions} />
              {shown.length > 0 && <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>{shown.map(sub => <ConsentSubmissionCard key={sub.id} sub={sub} templates={consentTemplates} compact />)}</div>}
              {!sorted.length && legacyConsent?.agreed_at && (
                <span style={detailStyles.hint}>Signed {dayMonth(legacyConsent.agreed_at)}</span>
              )}
              {(needsForm || sorted.length > 1) && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
                  {sorted.length > 1 ? (
                    <button type="button" onClick={() => setShowOlderForms(v => !v)} style={detailStyles.textLink} aria-expanded={showOlderForms}>
                      {showOlderForms ? 'Hide earlier forms' : `Show ${sorted.length - 1} earlier form${sorted.length === 2 ? '' : 's'}`}
                    </button>
                  ) : <span />}
                  {needsForm && (
                    <Button variant="secondary" size="sm" onClick={() => handleSendLink(template.id, consentBooking.id)}
                      loading={linkGeneratingId === template.id} loadingLabel="Sending…" disabled={linkSentId === template.id}>
                      {linkSentId === template.id ? 'Link sent ✓' : consentNow === 'sent' ? 'Send it again' : 'Send consent link'}
                    </Button>
                  )}
                </div>
              )}
            </Section>
          );
        })()}

        {/* ── Marketing (email only; SMS marketing isn't offered yet) ── */}
        {marketing && client.email && (
          <Section title="Marketing">
            <MarketingConsent email={client.email} clientKey={clientKey} marketing={marketing} onChange={onMarketingChange} />
          </Section>
        )}


        {/* Client profile hidden for now.
        <Section title={t('clients_profile')}>
          <div>
            <span style={s.fieldLabel}>{t('clients_design_prefs')}</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
              {TATTOO_STYLES.map(style => {
                const active = styles.includes(style);
                return (
                  <button
                    key={style}
                    aria-pressed={active}
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => setStyles(prev => active ? prev.filter(x => x !== style) : [...prev, style])}
                    style={{
                      fontSize: '0.85rem', fontWeight: 600, padding: '0.3rem 0.75rem',
                      borderRadius: 20, border: `1px solid ${active ? 'var(--color-info-border)' : 'var(--border-strong)'}`,
                      background: active ? 'var(--color-info-surface)' : 'transparent',
                      color: active ? 'var(--color-info)' : 'var(--text-dim)',
                      cursor: 'pointer',
                    }}
                  >{style}</button>
                );
              })}
            </div>
          </div>

          <div>
            <span style={s.fieldLabel}>{t('clients_allergies')}</span>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              {['No', 'Yes'].map(opt => {
                const active = opt === 'Yes' ? hasAllergies : !hasAllergies;
                const danger = opt === 'Yes' && active;
                return (
                  <button
                    key={opt}
                    aria-pressed={active}
                    aria-label={`${t('clients_allergies')}: ${opt === 'No' ? t('no') : t('yes')}`}
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => setHasAllergies(opt === 'Yes')}
                    style={{
                      fontSize: '0.9rem', fontWeight: 600, padding: '0.4rem 1.1rem',
                      borderRadius: 8, border: `1px solid ${danger ? 'var(--color-danger-border)' : active ? 'var(--accent)' : 'var(--border-strong)'}`,
                      background: danger ? 'var(--color-danger-surface)' : active ? 'var(--accent)' : 'transparent',
                      color: danger ? 'var(--color-danger)' : active ? 'var(--accent-contrast)' : 'var(--text-dim)',
                      cursor: 'pointer',
                    }}
                  >{opt === 'No' ? t('no') : t('yes')}</button>
                );
              })}
            </div>
            {hasAllergies && (
              <textarea
                aria-label="Allergy details"
                rows={2}
                placeholder="e.g. latex allergy, sensitive skin, keloid-prone…"
                value={allergyDetails}
                onChange={e => setAllergyDetails(e.target.value)}
                style={{ ...s.profileInput, marginTop: '0.5rem' }}
              />
            )}
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '0.35rem' }}>
              <span style={{ ...s.fieldLabel, marginBottom: 0 }}>{t('clients_pain')}</span>
              {pain !== '' && <span style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)' }}>{pain}/10</span>}
            </div>
            <input
              type="range"
              aria-label={t('clients_pain')}
              aria-valuetext={pain === '' ? 'Not recorded; adjust to set a value out of 10' : `${pain} out of 10`}
              min={0}
              max={10}
              step={1}
              value={pain === '' ? 5 : Number(pain)}
              onChange={e => setPain(e.target.value)}
              style={{ width: '100%', accentColor: 'var(--accent)', cursor: 'pointer' }}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.2rem' }}>
              <span style={detailStyles.hint}>0 — very sensitive</span>
              <span style={detailStyles.hint}>10 — very high</span>
            </div>
            {pain === '' && (
              <button
                onMouseDown={e => e.preventDefault()}
                onClick={() => setPain('5')}
                style={{ marginTop: '0.5rem', fontSize: '0.85rem', color: 'var(--text-dim)', background: 'none', border: '1px dashed var(--border-strong)', borderRadius: 8, padding: '0.3rem 0.75rem', cursor: 'pointer' }}
              >{t('clients_set_pain')}</button>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <Button onClick={handleSaveProfile} loading={profSaving} loadingLabel={t('saving')}>
              {t(profSaved ? 'saved' : 'clients_save_profile')}
            </Button>
            {profErr && <span style={{ fontSize: '0.875rem', color: 'var(--color-danger)' }}>{profErr}</span>}
          </div>
        </Section>
        */}

        <Section title={t('clients_notes')}>
          <textarea
            aria-label={t('clients_add_note')}
            rows={3}
            placeholder={t('clients_add_note')}
            value={noteInput}
            onChange={e => setNoteInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleAddNote(); }}
            style={detailStyles.noteInput}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
            <span style={detailStyles.hint}>{noteErr ? <span style={{ color: 'var(--color-danger)' }}>{noteErr}</span> : <span className="studio-keyboard-hint">{t('clients_cmd_to_save')}</span>}</span>
            <Button size="sm" variant="secondary" onClick={handleAddNote} disabled={noteAdding || !noteInput.trim()}>
              {t(noteAdding ? 'saving' : 'clients_add_note_btn')}
            </Button>
          </div>
          {notes === null && <p style={{ ...detailStyles.hint, margin: 0 }}>{t('loading')}</p>}
          {notes !== null && notes.length === 0 && <p style={{ ...detailStyles.hint, margin: 0 }}>{t('clients_no_notes')}</p>}
          {notes !== null && notes.map(n => (
            <div key={n.id} style={detailStyles.subCard}>
              <p style={{ margin: 0, fontSize: '0.95rem', color: 'var(--text)', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{n.content}</p>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={detailStyles.hint}>
                  {dayMonth(n.created_at)}
                </span>
                <button onClick={() => handleDeleteNote(n.id)} style={{ ...detailStyles.textLink, color: 'var(--color-danger)' }}>
                  {t('delete')}
                </button>
              </div>
            </div>
          ))}
        </Section>

        <Section title={`${t('clients_booking_history')}${sorted.length ? ` (${sorted.length})` : ''}`}>
          {sorted.length === 0 && <p style={{ ...detailStyles.hint, margin: 0 }}>No bookings yet.</p>}
          {(showAllBookings ? sorted : sorted.slice(0, 5)).map(b => (
            <button key={b.id} type="button" onClick={() => router.push(`/dashboard/appointments?booking=${b.id}`)} style={s.historyRow} aria-label={`Open booking from ${dayMonth(bookingDate(b))}`}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', minWidth: 0, textAlign: 'left' }}>
                <span style={{ fontSize: '0.95rem', color: 'var(--text)', fontWeight: 600 }}>
                  {[sessionKindLabel(b.session_type), b.artist_name || null].filter(Boolean).join(' · ') || '—'}
                </span>
                <span style={detailStyles.hint}>
                  {b.chosen_time
                    ? dayMonth(b.chosen_time)
                    : `Requested ${dayMonth(b.created_at)}`}
                </span>
              </div>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
                {/* The words the rest of Studio uses (To finish, Done, To confirm…), not the database's. */}
                {(() => { const ds = displayStatusOf(b) ?? b.status; return <Pill colors={statusColors(ds)}>{statusLabel(ds)}</Pill>; })()}
                <span aria-hidden="true" style={{ color: 'var(--text-muted)', fontSize: '1.1rem' }}>›</span>
              </span>
            </button>
          ))}
          {sorted.length > 5 && (
            <button type="button" onClick={() => setShowAllBookings(v => !v)} style={{ ...detailStyles.textLink, fontSize: '0.85rem', alignSelf: 'flex-start' }}>
              {showAllBookings ? 'Show fewer' : `Show all ${sorted.length}`}
            </button>
          )}
        </Section>
        </div>
      </div>
    </aside>
  );
}

function parseStyles(raw) {
  if (!raw) return [];
  try { return JSON.parse(raw); } catch { return []; }
}


const s = {
  page: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    position: 'relative',
  },
  header: {
    padding: '1.75rem 2rem 1.25rem',
    borderBottom: '1px solid var(--border-faint)',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.85rem',
    flexShrink: 0,
  },
  title: {
    fontSize: '1.5rem',
    fontWeight: 700,
    color: 'var(--text)',
    letterSpacing: '-0.02em',
  },
  exportBtn: {
    padding: '0.35rem 0.85rem', borderRadius: 20,
    border: '1px solid var(--border)', background: 'transparent',
    color: 'var(--text-muted)', fontSize: '0.78rem', fontWeight: 500,
    cursor: 'pointer', whiteSpace: 'nowrap',
  },
  searchWrap: {
    display: 'flex',
    gap: '0.6rem',
    flexWrap: 'wrap',
  },
  sortSelect: {
    width: 'auto',
    flex: '0 0 auto',
  },
  searchInput: {
    flex: '1 1 260px',
    maxWidth: 440,
    minWidth: 0,
    background: 'var(--bg-input)',
    border: '1px solid var(--border)',
    borderRadius: 10,
    padding: '0.65rem 1rem',
    fontSize: '0.95rem',
    color: 'var(--text)',
    outline: 'none',
  },
  layout: {
    flex: 1,
    display: 'flex',
    overflow: 'hidden',
  },
  list: {
    flex: 1,
    overflowY: 'auto',
    padding: '1rem 2rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.5rem',
  },
  msg: {
    fontSize: '0.875rem',
    color: 'var(--text-faint)',
    padding: '0.5rem 0',
  },
  pagination: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '1rem',
    padding: '0.75rem 0.1rem 0.25rem',
  },
  pageSummary: {
    color: 'var(--text-muted)',
    fontSize: '0.85rem',
  },
  pageActions: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.65rem',
  },
  pageButton: {
    padding: '0.4rem 0.7rem',
    borderRadius: 7,
    border: '1px solid var(--border)',
    background: 'transparent',
    color: 'var(--text-dim)',
    fontSize: '0.85rem',
    fontWeight: 600,
    fontFamily: 'inherit',
    cursor: 'pointer',
  },
  pageNumber: {
    minWidth: 84,
    color: 'var(--text-dim)',
    fontSize: '0.75rem',
    textAlign: 'center',
  },
  row: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.9rem',
    padding: '1rem 1.1rem',
    borderRadius: 12,
    background: 'var(--bg-card)',
    border: '1px solid var(--border)',
    cursor: 'pointer',
    transition: 'background 0.12s, border-color 0.12s',
  },
  clientAvatar: {
    width: 42,
    height: 42,
    borderRadius: '50%',
    background: 'var(--color-info-surface)',
    border: '1px solid var(--color-info-border)',
    color: 'var(--color-info)',
    fontSize: '1rem',
    fontWeight: 700,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  clientInfo: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    gap: '0.3rem',
    minWidth: 0,
  },
  clientAge: {
    fontSize: '0.85rem',
    fontWeight: 600,
    color: 'var(--text-dim)',
    fontVariantNumeric: 'tabular-nums',
  },
  clientNameLine: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '0.35rem 0.5rem',
    minWidth: 0,
  },
  clientName: {
    fontSize: '1.02rem',
    fontWeight: 700,
    color: 'var(--text)',
    letterSpacing: '-0.01em',
    marginRight: '0.15rem',
  },
  clientMeta: {
    fontSize: '0.875rem',
    color: 'var(--text-muted)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  clientStats: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-end',
    gap: '0.2rem',
    flexShrink: 0,
  },
  sessionCount: {
    fontSize: '0.8rem',
    color: 'var(--text-dim)',
    fontWeight: 600,
    fontVariantNumeric: 'tabular-nums',
  },
  sessionNumber: {
    fontSize: '1.05rem',
    fontWeight: 700,
    color: 'var(--text)',
  },
  lastBooked: {
    fontSize: '0.8rem',
    color: 'var(--text-muted)',
    whiteSpace: 'nowrap',
  },
  rowChevron: {
    color: 'var(--text-muted)',
    fontSize: '1.3rem',
    lineHeight: 1,
    flexShrink: 0,
    marginLeft: '0.25rem',
  },
  badge: {
    fontSize: '0.72rem',
    fontWeight: 700,
    padding: '0.1rem 0.55rem',
    whiteSpace: 'nowrap',
    borderRadius: 99,
    border: '1px solid transparent',
  },
  badgeGreen: {
    background: 'var(--color-success-surface)',
    borderColor: 'var(--color-success-border)',
    color: 'var(--color-success)',
  },
  badgeYellow: {
    background: 'var(--color-warning-surface)',
    borderColor: 'var(--color-warning-border)',
    color: 'var(--color-warning)',
  },
  badgeRed: {
    background: 'var(--color-danger-surface)',
    borderColor: 'var(--color-danger-border)',
    color: 'var(--color-danger)',
  },
  badgeGrey: {
    background: 'var(--bg-chip)',
    borderColor: 'var(--border)',
    color: 'var(--text-muted)',
  },
  panel: {
    position: 'absolute', top: 0, right: 0, bottom: 0, width: 'min(960px, 100%)',
    background: 'var(--bg-panel)',
    borderLeft: '1px solid var(--border)',
    display: 'flex',
    flexDirection: 'column',
    zIndex: 10,
  },
  panelHeader: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: '0.75rem',
    padding: '1rem 1.25rem',
    borderBottom: '1px solid var(--border)',
    flexShrink: 0,
  },
  panelTitle: {
    fontSize: '1.25rem',
    fontWeight: 700,
    color: 'var(--text)',
    letterSpacing: '-0.01em',
    overflowWrap: 'anywhere',
  },
  panelBody: {
    flex: 1,
    overflowY: 'auto',
    padding: '1rem 1.25rem 1.25rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
  },
  headerIdentity: { display: 'flex', alignItems: 'center', gap: '1rem', minWidth: 0 },
  headerAvatar: {
    width: 52, height: 52, borderRadius: '50%', flexShrink: 0,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: 'var(--color-info-surface)', border: '1px solid var(--color-info-border)',
    color: 'var(--color-info)', fontSize: '1.35rem', fontWeight: 700,
    boxShadow: '0 1px 2px rgba(0,0,0,0.06), inset 0 1px 0 rgba(255,255,255,0.35)',
  },
  headerStats: { display: 'flex', flexWrap: 'wrap', rowGap: '0.6rem', margin: 0 },
  headerStat: { display: 'flex', flexDirection: 'column-reverse', gap: '0.15rem', padding: '0 0.85rem', whiteSpace: 'nowrap' },
  headerStatDivided: { borderLeft: '1px solid var(--border)' },
  headerStatValue: { margin: 0, fontSize: '1.2rem', fontWeight: 700, color: 'var(--text)', fontVariantNumeric: 'tabular-nums', lineHeight: 1.15 },
  headerStatLabel: { fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-dim)', letterSpacing: '0.02em' },
  phoneBtn: { background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--color-info)', fontSize: '0.95rem', fontWeight: 600, fontFamily: 'inherit' },
  consentSection: {
    borderTop: '1px solid var(--border-faint)',
    paddingTop: '0.85rem',
    display: 'flex',
    flexDirection: 'column',
  },
  sectionLabel: {
    fontSize: '0.7rem',
    fontWeight: 600,
    color: 'var(--text-ghost)',
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
  },
  consentBtn: {
    background: 'var(--bg-chip)',
    border: '1px solid var(--border-strong)',
    borderRadius: 7,
    color: 'var(--text-dim)',
    fontSize: '0.78rem',
    fontWeight: 600,
    padding: '0.45rem 0.75rem',
    cursor: 'pointer',
    alignSelf: 'flex-start',
  },
  contactRow: {
    display: 'flex', alignItems: 'center', gap: '0.5rem',
    background: 'var(--bg-input)', border: '1px solid var(--border)',
    borderRadius: 8, padding: '0.5rem 0.75rem',
    cursor: 'pointer', width: '100%', textAlign: 'left', marginBottom: '0.35rem',
  },
  contactRowStatic: {
    display: 'flex', alignItems: 'center', gap: '0.5rem',
    background: 'var(--bg-input)', border: '1px solid var(--border-faint)',
    borderRadius: 8, padding: '0.5rem 0.75rem',
    width: '100%', marginBottom: '0.35rem',
  },
  contactRowMissing: {
    display: 'flex', alignItems: 'center', gap: '0.5rem',
    padding: '0.5rem 0.75rem', marginBottom: '0.35rem',
    fontSize: '0.78rem', color: 'var(--text-ghost)',
  },
  contactIcon: { fontSize: '0.85rem', color: 'var(--text-ghost)', flexShrink: 0, width: 16, textAlign: 'center' },
  contactValue: { fontSize: '0.82rem', color: 'var(--accent)', fontWeight: 500, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  contactValueStatic: { fontSize: '0.82rem', color: 'var(--text-dim)', fontWeight: 500, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  contactArrow: { fontSize: '0.7rem', color: 'var(--text-ghost)', flexShrink: 0 },
  fieldLabel: {
    display: 'block',
    fontSize: '0.875rem',
    fontWeight: 600,
    color: 'var(--text-dim)',
    marginBottom: '0.4rem',
  },
  profileInput: {
    width: '100%',
    boxSizing: 'border-box',
    resize: 'vertical',
    background: 'var(--bg-input)',
    border: '1px solid var(--border)',
    borderRadius: 10,
    padding: '0.6rem 0.8rem',
    fontSize: '0.95rem',
    color: 'var(--text)',
    fontFamily: 'inherit',
    lineHeight: 1.5,
    outline: 'none',
  },
  historyRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '0.5rem',
    width: '100%',
    padding: '0.6rem 0.7rem',
    margin: '0 -0.7rem',
    boxSizing: 'content-box',
    background: 'transparent',
    border: '1px solid transparent',
    borderRadius: 10,
    color: 'inherit',
    font: 'inherit',
    cursor: 'pointer',
  },
};

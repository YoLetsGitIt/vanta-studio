'use client';

// Everything waiting on the studio, shared by the sidebar list, the Needs action page and
// the strip on Schedule. One fetch serves them all; it reloads when the studio comes back
// to the tab or changes something.
import { useEffect, useState } from 'react';
import { getDashboardAttention, getDepositStatus } from '@/lib/api';
import { ATTENTION_CHANGED_EVENT } from '@/components/GlobalBookingPanel';
import { normalizeBookingSource } from '@/lib/bookingType';
import { useBookingManagement } from '@/lib/bookingManagement';
import { hasArtist } from '@/lib/format';
import { isOverdue as isOverdueRaw, stoppedWalkIns, studioRecordsPayments } from '@/lib/paymentsToRecord.mjs';
import { ageLabel, urgency } from '@/lib/needsActionAge.mjs';
import { mergeByClient } from '@/lib/needsActionMerge.mjs';
import { formatAmount } from '@/lib/money.mjs';

const isOverdue = (b, now) => isOverdueRaw({ ...b, source: normalizeBookingSource(b.source) }, now);

const INACTIVE = ['completed', 'cancelled', 'rejected', 'declined', 'timed_out', 'no_show'];

function needsDeposit(b) {
  const scheduled = Number.isFinite(b.chosen_time ? new Date(b.chosen_time).getTime() : NaN);
  const required = b.deposit_required === true && Number(b.deposit_amount) > 0;
  const paid = Boolean(b.deposit_paid_at || b.deposit_confirmed_at);
  return scheduled && required && !paid && !INACTIVE.includes(b.status);
}

function when(b) {
  const t = b.chosen_time ?? b.proposed_time_primary;
  if (!t) return 'date to be arranged';
  const d = new Date(t);
  return keepTogether(`${d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}`);
}
// A date or time never breaks across lines when a row wraps on a phone ("1 Jan, 1:00 pm").
const keepTogether = text => text.replace(/ /g, '\u00a0');
const shortDate = t => keepTogether(new Date(t).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }));
const money = n => formatAmount(n ?? 0);

// ── One shared fetch ──────────────────────────────────────────────────────────
let snapshot = null;
let loading = null;
const listeners = new Set();
let started = false;

function publish(next) { snapshot = next; listeners.forEach(fn => fn(next)); }

function load() {
  if (loading) return loading;
  loading = getDashboardAttention().then(async d => {
    // Newer backends send the PayID / bank claims with the list; ask per booking only on older ones.
    if (d.deposit_claims) return publish({ ...d, claims: d.deposit_claims, at: Date.now() });
    const unpaid = (d.bookings ?? []).filter(needsDeposit);
    const found = await Promise.all(unpaid.map(b => getDepositStatus(b.id).then(r => [b.id, r.client_claim]).catch(() => [b.id, null])));
    publish({ ...d, claims: Object.fromEntries(found.filter(([, c]) => c)), at: Date.now() });
  }).catch(() => {}).finally(() => { loading = null; });
  return loading;
}

function start() {
  if (started || typeof window === 'undefined') return;
  started = true;
  ['focus', 'booking-deposit-cancelled', 'booking-deposit-received', ATTENTION_CHANGED_EVENT].forEach(e => window.addEventListener(e, () => load()));
  setInterval(() => { if (listeners.size) load(); }, 5 * 60000); // walk-ins stop as time passes
}

export function reloadNeedsAction() { return load(); }

// ── Items ─────────────────────────────────────────────────────────────────────
// Each item: { key, id, title, kind, detail, since, booking?, href?, record, tone, age, action }.
// kind says what it is in a word or two ("Request", "Walk-in"); since is when it started
// waiting on the studio; record means "Record" finishes it (Mark as Complete).
// action is the one button that does the job: { label, type, ... } where type is
//   'next'     open the booking and run its next step (Offer times, Confirm, Assign artist)
//   'record'   open on Mark as Complete
//   'approveReschedule' | 'refundSent' | 'depositReceived'  done right there
//   'open'     open the booking (or href) to decide
// A client with several things waiting is one row: also lists the other jobs, and the
// button is the first job's.
// summary(items): the strip on Schedule. Money says what it is ("1 deposit unpaid",
// "2 refunds to send") rather than "money things".
const MONEY_WORDS = {
  'Deposit unpaid': n => (n === 1 ? '1 deposit unpaid' : `${n} deposits unpaid`),
  'Deposit to check': n => (n === 1 ? '1 deposit to check' : `${n} deposits to check`),
  'Refund to send': n => (n === 1 ? '1 refund to send' : `${n} refunds to send`),
  Reimbursement: n => (n === 1 ? '1 reimbursement' : `${n} reimbursements`),
};
function moneySummary(items) {
  const counts = new Map();
  items.forEach(i => counts.set(i.kind, (counts.get(i.kind) ?? 0) + 1));
  return [...counts].map(([kind, n]) => (MONEY_WORDS[kind] ?? (c => `${c} ${kind.toLowerCase()}`))(n)).join(' · ');
}
export const SECTIONS = [
  { key: 'reply', title: 'Requests', summary: items => `${items.length} ${items.length === 1 ? 'request' : 'requests'}` },
  { key: 'finish', title: 'To finish', summary: items => `${items.length} to finish` },
  { key: 'money', title: 'Money', summary: moneySummary },
];

function buildItems(data, { bookingManagement, paymentRecording, now }) {
  const bookings = data.bookings ?? [];
  // "Artists confirm": a request handed to an artist waits on them, not the studio.
  const withArtist = b => bookingManagement === 'artist' && normalizeBookingSource(b.source) === 'studio' && hasArtist(b.artist_id);
  // Waiting on the client to send their availability: nothing for the studio to do yet.
  const awaitingClient = new Set(data.awaiting_availability ?? []);
  const claims = data.claims ?? {};
  const walkIns = data.open_walkins ?? [];
  const walkInIds = new Set(walkIns.map(w => w.booking_id));
  const fromBooking = (b, extra) => ({ id: b.id, title: b.requester_name || 'Client', booking: b, artist: b.artist_name || null, ...extra });
  const items = [];
  const add = (section, item) => items.push({ section, key: `${item.kind}:${item.id}`, ...item });

  // None of the offered times suited: the client said when they're free, so new times are due.
  const turnedDown = new Map((data.declined_offers ?? []).map(d => [d.booking_id, d.received_at]));
  // The request's next step, as the booking panel will show it.
  const replyLabel = b => (bookingManagement === 'artist'
    ? (normalizeBookingSource(b.source) === 'studio' ? 'Assign artist' : 'Reply')
    : normalizeBookingSource(b.source) === 'studio' || (Array.isArray(b.availability_windows) && b.availability_windows.length) ? 'Offer times' : 'Send link');
  const next = label => ({ label, type: 'next' });
  bookings.filter(b => b.status === 'pending' && !withArtist(b) && !awaitingClient.has(b.id))
    .forEach(b => add('reply', fromBooking(b, turnedDown.has(b.id)
      ? { kind: 'Request', detail: 'None of the times suited', since: turnedDown.get(b.id) || b.created_at, action: next(replyLabel(b) === 'Offer times' ? 'Send new times' : replyLabel(b)) }
      : { kind: 'Request', detail: when(b), since: b.created_at, action: next(replyLabel(b)) })));
  bookings.filter(b => b.status === 'requires_confirmation')
    .forEach(b => add('reply', fromBooking(b, { kind: 'To confirm', detail: when(b), since: b.created_at, action: next('Confirm') })));
  // Clients asking to move their booking; the panel has "Move booking" and "Can't move it".
  (data.reschedule_requests ?? []).forEach(q => add('reply', {
    id: q.booking_id, title: q.requester_name || 'Client', artist: q.artist_name || null,
    booking: { id: q.booking_id, requester_name: q.requester_name, chosen_time: q.chosen_time },
    kind: 'New time', since: q.created_at,
    action: q.preferred_time
      ? { label: `Approve ${new Date(q.preferred_time).toLocaleString('en-AU', { weekday: 'short', hour: 'numeric', minute: '2-digit' })}`, type: 'approveReschedule' }
      : { label: 'Offer times', type: 'open' },
    detail: q.message ? `“${q.message.length > 60 ? `${q.message.slice(0, 60)}…` : q.message}”` : `Booked ${q.chosen_time ? shortDate(q.chosen_time) : '—'}`,
  }));
  // No "Wants to join" here: artists join with the studio code or an email invite, so
  // nobody waits for approval (any left from before are on the Artists page).

  // Walk-ins that have stopped, and past sessions, need their outcome and payment.
  stoppedWalkIns(walkIns, now).forEach(w => add('finish', {
    id: w.booking_id, title: w.requester_name || 'Client', artist: w.artist_name || null,
    booking: { id: w.booking_id, requester_name: w.requester_name || 'Client', chosen_time: w.chosen_time },
    kind: 'Walk-in', detail: `${w.artist_name || 'No artist'} · ${when(w)}`, since: w.chosen_time, record: true, action: { label: 'Finish session', type: 'record' },
  }));
  if (studioRecordsPayments(paymentRecording)) {
    bookings.filter(b => isOverdue(b, now) && !walkInIds.has(b.id))
      .forEach(b => add('finish', fromBooking(b, { kind: 'Session', detail: `${b.artist_name ?? 'No artist'} · ${shortDate(b.chosen_time)}`, since: b.chosen_time, record: true, action: { label: 'Finish session', type: 'record' } })));
  }

  // Deposits paid to the studio's own PayID (or a refund Stripe refused): the studio sends them back.
  (data.refunds_owed ?? []).forEach(r => add('money', {
    id: r.booking_id, title: r.requester_name || 'Client',
    booking: { id: r.booking_id, requester_name: r.requester_name, chosen_time: r.chosen_time },
    kind: 'Refund to send', detail: `${money(r.amount)} deposit`, since: r.cancelled_at || null, tone: 'danger',
    action: { label: 'Mark sent', type: 'refundSent' },
  }));
  bookings.filter(b => needsDeposit(b) && claims[b.id]).forEach(b => add('money', fromBooking(b, {
    kind: 'Deposit to check', since: claims[b.id].recorded_at || b.created_at,
    detail: `Says paid by ${claims[b.id].method === 'payid' ? 'PayID' : 'bank transfer'} · ${shortDate(b.chosen_time)}`,
    action: { label: 'Mark received', type: 'depositReceived', method: claims[b.id].method },
  })));
  bookings.filter(b => needsDeposit(b) && !claims[b.id]).forEach(b => add('money', fromBooking(b, { kind: 'Deposit unpaid', detail: `Booking ${shortDate(b.chosen_time)}`, since: b.created_at, action: { label: 'Open', type: 'open' } })));
  (data.pending_reimbursements ?? []).forEach(r => add('money', { id: r.id, title: r.artist_name || 'Artist', kind: 'Reimbursement', detail: `${money(r.amount)}${r.description ? ` · ${r.description}` : ''}`, href: '/dashboard/financial', since: null, action: { label: 'Review', type: 'open' } }));

  const withAge = items.map(item => ({ ...item, action: item.action ?? { label: 'Open', type: 'open' }, age: ageLabel(item.since, now), tone: item.tone ?? urgency(item.section, item.since, now) }));
  return mergeByClient(withAge, bookings, SECTIONS.map(s => s.key));
}


// Oldest first: whatever has waited longest is the most urgent. Items with no start time go last.
const byWaiting = (a, b) => (a.since ? new Date(a.since).getTime() : Infinity) - (b.since ? new Date(b.since).getTime() : Infinity);

// The raw Needs action data (the attention bookings), for screens that count from it, like
// the Bookings tabs. Shares the one fetch with Needs action and the sidebar.
export function useAttentionData() {
  const [data, setData] = useState(snapshot);
  useEffect(() => {
    start();
    listeners.add(setData);
    if (!snapshot || Date.now() - snapshot.at > 15000) load();
    return () => { listeners.delete(setData); };
  }, []);
  return data;
}

export function useNeedsAction(paymentRecording) {
  const bookingManagement = useBookingManagement();
  const [data, setData] = useState(snapshot);
  useEffect(() => {
    start();
    listeners.add(setData);
    // Fresh enough if another part of the page loaded it a moment ago.
    if (!snapshot || Date.now() - snapshot.at > 15000) load();
    return () => { listeners.delete(setData); };
  }, []);
  if (!data) return { ready: false, total: 0, sections: [], items: [] };
  const items = buildItems(data, { bookingManagement, paymentRecording, now: Date.now() });
  const sections = SECTIONS.map(s => ({ ...s, items: items.filter(i => i.section === s.key).sort(byWaiting) })).filter(s => s.items.length);
  return { ready: true, total: items.length, sections, items };
}

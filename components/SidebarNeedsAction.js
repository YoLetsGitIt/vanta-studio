'use client';

// "Needs action" list in the sidebar (and the phone "More" menu). Bookings open in a
// panel over the current page; artist requests and reimbursements open their page.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { getDashboardAttention, getDepositStatus } from '@/lib/api';
import { openBookingPanel, ATTENTION_CHANGED_EVENT } from '@/components/GlobalBookingPanel';
import { normalizeBookingSource } from '@/lib/bookingType';
import { useBookingManagement } from '@/lib/bookingManagement';
import { hasArtist } from '@/lib/format';
import styles from './SidebarNeedsAction.module.css';

const INACTIVE = ['completed', 'cancelled', 'rejected', 'declined', 'timed_out', 'no_show'];

function needsDeposit(b) {
  const scheduled = Number.isFinite(b.chosen_time ? new Date(b.chosen_time).getTime() : NaN);
  const required = b.deposit_required === true && Number(b.deposit_amount) > 0;
  const paid = Boolean(b.deposit_paid_at || b.deposit_confirmed_at);
  return scheduled && required && !paid && !INACTIVE.includes(b.status);
}

function isOverdue(b, now) {
  if (b.status !== 'confirmed' || !b.chosen_time) return false;
  if (normalizeBookingSource(b.source) === 'import') return false; // history from another system
  const end = new Date(b.chosen_time).getTime() + (b.proposed_duration_minutes ?? b.duration_minutes ?? 60) * 60000;
  return Number.isFinite(end) && end < now;
}

function when(b) {
  const t = b.chosen_time ?? b.proposed_time_primary;
  if (!t) return 'Date to be arranged';
  const d = new Date(t);
  return `${d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}`;
}

const shortDate = t => new Date(t).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });

const bookingItem = (b, lines) => ({ id: b.id, title: b.requester_name ?? 'Client', lines, booking: b });

// paymentRecording: the studio's payment_recording_requirement. Past sessions only need
// an outcome when the studio records payments.
export default function SidebarNeedsAction({ paymentRecording, onNavigate }) {
  const pathname = usePathname();
  const bookingManagement = useBookingManagement();
  const [data, setData] = useState(null);
  const [open, setOpen] = useState({});

  useEffect(() => {
    let live = true;
    // Clients who paid by PayID / bank say so on a separate record, so look those up
    // for each unpaid deposit.
    const load = () => getDashboardAttention().then(async d => {
      // Newer backends send the claims with the list; ask per booking only on older ones.
      if (d.deposit_claims) {
        if (live) setData({ ...d, claims: d.deposit_claims });
        return;
      }
      const unpaid = (d.bookings ?? []).filter(needsDeposit);
      const found = await Promise.all(unpaid.map(b => getDepositStatus(b.id).then(r => [b.id, r.client_claim]).catch(() => [b.id, null])));
      if (live) setData({ ...d, claims: Object.fromEntries(found.filter(([, c]) => c)) });
    }).catch(() => {});
    load();
    // Refresh when the studio comes back to the tab or changes something.
    const timer = setInterval(load, 5 * 60000); // walk-ins stop as time passes
    const events = ['focus', 'booking-deposit-cancelled', 'booking-deposit-received', ATTENTION_CHANGED_EVENT];
    events.forEach(e => window.addEventListener(e, load));
    return () => { live = false; clearInterval(timer); events.forEach(e => window.removeEventListener(e, load)); };
  }, [pathname]);

  if (!data) return null;
  const bookings = data.bookings ?? [];
  // "Artists confirm": a request handed to an artist waits on them, not the studio.
  const withArtist = b => bookingManagement === 'artist' && normalizeBookingSource(b.source) === 'studio' && hasArtist(b.artist_id);
  // Waiting on the client to send their availability: nothing for the studio to do yet.
  const awaitingClient = new Set(data.awaiting_availability ?? []);
  const now = Date.now();
  const claims = data.claims ?? {};
  // Unfinished walk-ins: only the ones that have stopped need anything; the rest are in
  // progress or waiting, so they aren't past sessions yet.
  const walkIns = data.open_walkins ?? [];
  const walkInIds = new Set(walkIns.map(w => w.booking_id));
  const recordsOutcomes = paymentRecording && paymentRecording !== 'none' && paymentRecording !== 'artist_only';
  const groups = [
    { key: 'pending', title: 'Pending requests', tone: 'warning', items: bookings.filter(b => b.status === 'pending' && !withArtist(b) && !awaitingClient.has(b.id)).map(b => bookingItem(b, [when(b)])) },
    { key: 'confirm', title: 'To confirm', tone: 'info', items: bookings.filter(b => b.status === 'requires_confirmation').map(b => bookingItem(b, [when(b)])) },
    // Clients asking to move their booking; the panel has "Move booking" and "Can't move it".
    { key: 'reschedule', title: 'New time requested', tone: 'warning', items: (data.reschedule_requests ?? []).map(q => ({
      id: q.booking_id, title: q.requester_name ?? 'Client', booking: { id: q.booking_id, requester_name: q.requester_name, chosen_time: q.chosen_time },
      lines: [q.message ? `“${q.message.length > 60 ? `${q.message.slice(0, 60)}…` : q.message}”` : 'Wants a different time', `Booked: ${q.chosen_time ? shortDate(q.chosen_time) : '—'}${q.artist_name ? ` · ${q.artist_name}` : ''}`],
    })) },
    // Deposits paid to the studio's own PayID (or a refund Stripe refused): the studio sends them back.
    { key: 'refunds', title: 'Refunds to send', tone: 'danger', items: (data.refunds_owed ?? []).map(r => ({
      id: r.booking_id, title: r.requester_name ?? 'Client', booking: { id: r.booking_id, requester_name: r.requester_name, chosen_time: r.chosen_time },
      lines: [`$${Number(r.amount ?? 0).toFixed(2)} deposit${r.cancelled_at ? ` · cancelled ${shortDate(r.cancelled_at)}` : ''}`],
    })) },
    { key: 'check', title: 'Deposits to check', tone: 'info', items: bookings.filter(b => needsDeposit(b) && claims[b.id]).map(b => bookingItem(b, [`Says paid by ${claims[b.id].method === 'payid' ? 'PayID' : 'bank transfer'}${claims[b.id].recorded_at ? ` · ${shortDate(claims[b.id].recorded_at)}` : ''}`, `Appointment: ${shortDate(b.chosen_time)}`])) },
    { key: 'deposit', title: 'Unpaid deposits', tone: 'danger', items: bookings.filter(b => needsDeposit(b) && !claims[b.id]).map(b => bookingItem(b, [`Appointment: ${shortDate(b.chosen_time)}`])) },
    { key: 'walkins', title: 'Walk-ins to finish', tone: 'warning', items: walkIns.filter(w => w.stopped || (w.open_until && new Date(w.open_until) <= now)).map(w => bookingItem(
      { id: w.booking_id, requester_name: w.requester_name || 'Client', chosen_time: w.chosen_time }, [`${w.artist_name || 'No artist'} · ${when(w)}`])) },
    { key: 'overdue', title: 'Past sessions to finish', tone: 'warning', items: recordsOutcomes ? bookings.filter(b => isOverdue(b, now) && !walkInIds.has(b.id)).sort((a, b) => new Date(a.chosen_time) - new Date(b.chosen_time)).map(b => bookingItem(b, [`${b.artist_name ?? 'No artist'} · ${shortDate(b.chosen_time)}`])) : [] },
    { key: 'artists', title: 'Artist requests', tone: 'info', items: (data.pending_artists ?? []).map(a => ({ id: a.id, title: a.name ?? 'Artist', lines: [a.email || 'Wants to join'], href: '/dashboard/artists' })) },
    { key: 'reimburse', title: 'Reimbursements', tone: 'warning', items: (data.pending_reimbursements ?? []).map(r => ({ id: r.id, title: r.artist_name ?? 'Artist', lines: [`$${Number(r.amount ?? 0).toFixed(2)}${r.description ? ` · ${r.description}` : ''}`], href: '/dashboard/financial' })) },
  ].filter(g => g.items.length);
  const total = groups.reduce((n, g) => n + g.items.length, 0);
  // Three plain sections instead of a stack of folders: what to answer, what to finish,
  // and money. Each shows its most urgent few (groups are listed most urgent first).
  const SECTIONS = [
    ['reply', 'Reply to', ['pending', 'confirm', 'reschedule', 'artists']],
    ['finish', 'Finish up', ['walkins', 'overdue']],
    ['money', 'Money', ['refunds', 'check', 'deposit', 'reimburse']],
  ];
  const SHOWN = 3;

  return (
    <section className={styles.wrap} aria-labelledby="needs-action-title" data-guide="needs-action">
      <h2 id="needs-action-title" className={styles.title}>
        Needs action {total > 0 && <span className={styles.total}>{total}</span>}
      </h2>
      {total === 0 && <p className={styles.empty}>You’re all caught up.</p>}
      {SECTIONS.map(([key, title, keys]) => {
        const items = keys.flatMap(k => {
          const g = groups.find(x => x.key === k);
          return g ? g.items.map(item => ({ ...item, tag: GROUP_TAGS[k] ?? g.title, tone: g.tone, key: `${k}:${item.id}` })) : [];
        });
        if (!items.length) return null;
        const expanded = Boolean(open[key]);
        const shown = expanded ? items : items.slice(0, SHOWN);
        return (
          <div key={key} className={styles.group} role="group" aria-labelledby={`needs-${key}`}>
            <h3 id={`needs-${key}`} className={styles.groupHead}>
              <span className={styles.groupTitle}>{title}</span>
              <span className={styles.count}>{items.length}</span>
            </h3>
            <ul className={styles.list}>
              {shown.map(item => (
                <li key={item.key}>
                  {item.booking ? (
                    <button type="button" className={styles.item} data-booking-id={item.id} onClick={() => { onNavigate?.(); openBookingPanel(item.id, item.booking); }}>
                      <ItemBody item={item} />
                    </button>
                  ) : (
                    <Link href={item.href} className={styles.item} onClick={onNavigate}>
                      <ItemBody item={item} />
                    </Link>
                  )}
                </li>
              ))}
            </ul>
            {items.length > SHOWN && (
              <button type="button" className={styles.more} aria-expanded={expanded} onClick={() => setOpen(o => ({ ...o, [key]: !expanded }))}>
                {expanded ? 'Show fewer' : `Show all ${items.length}`}
              </button>
            )}
          </div>
        );
      })}
    </section>
  );
}

// What each item is, in a few words, shown beside it.
const GROUP_TAGS = {
  pending: 'Request', confirm: 'To confirm', reschedule: 'New time requested', artists: 'Wants to join',
  walkins: 'Walk-in to finish', overdue: 'Session to finish',
  refunds: 'Refund to send', check: 'Deposit to check', deposit: 'Deposit unpaid', reimburse: 'Reimbursement',
};

function ItemBody({ item }) {
  return (
    <>
      <span className={styles.itemTop}>
        <span className={styles.itemTitle}>{item.title}</span>
        <span className={`${styles.tag} ${styles[item.tone]}`}>{item.tag}</span>
      </span>
      {item.lines.slice(0, 1).map(line => <span key={line} className={styles.itemSub}>{line}</span>)}
    </>
  );
}

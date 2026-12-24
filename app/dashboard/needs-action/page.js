'use client';

// Needs action: everything waiting on the studio, oldest first, in one place. The sidebar
// shows the oldest few of each section and links here. Sessions to finish have a Record
// button that opens straight on Mark as Complete; sessions over 30 days old can be cleared
// in one go as "didn't happen" (recorded as no-shows, nothing paid, nothing sent to clients).
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { openBookingPanel, ATTENTION_CHANGED_EVENT } from '@/components/GlobalBookingPanel';
import Dialog from '@/components/ui/Dialog';
import { bookingActions } from '@/lib/bookingActions';
import { showError, showFeedback } from '@/lib/feedback';
import { approveRescheduleRequest, approveStudioArtist, markRefundSent } from '@/lib/api';
import { forgetBookings } from '@/lib/bookingCache';
import { invalidatePrefix } from '@/lib/cache';
import { oldSessions, OLD_SESSION_DAYS } from '@/lib/needsActionAge.mjs';
import { useNeedsAction, SECTIONS } from '@/lib/needsAction';
import { usePaymentRecording } from '@/lib/usePaymentRecording';
import st from './needsAction.module.css';

const ALL = 'all';

export default function NeedsActionPage() {
  const paymentRecording = usePaymentRecording();
  const { ready, total, sections } = useNeedsAction(paymentRecording);
  const [show, setShow] = useState(ALL);
  const [artist, setArtist] = useState(ALL);
  const [clearing, setClearing] = useState(false);
  // The sidebar's "See all" links here with ?show=finish etc.
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('show');
    if (SECTIONS.some(s => s.key === wanted)) setShow(wanted);
  }, []);

  const artists = [...new Set(sections.flatMap(s => s.items.map(i => i.artist)).filter(Boolean))].sort();
  const visible = sections
    .filter(s => show === ALL || s.key === show)
    .map(s => ({ ...s, items: artist === ALL ? s.items : s.items.filter(i => i.artist === artist) }))
    .filter(s => s.items.length);

  return (
    <div className={st.page}>
      <header className={st.head}>
        <h1 className={st.title}>Needs action</h1>
        <p className={st.sub}>
          {!ready ? 'Loading…' : total === 0 ? 'You’re all caught up.' : `${total} ${total === 1 ? 'thing is' : 'things are'} waiting on you. The ones waiting longest are at the top.`}
        </p>
      </header>

      {ready && total > 0 && (
        <div className={st.filters}>
          <div className={st.chips} role="group" aria-label="Show">
            <button type="button" className={st.chip} aria-pressed={show === ALL} onClick={() => setShow(ALL)}>All <span>{total}</span></button>
            {sections.map(s => (
              <button key={s.key} type="button" className={st.chip} aria-pressed={show === s.key} onClick={() => setShow(s.key)}>{s.title} <span>{s.items.length}</span></button>
            ))}
          </div>
          {artists.length > 1 && (
            <select className={st.artist} aria-label="Artist" value={artist} onChange={e => setArtist(e.target.value)}>
              <option value={ALL}>All artists</option>
              {artists.map(a => <option key={a} value={a}>{a}</option>)}
            </select>
          )}
        </div>
      )}

      {visible.map(s => (
        <section key={s.key} className={st.section} aria-labelledby={`na-${s.key}`}>
          <h2 id={`na-${s.key}`} className={st.sectionHead}>{s.title} <span>{s.items.length}</span></h2>
          {s.key === 'finish' && oldSessions(s.items).length > 0 && (
            <div className={st.oldNote}>
              <p>{oldSessions(s.items).length === 1 ? 'One session is' : `${oldSessions(s.items).length} sessions are`} over {OLD_SESSION_DAYS} days old. If they didn’t happen, clear them in one go.</p>
              <button type="button" className="studio-button studio-button--secondary studio-button--sm" onClick={() => setClearing(true)}>Clear old sessions</button>
            </div>
          )}
          <ul className={st.list}>
            {s.items.map(item => <Row key={item.key} item={item} />)}
          </ul>
        </section>
      ))}
      {ready && total > 0 && !visible.length && <p className={st.sub}>Nothing here for {artist}.</p>}
      {clearing && <ClearOldSessions sessions={oldSessions(visible.flatMap(s => s.items))} onClose={() => setClearing(false)} />}
    </div>
  );
}

// The job's own button, done in one tap: open the booking on its next step (Offer
// times, Confirm), on Mark as Complete (Record), or do it right here (Approve, Mark
// received, Mark sent). Opening to look is the name or the row.
async function runInline(item) {
  const first = (item.title || 'the client').split(' ')[0];
  switch (item.action.type) {
    case 'approveReschedule': await approveRescheduleRequest(item.id); return `Moved. ${first} has been emailed the new time`;
    case 'approveArtist': await approveStudioArtist(item.id); return `${item.title} has joined your studio`;
    case 'refundSent': await markRefundSent(item.id); return `Refund to ${first} recorded as sent`;
    case 'depositReceived': await bookingActions.markDepositReceived(item.id, item.action.method); return `Deposit from ${first} marked received`;
    default: return null;
  }
}
const INLINE = new Set(['approveReschedule', 'approveArtist', 'refundSent', 'depositReceived']);

function Row({ item }) {
  const [busy, setBusy] = useState(false);
  const open = () => openBookingPanel(item.id, item.booking);
  const kinds = [item.kind, ...(item.also ?? []).map(a => a.kind)];
  const body = (
    <>
      <span className={st.name}>{item.title}</span>
      <span className={st.detail}><span className={st.kind}>{kinds.join(' · ')}</span>{item.detail ? ` · ${item.detail}` : ''}</span>
    </>
  );
  const { action } = item;
  async function act() {
    if (action.type === 'record') return openBookingPanel(item.id, item.booking, { finish: true });
    if (action.type === 'next') return openBookingPanel(item.id, item.booking, { next: true });
    if (!INLINE.has(action.type)) return item.booking ? open() : window.location.assign(item.href);
    setBusy(true);
    try {
      const done = await runInline(item);
      forgetBookings(); invalidatePrefix('bookings:'); invalidatePrefix('dashboard:');
      window.dispatchEvent(new Event('booking-created'));
      window.dispatchEvent(new Event(ATTENTION_CHANGED_EVENT));
      if (done) showFeedback(done, 'success');
    } catch (e) { showError(e); setBusy(false); }
  }
  const primary = action.type !== 'open';
  return (
    <li className={st.row}>
      {item.booking
        ? <button type="button" className={st.main} data-booking-id={item.id} onClick={open}>{body}</button>
        : <Link href={item.href} className={st.main}>{body}</Link>}
      {item.age && <span className={`${st.age} ${st[item.tone] ?? ''}`} title={`Waiting ${item.age}`}>{item.age}</span>}
      {action.type === 'open' && !item.booking
        ? <Link href={item.href} className="studio-button studio-button--secondary studio-button--sm">{action.label}</Link>
        : (
          <button type="button" className={`studio-button studio-button--sm${primary ? '' : ' studio-button--secondary'}`} onClick={act} disabled={busy}
            aria-label={`${action.label}: ${item.title}`}>
            {busy ? 'Saving…' : action.label}
          </button>
        )}
    </li>
  );
}

// Sessions over 30 days old, all ticked: untick any that did happen, then mark the rest as
// didn't happen. Each is saved as a no-show with nothing paid; clients aren't told.
function ClearOldSessions({ sessions, onClose }) {
  const [picked, setPicked] = useState(() => new Set(sessions.map(i => i.id)));
  const [saving, setSaving] = useState(false);
  const n = picked.size;
  const toggle = id => setPicked(p => { const next = new Set(p); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  async function clear() {
    setSaving(true);
    let done = 0;
    for (const id of picked) {
      try { await bookingActions.noShow(id); done += 1; } catch { /* left in the list */ }
    }
    window.dispatchEvent(new Event('booking-created'));
    window.dispatchEvent(new Event(ATTENTION_CHANGED_EVENT));
    setSaving(false);
    if (done === n) showFeedback(done === 1 ? 'Cleared 1 old session' : `Cleared ${done} old sessions`, 'success');
    else showFeedback(`Cleared ${done} of ${n}. The rest couldn’t be saved; try them one at a time.`, 'error');
    onClose();
  }
  return (
    <Dialog
      title="Clear old sessions"
      description={`These ended over ${OLD_SESSION_DAYS} days ago and were never finished. Untick any that did happen, and record those with Record instead.`}
      onClose={saving ? () => {} : onClose}
      maxWidth={520}
      footer={(
        <>
          <button type="button" className="studio-button studio-button--secondary" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="button" className="studio-button" onClick={clear} disabled={saving || n === 0}>
            {saving ? 'Clearing…' : n === 1 ? 'Mark 1 as didn’t happen' : `Mark ${n} as didn’t happen`}
          </button>
        </>
      )}
    >
      <ul className={st.pickList}>
        {sessions.map(i => (
          <li key={i.id}>
            <label className={st.pick}>
              <input type="checkbox" checked={picked.has(i.id)} onChange={() => toggle(i.id)} disabled={saving} />
              <span className={st.pickText}><span className={st.name}>{i.title}</span><span className={st.detail}>{i.detail}</span></span>
            </label>
          </li>
        ))}
      </ul>
      <p className={st.pickNote}>They’re saved as no-shows with nothing paid, so payouts aren’t held up. Clients aren’t told.</p>
    </Dialog>
  );
}

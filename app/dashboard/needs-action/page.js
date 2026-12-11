'use client';

// Needs action: everything waiting on the studio, oldest first, in one place. The sidebar
// shows the oldest few of each section and links here. Sessions to finish have a Record
// button that opens straight on Mark as Complete.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { openBookingPanel } from '@/components/GlobalBookingPanel';
import { useNeedsAction, SECTIONS } from '@/lib/needsAction';
import { usePaymentRecording } from '@/lib/usePaymentRecording';
import st from './needsAction.module.css';

const ALL = 'all';

export default function NeedsActionPage() {
  const paymentRecording = usePaymentRecording();
  const { ready, total, sections } = useNeedsAction(paymentRecording);
  const [show, setShow] = useState(ALL);
  const [artist, setArtist] = useState(ALL);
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
          <ul className={st.list}>
            {s.items.map(item => <Row key={item.key} item={item} />)}
          </ul>
        </section>
      ))}
      {ready && total > 0 && !visible.length && <p className={st.sub}>Nothing here for {artist}.</p>}
    </div>
  );
}

function Row({ item }) {
  const open = () => openBookingPanel(item.id, item.booking);
  const body = (
    <>
      <span className={st.name}>{item.title}</span>
      <span className={st.detail}><span className={st.kind}>{item.kind}</span>{item.detail ? ` · ${item.detail}` : ''}</span>
    </>
  );
  return (
    <li className={st.row}>
      {item.booking
        ? <button type="button" className={st.main} data-booking-id={item.id} onClick={open}>{body}</button>
        : <Link href={item.href} className={st.main}>{body}</Link>}
      {item.age && <span className={`${st.age} ${st[item.tone] ?? ''}`} title={`Waiting ${item.age}`}>{item.age}</span>}
      {item.record
        ? <button type="button" className="studio-button studio-button--sm" onClick={() => openBookingPanel(item.id, item.booking, { finish: true })}>Record</button>
        : item.booking
          ? <button type="button" className="studio-button studio-button--secondary studio-button--sm" onClick={open}>Open</button>
          : <Link href={item.href} className="studio-button studio-button--secondary studio-button--sm">Open</Link>}
    </li>
  );
}

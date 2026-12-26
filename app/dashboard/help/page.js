'use client';

// Help: practice booking, "a day at the studio" guides, how-to videos, what artists see in
// the app, and a setup call. Searchable.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { GUIDES, startGuide } from '@/lib/helpGuides';
import { HELP_VIDEOS } from '@/lib/helpVideos';
import { startPractice } from '@/lib/practice';
import Dialog from '@/components/ui/Dialog';
import DesktopOnly from '@/components/DesktopOnly';
import st from './help.module.css';

const SETUP_CALL_URL = process.env.NEXT_PUBLIC_SETUP_CALL_URL || '';
// Where studios reach Vanta (the same address as Studio's landing page and sign-up).
const SUPPORT_EMAIL = 'support@vanta.tattoo';
const fmt = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

export default function HelpPage() {
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  async function practice() {
    setStarting(true);
    try { await startPractice(); router.push('/dashboard/schedule'); } finally { setStarting(false); }
  }
  const [query, setQuery] = useState('');
  const [playing, setPlaying] = useState(null);
  const q = query.trim().toLowerCase();
  const match = (...parts) => !q || parts.join(' ').toLowerCase().includes(q);

  const guides = GUIDES.filter(g => match(g.title, g.summary, ...g.steps.map(s => `${s.title} ${s.body}`)));
  // Only videos that are recorded: each one appears as soon as it's added.
  const videos = HELP_VIDEOS.filter(v => v.src && match(v.title, v.topic, v.keywords));
  const topics = useMemo(() => [...new Set(videos.map(v => v.topic))], [videos]);
  const practiceShown = match('practice booking request confirm deposit consent complete payout try');
  const artistsShown = match('artists app see what artists see phone tour');
  const nothing = !guides.length && !videos.length && !practiceShown && !artistsShown;

  return (
    <div className={st.page}>
      <header className={st.head}>
        <h1 className={st.title}>Help</h1>
        <input className={st.search} type="search" placeholder="Search help, e.g. walk-ins or payouts" aria-label="Search help"
          value={query} onChange={e => setQuery(e.target.value)} />
      </header>

      {practiceShown && (
        <DesktopOnly compact feature="The practice booking" why="It walks you around the schedule and booking panel side by side, which needs a bigger screen.">
        <section className={st.practice} aria-labelledby="practice-title">
          <div>
            <p className={st.eyebrow}>Try it</p>
            <h2 id="practice-title" className={st.h2}>Run a practice booking</h2>
            <p className={st.lead}>Take a pretend booking from request to payout using the real screens: confirm it, see the deposit and consent come in, finish the session and watch it reach payouts. Nothing is saved and nobody is emailed. It disappears when you finish.</p>
          </div>
          <button type="button" className="studio-button" onClick={practice} disabled={starting}>{starting ? 'Starting…' : 'Start practice booking'}</button>
        </section>
        </DesktopOnly>
      )}

      {guides.length > 0 && (
        <section aria-labelledby="guides-title">
          <h2 id="guides-title" className={st.h2}>A day at the studio</h2>
          <p className={st.lead}>Short guides that point at the real screens. About a minute each.</p>
          <ul className={st.guides}>
            {guides.map(g => (
              <li key={g.id}>
                <button type="button" className={st.guide} onClick={() => startGuide(g.id)}>
                  <span className={st.guideTitle}>{g.title}</span>
                  <span className={st.guideSummary}>{g.summary}</span>
                  <span className={st.guideMeta}>{g.steps.length} steps · Start guide →</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {videos.length > 0 && (
        <section aria-labelledby="videos-title">
          <h2 id="videos-title" className={st.h2}>How-to videos</h2>
          {topics.map(topic => (
            <div key={topic} className={st.topic}>
              <h3 className={st.h3}>{topic}</h3>
              <ul className={st.videos}>
                {videos.filter(v => v.topic === topic).map(v => (
                  <li key={v.id}>
                    <button type="button" className={st.video} onClick={() => setPlaying(v)}>
                      <span className={st.thumb} style={v.poster ? { backgroundImage: `url(${v.poster})` } : undefined}><span className={st.play} aria-hidden="true">▶</span></span>
                      <span className={st.videoTitle}>{v.title}</span>
                      {v.duration ? <span className={st.videoMeta}>{fmt(v.duration)}</span> : null}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      {artistsShown && (
        <section className={st.row} aria-labelledby="artists-title">
          <div>
            <h2 id="artists-title" className={st.h2}>What your artists see</h2>
            <p className={st.lead}>A tour of the Vanta app from your artists’ side, so you can explain it to them and know what to expect.</p>
          </div>
          <Link className="studio-button studio-button--secondary" href="/dashboard/help/artists">Open</Link>
        </section>
      )}

      {nothing && <p className={st.lead} role="status">Nothing matches “{query}”. Try another word, or ask us below.</p>}

      <section className={st.row} aria-labelledby="ask-title">
        <div>
          <h2 id="ask-title" className={st.h2}>Still stuck?</h2>
          <p className={st.lead}>
            Email us at <a href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Help with Vanta Studio')}`} className="vanta-link">{SUPPORT_EMAIL}</a> and we’ll get back to you.
            {SETUP_CALL_URL ? ' Or book a free 15-minute call and we’ll set it up with you.' : ''}
          </p>
        </div>
        <div className={st.rowActions}>
          <a className="studio-button" href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Help with Vanta Studio')}`}>Email us</a>
          {SETUP_CALL_URL && <a className="studio-button studio-button--secondary" href={SETUP_CALL_URL} target="_blank" rel="noreferrer">Book a setup call</a>}
          <Link className="studio-button studio-button--secondary" href="/dashboard/setup">Setup</Link>
          <Link className="studio-button studio-button--ghost" href="/dashboard/whats-new">What’s new</Link>
        </div>
      </section>

      {playing && <VideoDialog video={playing} onClose={() => setPlaying(null)} />}
    </div>
  );
}

function VideoDialog({ video, onClose }) {
  const ref = useRef(null);
  useEffect(() => { ref.current?.play?.().catch(() => {}); }, []);
  return (
    <Dialog title={video.title} onClose={onClose} maxWidth={960}>
      <video ref={ref} className={st.player} src={video.src} poster={video.poster} controls playsInline preload="metadata" />
    </Dialog>
  );
}

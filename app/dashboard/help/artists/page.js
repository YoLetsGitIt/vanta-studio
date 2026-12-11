'use client';

// What your artists see: the narrated tour of the Vanta app from the artist's side, the
// app's artist features with real screens, and how the app and your studio connect.
import { useRef } from 'react';
import Link from 'next/link';
import { ARTIST_APP_TOUR } from '@/lib/artistAppTour';
import { ARTIST_FEATURE_CATALOG } from '@/lib/artistFeatureCatalog';
import st from '../help.module.css';
import ast from './artists.module.css';

const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// How the app and the studio meet. Kept to what both sides already do today.
const CONNECTED = [
  ['Joining your studio', 'Artists enter your studio code in the app (Edit profile → Join with a studio code) and are connected straight away.'],
  ['One schedule', 'Bookings at your studio show in the artist’s app as well as on your schedule.'],
  ['Their hours and rates', 'Artists set their working hours, rates and appointment types in the app, so clients see when they’re free and what they charge.'],
  ['Your studio’s rules', 'For bookings at your studio, your booking form, consent form and deposit settings apply.'],
  ['Finishing a session', 'Artists can Mark as Complete from the app too: the length, price, split and a photo of the work.'],
];

export default function ArtistsSeePage() {
  const video = useRef(null);
  const seek = at => { const v = video.current; if (!v) return; v.currentTime = at; v.play?.().catch(() => {}); v.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
  // Views & saves isn't in the artist app right now, so it isn't shown here.
  const features = ARTIST_FEATURE_CATALOG.filter(f => f.id !== 'analytics');

  return (
    <div className={st.page}>
      <header className={st.head}>
        <Link href="/dashboard/help" className={ast.back}>← Help</Link>
        <h1 className={st.title}>What your artists see</h1>
        <p className={st.lead}>Your artists use the Vanta app on their phone. Here’s what it looks like from their side, so you can walk them through it.</p>
      </header>

      <section aria-labelledby="tour-title" className={ast.tour}>
        <div className={ast.videoWrap}>
          <video ref={video} className={st.player} src={ARTIST_APP_TOUR.src} poster={ARTIST_APP_TOUR.poster} controls playsInline preload="metadata" />
        </div>
        <div className={ast.chapters}>
          <h2 id="tour-title" className={st.h2}>{ARTIST_APP_TOUR.title}</h2>
          <p className={ast.meta}>{fmt(ARTIST_APP_TOUR.duration)} · {ARTIST_APP_TOUR.context}</p>
          <ol>
            {ARTIST_APP_TOUR.chapters.map(c => (
              <li key={c.at}><button type="button" onClick={() => seek(c.at)}><span>{fmt(c.at)}</span>{c.title}</button></li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="connected-title">
        <h2 id="connected-title" className={st.h2}>How the app and your studio connect</h2>
        <dl className={ast.connected}>
          {CONNECTED.map(([term, text]) => <div key={term}><dt>{term}</dt><dd>{text}</dd></div>)}
        </dl>
      </section>

      <section aria-labelledby="features-title">
        <h2 id="features-title" className={st.h2}>In the app</h2>
        <ul className={ast.features}>
          {features.map(f => (
            <li key={f.id} className={ast.feature}>
              {f.images?.[0] && <img src={f.images[0]} alt={`Vanta app: ${f.title}`} loading="lazy" className={ast.shot} />}
              <div>
                <p className={ast.section}>{f.section}</p>
                <h3 className={ast.featureTitle}>{f.title}</h3>
                <p className={ast.featureText}>{f.desc}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

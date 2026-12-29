'use client';

// Setup: is the studio ready to take bookings, the checklist (ticked off from the studio's
// own records), and the way into guided setup.
import { useState } from 'react';
import Link from 'next/link';
import StudioSetupChecklist from '@/components/StudioSetupChecklist';
import ReadyCheck from '@/components/ReadyCheck';
import { SETUP_STEPS, isStepDone } from '@/lib/studioSetup';
import st from '@/components/StudioSetup.module.css';

export default function SetupPage() {
  const [state, setState] = useState(null);
  const done = state ? SETUP_STEPS.filter(step => isStepDone(state, step.id)).length : 0;
  const started = done > 0;
  const finished = state ? done === SETUP_STEPS.length : false;

  return (
    <div className={st.page}>
      <header className={st.pageHead}>
        <h1 className={st.pageTitle}>Set up your studio</h1>
        <p className={st.pageLead}>Everything clients need to book you, and what’s left to do.</p>
      </header>

      <section className={`${st.card} ${st.guided}`} aria-labelledby="guided-title">
        <div>
          <h2 id="guided-title" className={st.cardTitle}>Guided setup</h2>
          <p className={st.cardLead}>One step at a time: opening hours, artists, bookings and payments. About 10 minutes, and you can stop any time.</p>
        </div>
        {/* Finished: going through it again, not "continuing" it. */}
        <Link className={`studio-button${finished ? ' studio-button--secondary' : ''}`} href="/dashboard/setup/start">{finished ? 'Go through setup again' : started ? 'Continue guided setup' : 'Start guided setup'}</Link>
      </section>

      <ReadyCheck facts={state?.facts} />
      <StudioSetupChecklist onLoaded={setState} />
    </div>
  );
}

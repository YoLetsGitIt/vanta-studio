'use client';

// The practice booking's coach: one card that says what's happening and what to do next,
// with "pretend the client did it" buttons for the client's side. Mounted in the dashboard
// layout; does nothing unless a practice is running (lib/practice.js).
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { openBookingPanel } from '@/components/GlobalBookingPanel';
import { PRACTICE_EVENT, PRACTICE_ID, STAGES, applyPractice, endPractice, practiceState, startPractice, updatePractice } from '@/lib/practice';
import st from './PracticeCoach.module.css';
import { formatAmount } from '@/lib/money.mjs';

const when = iso => iso ? new Date(iso).toLocaleString('en-AU', { weekday: 'long', hour: 'numeric', minute: '2-digit' }) : '';
const money = n => formatAmount(n ?? 0);

export default function PracticeCoach() {
  const router = useRouter();
  const [state, setState] = useState(null);
  const opened = useRef(false);

  useEffect(() => {
    const read = () => setState(practiceState());
    read();
    window.addEventListener(PRACTICE_EVENT, read);
    return () => window.removeEventListener(PRACTICE_EVENT, read);
  }, []);

  // A new practice opens its request straight away.
  useEffect(() => {
    if (state?.stage === 'request' && !opened.current) {
      opened.current = true;
      setTimeout(() => openBookingPanel(PRACTICE_ID, state.booking), 300);
    }
    if (!state) opened.current = false;
  }, [state]);

  if (!state) return null;
  const b = state.booking;
  const first = (b.requester_name || 'Jamie').split(' ')[0];
  const artist = b.artist_name?.split(' (')[0] || 'the artist';
  const open = () => openBookingPanel(PRACTICE_ID, b);
  const share = Math.round(Number(b.final_price ?? b.estimated_quote ?? 0) * (1 - (state.studioCut ?? 0) / 100) * 100) / 100;

  const steps = {
    request: {
      title: `${first} sent a booking request`,
      body: `${first} wants a small fine-line piece with ${artist} and asked for ${when(b.proposed_time_primary)}. Open the request and give them a time: Book a time or Confirm, or Offer times to send a few options.`,
      actions: [['Open the request', open], ['Do this step for me', () => updatePractice(s => applyPractice(s, 'confirm'))]],
    },
    booked: {
      title: 'Booked. Now the deposit',
      body: `It’s booked for ${when(b.chosen_time)} and on the schedule. In real life ${first} would get a confirmation email asking for the ${money(b.deposit_amount)} deposit. Nothing is sent in practice, so pretend they paid.`,
      actions: [[`Pretend ${first} paid`, () => updatePractice(s => ({ ...s, stage: 'paid', booking: { ...s.booking, deposit_paid_at: new Date().toISOString(), deposit_confirmed_at: new Date().toISOString() } }))], ['Look at the booking', open]],
    },
    paid: {
      title: 'Deposit paid. Now consent',
      body: `The booking now shows the deposit as paid. Before their booking, ${first} signs your consent form from their email. Pretend they’ve signed it, then open the booking to see it.`,
      actions: [[`Pretend ${first} signed`, () => updatePractice(s => ({ ...s, stage: 'signed', signedAt: new Date().toISOString() }))], ['Look at the booking', open]],
    },
    signed: {
      title: 'Consent signed. It’s the day',
      body: `${first} has signed, so you’ll see it on the booking. Jump ahead to just after the session to finish it.`,
      actions: [['Skip to after the session', () => updatePractice(s => {
        const start = new Date(Date.now() - ((s.booking.proposed_duration_minutes ?? 120) + 15) * 60000).toISOString();
        return { ...s, stage: 'session', booking: { ...s.booking, chosen_time: start } };
      })], ['Look at the booking', open]],
    },
    session: {
      title: 'Finish the session',
      body: `Open the booking and press Finish session. Record the final price, how ${first} paid the balance and a photo of the work. Any photo will do; it isn’t uploaded.`,
      actions: [['Open the booking', open], ['Do this step for me', () => updatePractice(s => applyPractice(s, 'outcome', { outcome: 'completed', final_price: s.booking.estimated_quote }))]],
    },
    done: {
      title: 'Finished and paid',
      body: `${first}’s session is complete and the payment is recorded, so it counts towards ${artist}’s payout. Have a look.`,
      actions: [['See it in Payouts', () => { updatePractice({ stage: 'payout' }); router.push('/dashboard/financial?tab=payouts'); }]],
    },
    payout: {
      title: 'That’s a whole booking',
      body: `${artist} is owed about ${money(share)} for ${first}’s session after the studio’s share. Once you’ve paid them, Record payout keeps it in their history. That’s request to payout. The practice booking is gone when you finish.`,
      actions: [['Finish practice', () => { endPractice(); router.push('/dashboard/help'); }]],
    },
    stopped: {
      title: b.status === 'rejected' ? 'Request declined' : 'Booking cancelled',
      body: `In real life ${first} would get an email${b.status === 'cancelled' && b.deposit_paid_at ? ' and their deposit back' : ''}. Start again to try the rest of the booking.`,
      actions: [['Start again', () => { endPractice(); startPractice(); }], ['Finish practice', endPractice]],
    },
  };
  const step = steps[state.stage] ?? steps.request;
  const n = STAGES.indexOf(state.stage);

  return (
    <aside className={st.coach} aria-live="polite" aria-label="Practice booking">
      <div className={st.top}>
        <span className={st.badge}>Practice</span>
        {n >= 0 && <span className={st.count}>{n + 1} of {STAGES.length}</span>}
        <button type="button" className={st.end} onClick={endPractice}>End practice</button>
      </div>
      <h2 className={st.title}>{step.title}</h2>
      <p className={st.body}>{step.body}</p>
      <div className={st.actions}>
        {step.actions.map(([label, run], i) => (
          <button key={label} type="button" className={`studio-button studio-button--sm ${i ? 'studio-button--secondary' : ''}`} onClick={run}>{label}</button>
        ))}
      </div>
      {n >= 0 && <div className={st.meter} aria-hidden="true">{STAGES.map((s, i) => <span key={s} data-on={i <= n || undefined} />)}</div>}
    </aside>
  );
}

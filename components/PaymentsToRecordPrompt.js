'use client';

// "Payments to record": when the studio opens or comes back to Vanta Studio (away 10+ minutes)
// with finished sessions nobody has recorded, and nothing is in the chair right now, list them.
// Each opens its booking to Mark as Complete; after one is recorded the list comes back with
// the rest. "Not now" is there but quiet, and puts it off for two hours.
import { useCallback, useEffect, useRef, useState } from 'react';
import Dialog from '@/components/ui/Dialog';
import { getDashboardAttention } from '@/lib/api';
import { openBookingPanel, ATTENTION_CHANGED_EVENT } from '@/components/GlobalBookingPanel';
import { practiceState } from '@/lib/practice';
import { sessionsToRecord, sessionInProgress, shouldPrompt, PROMPT_SNOOZE_MS, AWAY_MS } from '@/lib/paymentsToRecord.mjs';
import st from './PaymentsToRecordPrompt.module.css';

const SHOWN = 6;
const snoozeKey = userId => `vanta-payments-prompt-snooze:${userId}`;
const readSnooze = userId => { try { return Number(localStorage.getItem(snoozeKey(userId))) || null; } catch { return null; } };

function when(at) {
  const d = new Date(at);
  if (!Number.isFinite(d.getTime())) return '';
  const today = new Date();
  const day = d.toDateString() === today.toDateString() ? 'Today'
    : d.toDateString() === new Date(today.getTime() - 864e5).toDateString() ? 'Yesterday'
      : d.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' });
  return `${day}, ${d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}`;
}

// Something else is on screen (a dialog, the booking panel): don't stack on top of it.
const somethingOpen = () => Boolean(document.querySelector('dialog[open]') || document.querySelector('.studio-global-panel'));

export default function PaymentsToRecordPrompt({ userId, paymentRecording, enabled }) {
  const [items, setItems] = useState(null);
  const recording = useRef(false); // they pressed Finish session: show the rest once it's done
  const awaySince = useRef(null);

  const check = useCallback(async ({ force = false } = {}) => {
    if (!enabled || !userId || practiceState()) return;
    if (!force && shouldPrompt({ items: [1], busy: false, snoozedUntil: readSnooze(userId), now: Date.now() }) === false) return;
    try {
      const attention = await getDashboardAttention();
      const now = Date.now();
      const list = sessionsToRecord(attention, paymentRecording, now);
      if (!shouldPrompt({ items: list, busy: sessionInProgress(attention, now), snoozedUntil: readSnooze(userId), now })) {
        if (!list.length) recording.current = false;
        return;
      }
      if (somethingOpen()) return;
      setItems(list);
    } catch { /* offline: next time */ }
  }, [enabled, userId, paymentRecording]);

  // On opening the dashboard, and on coming back after being away a while.
  useEffect(() => {
    if (!enabled) return undefined;
    const first = setTimeout(() => check(), 1500);
    const away = () => { if (document.visibilityState === 'hidden') awaySince.current ??= Date.now(); };
    const back = () => {
      if (document.visibilityState !== 'visible') return;
      const since = awaySince.current;
      awaySince.current = null;
      if (since && Date.now() - since >= AWAY_MS) check();
    };
    const blur = () => { awaySince.current ??= Date.now(); };
    document.addEventListener('visibilitychange', away);
    document.addEventListener('visibilitychange', back);
    window.addEventListener('blur', blur);
    window.addEventListener('focus', back);
    return () => {
      clearTimeout(first);
      document.removeEventListener('visibilitychange', away);
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('blur', blur);
      window.removeEventListener('focus', back);
    };
  }, [enabled, check]);

  // After recording one from here, bring the rest back once the booking panel has closed.
  useEffect(() => {
    let timer;
    const changed = () => {
      if (!recording.current) return;
      clearTimeout(timer);
      const retry = (tries = 0) => {
        timer = setTimeout(() => {
          if (somethingOpen() && tries < 40) { retry(tries + 1); return; }
          check({ force: true });
        }, 800);
      };
      retry();
    };
    window.addEventListener(ATTENTION_CHANGED_EVENT, changed);
    return () => { clearTimeout(timer); window.removeEventListener(ATTENTION_CHANGED_EVENT, changed); };
  }, [check]);

  if (!items?.length) return null;

  function record(item) {
    recording.current = true;
    setItems(null);
    // Let the dialog close before the panel opens over the page.
    setTimeout(() => openBookingPanel(item.id, item.booking), 0);
  }

  function notNow() {
    recording.current = false;
    try { localStorage.setItem(snoozeKey(userId), String(Date.now() + PROMPT_SNOOZE_MS)); } catch { /* private mode */ }
    setItems(null);
  }

  const n = items.length;
  return (
    <Dialog
      title={n === 1 ? 'A session to finish' : `${n} sessions to finish`}
      description={n === 1
        ? `${(items[0]?.name || 'This client').split(' ')[0]}’s session is over but hasn’t been finished. Payouts wait until it is.`
        : 'These sessions are over but haven’t been finished. Payouts wait until they are.'}
      onClose={notNow}
      dismissDisabled
      maxWidth={520}
      footer={<button type="button" className={st.notNow} onClick={notNow}>Not now</button>}
    >
      <ul className={st.list}>
        {items.slice(0, SHOWN).map(item => (
          <li key={item.id} className={st.row}>
            <div className={st.text}>
              <p className={st.name}>{item.name}{item.walkIn && <span className={st.tag}>Walk-in</span>}</p>
              <p className={st.meta}>{[item.artist, when(item.at)].filter(Boolean).join(' · ')}</p>
            </div>
            <button type="button" className="studio-button studio-button--sm" onClick={() => record(item)}>Finish session</button>
          </li>
        ))}
      </ul>
      {n > SHOWN && <p className={st.more}>And {n - SHOWN} more in Needs action, under Finish up.</p>}
    </Dialog>
  );
}

'use client';

import { useEffect, useRef } from 'react';

// Re-checks the server each minute while the page is showing, and when it's come back to,
// so what others do (an artist finishing a session, a walk-in arriving) appears by itself.
// run(isCurrent) fetches quietly and applies the result only while isCurrent(): key is what
// is on screen, so an answer for a day since left is dropped.
export function useLiveRefresh(run, key, enabled = true) {
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true, busy = false, last = Date.now();
    const isCurrent = () => live;
    async function check() {
      if (busy || document.hidden) return;
      busy = true; last = Date.now();
      try { await latest.current(isCurrent); } catch { /* keep what's showing; tried again next minute */ }
      busy = false;
    }
    const id = setInterval(check, 60000);
    const back = () => { if (!document.hidden && Date.now() - last > 5000) check(); };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    return () => { live = false; clearInterval(id); document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back); };
  }, [key, enabled]);
}

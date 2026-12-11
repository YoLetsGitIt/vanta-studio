'use client';

// A one-time tip (lib/firstTips.js), shown inline where the thing happens. "Got it" hides
// it for good on this account.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getStudioSession } from '@/lib/viewAs';
import { guideSeen, markGuideSeen } from '@/lib/guides';
import { FIRST_TIPS } from '@/lib/firstTips';
import st from './FirstTip.module.css';

export default function FirstTip({ id, style }) {
  const tip = FIRST_TIPS[id];
  const [user, setUser] = useState(null);
  const [show, setShow] = useState(false);

  useEffect(() => {
    let live = true;
    getStudioSession().then(({ data: { session } }) => {
      if (!live || !session?.user || session.viewAs) return;
      setUser(session.user);
      setShow(!guideSeen(session.user, `tip-${id}`));
    }).catch(() => {});
    return () => { live = false; };
  }, [id]);

  if (!tip || !show) return null;
  return (
    <aside className={st.tip} style={style} aria-label={tip.title}>
      <span className={st.icon} aria-hidden="true">i</span>
      <div className={st.copy}>
        <strong>{tip.title}</strong>
        <p>{tip.body}</p>
        <div className={st.actions}>
          <button type="button" className={st.ok} onClick={() => { markGuideSeen(user, `tip-${id}`); setShow(false); }}>Got it</button>
          {tip.link && <Link href={tip.link.href} className={st.link}>{tip.link.label}</Link>}
        </div>
      </div>
    </aside>
  );
}

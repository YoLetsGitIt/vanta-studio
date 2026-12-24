'use client';

// "Needs action" in the sidebar (and the phone "More" menu): one line with the count,
// opening the Needs action page (app/dashboard/needs-action). The list itself lives on
// that page and the strip on Schedule, so it isn't shown three times.
import Link from 'next/link';
import { useNeedsAction } from '@/lib/needsAction';
import styles from './SidebarNeedsAction.module.css';

export const NEEDS_ACTION_PATH = '/dashboard/needs-action';

// paymentRecording: the studio's payment_recording_requirement. Past sessions only need
// an outcome when the studio records payments.
export default function SidebarNeedsAction({ paymentRecording, onNavigate }) {
  const { ready, total, items } = useNeedsAction(paymentRecording);
  if (!ready) return null;
  const urgent = items.some(i => i.tone === 'danger');
  return (
    <nav className={styles.wrap} aria-label="Needs action" data-guide="needs-action">
      <Link href={NEEDS_ACTION_PATH} className={styles.row} onClick={onNavigate}>
        <span className={styles.label}>Needs action</span>
        {total > 0
          ? <span className={urgent ? styles.total : styles.totalCalm} aria-label={`${total} waiting`}>{total}</span>
          : <span className={styles.clear}>All caught up</span>}
      </Link>
    </nav>
  );
}

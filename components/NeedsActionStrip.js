'use client';

// A one-line strip at the top of Schedule when something is waiting on the studio:
// "Needs action · 2 to reply to · 15 to finish". Each part opens that section of the
// Needs action page. Hidden when there's nothing to do.
import Link from 'next/link';
import { useNeedsAction } from '@/lib/needsAction';
import { usePaymentRecording } from '@/lib/usePaymentRecording';
import styles from './NeedsActionStrip.module.css';

const PATH = '/dashboard/needs-action';

export default function NeedsActionStrip() {
  const paymentRecording = usePaymentRecording();
  const { ready, total, sections } = useNeedsAction(paymentRecording);
  if (!ready || total === 0) return null;
  const tone = sections.some(s => s.items.some(i => i.tone === 'danger')) ? 'danger' : 'warning';
  return (
    <nav className={`${styles.strip} ${styles[tone]}`} aria-label="Needs action">
      <span className={styles.dot} aria-hidden="true" />
      <Link href={PATH} className={styles.lead}>Needs action</Link>
      {sections.map(s => (
        <Link key={s.key} href={`${PATH}?show=${s.key}`} className={styles.part}>{s.summary(s.items.length)}</Link>
      ))}
      <Link href={PATH} className={styles.all}>See all</Link>
    </nav>
  );
}

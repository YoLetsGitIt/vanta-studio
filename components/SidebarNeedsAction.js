'use client';

// "Needs action" in the sidebar (and the phone "More" menu): the oldest few of each
// section, with how long each has waited. Bookings open in a panel over the current
// page; "See all" and the heading open the Needs action page (app/dashboard/needs-action).
import Link from 'next/link';
import { openBookingPanel } from '@/components/GlobalBookingPanel';
import { useNeedsAction } from '@/lib/needsAction';
import styles from './SidebarNeedsAction.module.css';

const SHOWN = 3;
export const NEEDS_ACTION_PATH = '/dashboard/needs-action';

// paymentRecording: the studio's payment_recording_requirement. Past sessions only need
// an outcome when the studio records payments.
export default function SidebarNeedsAction({ paymentRecording, onNavigate }) {
  const { ready, total, sections } = useNeedsAction(paymentRecording);
  if (!ready) return null;

  return (
    <section className={styles.wrap} aria-labelledby="needs-action-title" data-guide="needs-action">
      <h2 id="needs-action-title" className={styles.title}>
        <Link href={NEEDS_ACTION_PATH} className={styles.titleLink} onClick={onNavigate}>
          Needs action {total > 0 && <span className={styles.total}>{total}</span>}
        </Link>
      </h2>
      {total === 0 && <p className={styles.empty}>You’re all caught up.</p>}
      {sections.map(({ key, title, items }) => (
        <div key={key} className={styles.group} role="group" aria-labelledby={`needs-${key}`}>
          <h3 id={`needs-${key}`} className={styles.groupHead}>
            <span className={styles.groupTitle}>{title}</span>
            <span className={styles.count}>{items.length}</span>
          </h3>
          <ul className={styles.list}>
            {items.slice(0, SHOWN).map(item => (
              <li key={item.key}>
                {item.booking ? (
                  <button type="button" className={styles.item} data-booking-id={item.id} onClick={() => { onNavigate?.(); openBookingPanel(item.id, item.booking, { finish: item.action?.type === 'record' }); }}>
                    <ItemBody item={item} />
                  </button>
                ) : (
                  <Link href={item.href} className={styles.item} onClick={onNavigate}>
                    <ItemBody item={item} />
                  </Link>
                )}
              </li>
            ))}
          </ul>
          {items.length > SHOWN && (
            <Link href={`${NEEDS_ACTION_PATH}?show=${key}`} className={styles.more} onClick={onNavigate}>See all {items.length}</Link>
          )}
        </div>
      ))}
    </section>
  );
}

function ItemBody({ item }) {
  const waited = item.age ? `Waiting ${item.age}` : '';
  return (
    <>
      <span className={styles.itemTop}>
        <span className={styles.itemTitle}>{item.title}</span>
        {item.age && <span className={`${styles.age} ${styles[item.tone]}`} title={waited} aria-label={waited}>{item.age}</span>}
      </span>
      <span className={styles.itemSub}>{[item.kind, ...(item.also ?? []).map(a => a.kind)].join(' · ')}{item.detail ? ` · ${item.detail}` : ''}</span>
    </>
  );
}

'use client';

// The "What's new" dialog: the releases this account hasn't seen yet (lib/whatsNew.js).
import Dialog from '@/components/ui/Dialog';
import { formatReleaseDate } from '@/lib/whatsNew';
import st from './WhatsNew.module.css';

const TONES = ['info', 'success', 'warning', 'violet'];

// Each change is a small card with a coloured number, so a long note scans at a glance.
function Items({ items }) {
  return (
    <ol className={st.items}>
      {items.map((item, i) => (
        <li key={item.title} className={st.item} data-tone={TONES[i % TONES.length]}>
          <span className={st.num} aria-hidden="true">{i + 1}</span>
          <div className={st.itemText}>
            <p className={st.itemTitle}>{item.title}</p>
            <p className={st.itemBody}>{item.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

// "Version 1.1 · 10 December 2026" (older notes without a version show just the date).
function releaseMeta(release) {
  const date = <time dateTime={release.id.slice(0, 10)}>{formatReleaseDate(release.id)}</time>;
  return release.version ? <>Version {release.version} · {date}</> : date;
}

function ReleaseHead({ release, as: Heading = 'h3' }) {
  return (
    <header className={st.head}>
      {release.version && <span className={st.badge}>New in {release.version}</span>}
      <Heading className={st.title}>{release.title}</Heading>
      <p className={st.date}>{releaseMeta(release)}</p>
    </header>
  );
}

// `foldOlder`: the dialog shows the newest release in full and folds the older ones, so a
// studio that missed a few releases isn't handed a wall of text. The page shows everything.
export function ReleaseList({ releases, foldOlder = false }) {
  const [latest, ...older] = releases;
  if (!latest) return null;
  return (
    <div className={st.list}>
      {(foldOlder ? [latest] : releases).map(r => (
        <section key={r.id} className={st.release}>
          <ReleaseHead release={r} />
          <Items items={r.items} />
        </section>
      ))}
      {foldOlder && older.map(r => (
        <details key={r.id} className={st.older}>
          <summary className={st.olderSummary}>
            <span className={st.olderLabel}>Also new</span>
            <span className={st.olderTitle}>{r.title}</span>
            <span className={st.olderMeta}>{releaseMeta(r)} · {r.items.length} {r.items.length === 1 ? 'change' : 'changes'}</span>
          </summary>
          <Items items={r.items} />
        </details>
      ))}
    </div>
  );
}

export default function WhatsNew({ releases, onClose }) {
  if (!releases?.length) return null;
  return (
    <Dialog title="What’s new in Vanta Studio" onClose={onClose} maxWidth={640}
      footer={<button type="button" className="studio-button" onClick={onClose}>Got it</button>}>
      <ReleaseList releases={releases} foldOlder />
    </Dialog>
  );
}

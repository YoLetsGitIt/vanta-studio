'use client';

// The "What's new" dialog: the releases this account hasn't seen yet (lib/whatsNew.js).
import Dialog from '@/components/ui/Dialog';
import { formatReleaseDate } from '@/lib/whatsNew';
import st from './WhatsNew.module.css';

export function ReleaseList({ releases }) {
  return (
    <div className={st.list}>
      {releases.map(r => (
        <section key={r.id} className={st.release} aria-label={`${r.title}, ${formatReleaseDate(r.id)}`}>
          <p className={st.date}>{formatReleaseDate(r.id)}</p>
          <ul className={st.items}>
            {r.items.map(item => (
              <li key={item.title}>
                <strong>{item.title}</strong>
                <span>{item.body}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export default function WhatsNew({ releases, onClose }) {
  if (!releases?.length) return null;
  return (
    <Dialog title="What’s new in Vanta Studio" onClose={onClose} maxWidth={520}
      footer={<button type="button" className="studio-button" onClick={onClose}>Got it</button>}>
      <ReleaseList releases={releases} />
    </Dialog>
  );
}

'use client';

// One search box for clients and bookings, from anywhere in Studio: ⌘K (Ctrl+K), the
// Search button in the sidebar, or the magnifier on a phone. Type a name, email or phone;
// pick a client to open them, or a booking to open its panel.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getStudioClients, listStudioBookings } from '@/lib/api';
import { openBookingPanel } from '@/components/GlobalBookingPanel';
import { displayStatusOf, statusColors, statusLabel } from '@/lib/status';
import { formatPhone } from '@/lib/format';
import styles from './GlobalSearch.module.css';

export const OPEN_SEARCH_EVENT = 'vanta:open-search';
export const openSearch = () => window.dispatchEvent(new Event(OPEN_SEARCH_EVENT));

function when(b) {
  const at = b.chosen_time || b.proposed_time_primary;
  if (!at) return b.created_at ? `Requested ${new Date(b.created_at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}` : '';
  const d = new Date(at);
  return `${d.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) })}, ${d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }).toLowerCase()}`;
}

export default function GlobalSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [clients, setClients] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);
  const dialogRef = useRef(null);

  // ⌘K / Ctrl+K anywhere; the sidebar button and the phone magnifier send OPEN_SEARCH_EVENT.
  useEffect(() => {
    const onKey = e => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(v => !v); }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener(OPEN_SEARCH_EVENT, onOpen);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener(OPEN_SEARCH_EVENT, onOpen); };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) { dialog.showModal(); setTimeout(() => inputRef.current?.focus(), 0); }
    if (!open && dialog.open) dialog.close();
    if (!open) { setQuery(''); setClients([]); setBookings([]); setActive(0); }
  }, [open]);

  // Ask the server after a short pause in typing; only the latest answer counts.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) { setClients([]); setBookings([]); setLoading(false); return undefined; }
    let live = true;
    setLoading(true);
    const timer = setTimeout(() => {
      Promise.all([
        getStudioClients(q).then(d => d.clients ?? []).catch(() => []),
        listStudioBookings('', '', 'desc', '', true, q).then(d => d.bookings ?? []).catch(() => []),
      ]).then(([c, b]) => {
        if (!live) return;
        setClients(c.slice(0, 5));
        setBookings(b.slice(0, 6));
        setActive(0);
        setLoading(false);
      });
    }, 220);
    return () => { live = false; clearTimeout(timer); };
  }, [query]);

  const results = useMemo(() => [
    ...clients.map(c => ({ kind: 'client', key: `c-${c.id}`, item: c })),
    ...bookings.map(b => ({ kind: 'booking', key: `b-${b.id}`, item: b })),
  ], [clients, bookings]);

  function choose(result) {
    if (!result) return;
    setOpen(false);
    if (result.kind === 'client') router.push(`/dashboard/clients?client=${encodeURIComponent(result.item.id)}`);
    else openBookingPanel(result.item.id, result.item);
  }

  function onKeyDown(e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(i => Math.min(results.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(i => Math.max(0, i - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(results[active]); }
  }

  const q = query.trim();
  const optionId = i => `global-search-option-${i}`;
  let index = -1;
  return (
    <dialog ref={dialogRef} className={styles.dialog} aria-label="Search clients and bookings" onClose={() => setOpen(false)}
      onClick={e => { if (e.target === dialogRef.current) setOpen(false); }}>
      <div className={styles.box}>
        <div className={styles.field}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input ref={inputRef} type="search" value={query} onChange={e => setQuery(e.target.value)} onKeyDown={onKeyDown}
            placeholder="Search clients and bookings" aria-label="Search clients and bookings" autoComplete="off" spellCheck={false}
            role="combobox" aria-expanded={results.length > 0} aria-controls="global-search-results" aria-activedescendant={results.length ? optionId(active) : undefined} enterKeyHint="search" />
          <button type="button" className={styles.close} onClick={() => setOpen(false)}>Close</button>
        </div>
        <div id="global-search-results" role="listbox" aria-label="Results" className={styles.results}>
          {q.length < 2 && <p className={styles.hint}>Type a name, email or phone number.</p>}
          {q.length >= 2 && loading && results.length === 0 && <p className={styles.hint} role="status">Searching…</p>}
          {q.length >= 2 && !loading && results.length === 0 && <p className={styles.hint} role="status">No clients or bookings match “{q}”.</p>}
          {clients.length > 0 && <p className={styles.group}>Clients</p>}
          {clients.map(c => {
            index += 1;
            const i = index;
            return (
              <div key={`c-${c.id}`} id={optionId(i)} role="option" aria-selected={active === i} className={styles.option}
                onMouseEnter={() => setActive(i)} onClick={() => choose({ kind: 'client', item: c })}>
                <span className={styles.name}>{c.name || 'Client'}</span>
                <span className={styles.meta}>{[c.email, formatPhone(c.phone)].filter(Boolean).join(' · ')}</span>
              </div>
            );
          })}
          {bookings.length > 0 && <p className={styles.group}>Bookings</p>}
          {bookings.map(b => {
            index += 1;
            const i = index;
            const status = displayStatusOf(b);
            const sc = statusColors(status);
            return (
              <div key={`b-${b.id}`} id={optionId(i)} role="option" aria-selected={active === i} className={styles.option}
                onMouseEnter={() => setActive(i)} onClick={() => choose({ kind: 'booking', item: b })}>
                <span className={styles.name}>{b.requester_name || 'Client'}</span>
                <span className={styles.meta}>{[when(b), b.artist_name].filter(Boolean).join(' · ')}</span>
                <span className={styles.status} style={{ color: sc.text, background: sc.bg }}>{statusLabel(status)}</span>
              </div>
            );
          })}
        </div>
        <p className={styles.keys} aria-hidden="true">↑ ↓ to move · Enter to open · Esc to close</p>
      </div>
    </dialog>
  );
}

/** The sidebar's Search button (⌘K on a Mac, Ctrl K elsewhere). */
export function SearchTrigger() {
  const [mac, setMac] = useState(true);
  useEffect(() => { setMac(/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '')); }, []);
  return (
    <button type="button" className={styles.trigger} onClick={openSearch} aria-keyshortcuts={mac ? 'Meta+K' : 'Control+K'}>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      <span>Search</span>
      <kbd aria-hidden="true">{mac ? '⌘K' : 'Ctrl K'}</kbd>
    </button>
  );
}

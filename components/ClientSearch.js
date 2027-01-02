'use client';

// One box to find a client: type a name, email or phone, pick a match, or add what was typed
// as a new client. New booking and Walk-in now both use it. The query is the parent's
// (so it can clear it); matches come from the studio's client list.
import { useId, useMemo, useState } from 'react';
import { formatPhone, ageFromDob } from '@/lib/format';

export function matchClients(clients, query, limit = 6) {
  const q = String(query ?? '').trim().toLowerCase();
  if (!q) return [];
  const digits = q.replace(/\D/g, '');
  return clients.filter(c =>
    (c.name || '').toLowerCase().includes(q) ||
    (c.email || '').toLowerCase().includes(q) ||
    (c.phone || '').includes(q) ||
    (digits.length >= 3 && (c.phone || '').replace(/\D/g, '').includes(digits.replace(/^0/, ''))),
  ).slice(0, limit);
}

export default function ClientSearch({ clients = [], query, onQueryChange, onPick, onAddNew, placeholder, label = 'Search existing clients', inputStyle, inputClassName, autoFocus = false, id, 'aria-describedby': describedBy }) {
  const [open, setOpen] = useState(false);
  const listId = `${useId()}-results`;
  const matches = useMemo(() => matchClients(clients, query), [clients, query]);
  const typed = String(query ?? '').trim();
  const showList = open && (matches.length > 0 || Boolean(typed));
  return (
    <div style={{ position: 'relative' }} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <input
        id={id}
        style={inputStyle}
        className={inputClassName}
        type="search"
        aria-label={label}
        aria-expanded={showList}
        aria-controls={listId}
        aria-describedby={describedBy}
        placeholder={placeholder}
        value={query}
        onChange={e => { onQueryChange(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        autoComplete="off"
        autoFocus={autoFocus}
      />
      {showList && (
        <div id={listId} role="group" aria-label="Matching clients" style={styles.dropdown}>
          {matches.map((c, i) => (
            <button key={c.id ?? c.email ?? `${c.name}-${i}`} type="button" style={styles.item} onClick={() => { setOpen(false); onPick(c); }}>
              <span style={styles.name}>{c.name}</span>
              <span style={styles.sub}>{[c.email, formatPhone(c.phone), ageOf(c.dob)].filter(Boolean).join(' · ')}</span>
            </button>
          ))}
          {typed && onAddNew && (
            <button type="button" style={{ ...styles.item, fontWeight: 600 }} onClick={() => { setOpen(false); onAddNew(typed); }}>
              <span style={styles.name}>+ Add “{typed}” as a new client</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function ageOf(dob) {
  const age = ageFromDob(dob);
  return age == null ? null : `${age} yrs`;
}

const styles = {
  dropdown: {
    position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 50,
    background: 'var(--bg-modal)', border: '1px solid var(--border)',
    borderRadius: 8, overflow: 'hidden', marginTop: 4,
    boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
  },
  item: {
    display: 'flex', flexDirection: 'column', gap: 2,
    width: '100%', textAlign: 'left', background: 'none', border: 'none',
    padding: '0.65rem 0.85rem', cursor: 'pointer',
    borderBottom: '1px solid var(--border-faint)',
  },
  name: { fontSize: '0.875rem', color: 'var(--text)', fontWeight: 500 },
  sub: { fontSize: '0.75rem', color: 'var(--text-faint)' },
};

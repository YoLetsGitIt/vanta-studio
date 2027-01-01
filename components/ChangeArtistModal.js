'use client';

// A finished session recorded against the wrong artist: pick who really did it. Their
// earnings, what the studio owes them and sales by artist move with the session.
// Artists who've since left the studio can be picked too.
import { useEffect, useState } from 'react';
import Dialog from '@/components/ui/Dialog';
import Button from '@/components/ui/Button';
import { changeFinishedArtist, getStudioArtists } from '@/lib/api';

const keyOf = a => String(a.artistId ?? a.artist_id ?? a.id);

export default function ChangeArtistModal({ booking, onClose, onChanged }) {
  const [artists, setArtists] = useState(null);
  const [artistId, setArtistId] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const current = String(booking?.artist_id ?? '');

  useEffect(() => {
    Promise.all([
      getStudioArtists('approved').then(d => d.artists ?? []).catch(() => []),
      getStudioArtists('removed').then(d => (d.artists ?? []).map(a => ({ ...a, left: true }))).catch(() => []),
    ]).then(([approved, removed]) => setArtists([...approved, ...removed]));
  }, []);

  const first = booking?.requester_name?.split(' ')[0] || 'the client';
  const chosen = (artists ?? []).find(a => keyOf(a) === artistId);

  async function save() {
    if (!artistId) { setError('Choose who did it.'); return; }
    setSaving(true); setError('');
    try {
      await changeFinishedArtist(booking.id, artistId, reason.trim());
      await onChanged?.(chosen?.name ?? 'the new artist');
      onClose();
    } catch (e) { setError(e.message); setSaving(false); }
  }

  return (
    <Dialog title="Change who did it" maxWidth={460} onClose={onClose}
      description={`Who actually did ${first}’s session? Their earnings, what you owe them and your sales by artist move to the person you pick. Both artists are told.`}
      footer={<>
        <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
        <Button onClick={save} loading={saving} loadingLabel="Saving…" disabled={!artistId}>Change artist</Button>
      </>}>
      <div role="radiogroup" aria-label="Artist" style={s.list}>
        {artists === null && <p style={s.empty}>Loading artists…</p>}
        {artists?.length === 0 && <p style={s.empty}>No other artists at your studio.</p>}
        {(artists ?? []).map(a => {
          const key = keyOf(a);
          const isCurrent = key === current;
          const on = artistId === key;
          return (
            <button key={key} type="button" role="radio" aria-checked={on} disabled={isCurrent || saving}
              onClick={() => setArtistId(key)} style={{ ...s.row, ...(on ? s.rowOn : {}), ...(isCurrent ? s.rowOff : {}) }}>
              {a.profileImage
                ? <img src={a.profileImage} alt="" style={s.avatar} />
                : <span aria-hidden="true" style={s.avatar}>{(a.name || '?').trim().charAt(0).toUpperCase()}</span>}
              <span style={s.name}>{a.name}</span>
              {isCurrent && <span style={s.note}>Recorded now</span>}
              {!isCurrent && a.left && <span style={s.note}>Left the studio</span>}
              <span aria-hidden="true" style={{ ...s.radio, ...(on ? s.radioOn : {}) }} />
            </button>
          );
        })}
      </div>
      <label style={s.label} htmlFor="change-artist-reason">Note <span style={s.optional}>(optional)</span></label>
      <input id="change-artist-reason" value={reason} onChange={e => setReason(e.target.value)} maxLength={300}
        placeholder="For example, Sam covered for Jo" style={s.input} disabled={saving} />
      {error && <p role="alert" style={s.error}>{error}</p>}
    </Dialog>
  );
}

const s = {
  list: { display: 'flex', flexDirection: 'column', gap: '0.4rem' },
  row: { display: 'flex', alignItems: 'center', gap: '0.7rem', width: '100%', minHeight: 48, padding: '0.5rem 0.75rem', borderRadius: 10, borderWidth: '1px', borderStyle: 'solid', borderColor: 'var(--border)', background: 'var(--bg-base)', color: 'var(--text)', font: 'inherit', textAlign: 'left', cursor: 'pointer' },
  rowOn: { borderColor: 'var(--accent)', background: 'var(--accent-tint)' },
  rowOff: { opacity: 0.55, cursor: 'not-allowed' },
  avatar: { width: 30, height: 30, borderRadius: '50%', flexShrink: 0, objectFit: 'cover', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-chip)', fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-dim)' },
  name: { flex: 1, minWidth: 0, fontSize: '0.95rem', fontWeight: 600 },
  note: { fontSize: '0.8rem', color: 'var(--text-muted)' },
  radio: { width: 16, height: 16, borderRadius: '50%', borderWidth: '2px', borderStyle: 'solid', borderColor: 'var(--text-ghost)', flexShrink: 0 },
  radioOn: { borderColor: 'var(--accent)', background: 'var(--accent)', boxShadow: 'inset 0 0 0 3px var(--bg-card)' },
  empty: { margin: 0, fontSize: '0.9rem', color: 'var(--text-muted)' },
  label: { display: 'block', margin: '1rem 0 0.35rem', fontSize: '0.85rem', fontWeight: 600, color: 'var(--text)' },
  optional: { fontWeight: 400, color: 'var(--text-muted)' },
  input: { width: '100%', boxSizing: 'border-box', minHeight: 44, padding: '0 0.75rem', borderRadius: 10, border: '1px solid var(--border-strong)', background: 'var(--bg-input)', color: 'var(--text)', font: 'inherit', fontSize: '16px' },
  error: { margin: '0.75rem 0 0', fontSize: '0.85rem', color: 'var(--color-danger)' },
};

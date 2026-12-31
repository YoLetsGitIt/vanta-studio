'use client';

import { useState } from 'react';
import { getClientSupabase } from '@/lib/supabase';
import Button from '@/components/ui/Button';
import { tr } from '@/lib/form-i18n.mjs';

export default function ClientAccountActions({ email }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Apple "Hide My Email" gives a random relay address; show it as Apple sign-in instead.
  const appleRelay = /@privaterelay\.appleid\.com$/i.test(email || '');

  async function logOut() {
    setBusy(true);
    setError('');
    try {
      const { error } = await getClientSupabase().auth.signOut({ scope: 'local' });
      if (error) throw error;
      // Clear the previous client's form while retaining this studio's QR URL.
      window.location.reload();
    } catch {
      setError('Could not log out. Please try again.');
      setBusy(false);
    }
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <p style={{ margin: 0, minWidth: 0, overflowWrap: 'anywhere', color: 'var(--text-muted)', fontSize: '0.78rem', lineHeight: 1.5 }}>
          {appleRelay ? tr('Signed in with Apple · private email') : tr('Signed in as {email}', { email })}
        </p>
        <Button variant="ghost" size="sm" loading={busy} loadingLabel="Logging out…" onClick={logOut} style={{ flexShrink: 0 }}>{tr('Log out')}</Button>
      </div>
      {error && <p role="alert" style={{ color: 'var(--color-danger)', fontSize: '0.8rem', marginTop: 8 }}>{tr(error)}</p>}
    </div>
  );
}

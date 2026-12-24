'use client';

// How this studio's consent form reaches clients: 'auto' (emailed once a booking is
// confirmed, the default), 'manual' (the studio sends it) or 'in_studio' (signed on a
// studio device). Fetched once per page load and shared; saving in Settings updates
// every listener.
import { useEffect, useState } from 'react';
import { authHeaders } from '@/lib/api';

const EVENT = 'vanta:consent-delivery';
const MODES = ['auto', 'manual', 'in_studio'];
let cached = null;

export function loadConsentDelivery() {
  if (!cached) {
    cached = authHeaders()
      .then(headers => fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL}/studio/me/consent-delivery`, { headers }))
      .then(r => (r.ok ? r.json() : { mode: 'auto' }))
      .then(d => (MODES.includes(d.mode) ? d.mode : 'auto'))
      .catch(() => { cached = null; return 'auto'; });
  }
  return cached;
}

export async function saveConsentDelivery(mode) {
  const res = await fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL}/studio/me/consent-delivery`, {
    method: 'PUT', headers: { ...(await authHeaders()), 'Content-Type': 'application/json' }, body: JSON.stringify({ mode }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? 'Could not save this setting');
  cached = Promise.resolve(data.mode);
  window.dispatchEvent(new CustomEvent(EVENT, { detail: data.mode }));
  return data.mode;
}

export function useConsentDelivery() {
  const [mode, setMode] = useState(null);
  useEffect(() => {
    let live = true;
    loadConsentDelivery().then(m => { if (live) setMode(m); });
    const onChange = e => setMode(e.detail);
    window.addEventListener(EVENT, onChange);
    return () => { live = false; window.removeEventListener(EVENT, onChange); };
  }, []);
  return mode;
}

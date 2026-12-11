'use client';

import { useEffect } from 'react';

// The dashboard page is retired: Schedule is the start page, and setup has its own page
// (/dashboard/setup). Old ?setup=1 shortcuts land there.
export default function HomePage() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('setup') === '1') { window.location.replace('/dashboard/setup'); return; }
    window.location.replace(params.get('tour') === '1' ? '/dashboard/schedule?tour=1' : '/dashboard/schedule');
  }, []);
  return null;
}

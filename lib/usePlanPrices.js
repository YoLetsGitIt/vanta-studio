'use client';

import { useEffect, useState } from 'react';
import { AUSTRALIA, browserTimeZone, plansFrom } from './planPrices.mjs';

// Vanta Studio's price where the visitor is (from their browser's time zone), for pages
// shown before there's a studio account. Australian until the server answers; Australian
// visitors never wait for it.
export function usePlans() {
  const [plans, setPlans] = useState(AUSTRALIA);
  useEffect(() => {
    const zone = browserTimeZone();
    if (!zone || zone.startsWith('Australia/')) return undefined;
    let live = true;
    fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL}/public/plans?timezone=${encodeURIComponent(zone)}`)
      .then(res => (res.ok ? res.json() : null))
      .then(data => { if (live && data) setPlans(plansFrom(data)); })
      .catch(() => {});
    return () => { live = false; };
  }, []);
  return plans;
}

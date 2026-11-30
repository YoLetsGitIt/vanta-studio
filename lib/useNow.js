'use client';

import { useEffect, useState } from 'react';

// The time now, moving on each minute.
export function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(id); }, []);
  return now;
}

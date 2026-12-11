'use client';

// Whether this studio records payments itself (Settings → Payments), for marking past sessions
// "Payment not recorded". The dashboard layout shares the setting once it loads.
import { useEffect, useState } from 'react';
import { getPaymentRecording, onPaymentRecording, studioRecordsPayments } from './paymentsToRecord.mjs';

export function useStudioRecordsPayments() {
  const [requirement, setRequirement] = useState(() => getPaymentRecording());
  useEffect(() => {
    setRequirement(getPaymentRecording());
    const off = onPaymentRecording(setRequirement);
    return () => { off(); };
  }, []);
  return studioRecordsPayments(requirement);
}

// The setting itself (studio_only, artist_only, either…), or null until it loads.
export function usePaymentRecording() {
  const [requirement, setRequirement] = useState(() => getPaymentRecording());
  useEffect(() => {
    setRequirement(getPaymentRecording());
    const off = onPaymentRecording(setRequirement);
    return () => { off(); };
  }, []);
  return requirement;
}

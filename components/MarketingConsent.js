'use client';

import { useEffect, useState } from 'react';
import { setClientMarketingChannels } from '@/lib/api';
import { showError } from '@/lib/feedback';
import { Fact, Pill, Switch } from '@/components/ui/DetailParts';

/**
 * Email marketing switch, used by the client and booking panels. `clientKey` is the
 * directory client id; `marketing` is { optIn, smsOptIn, unsubscribed } or null when
 * unknown. `onChange` gets { optIn, smsOptIn }.
 * SMS marketing isn't offered yet, so there's no switch for it; its saved value is
 * passed through unchanged.
 * Once a client has unsubscribed themselves, the studio can't turn email back on: only
 * the client can.
 * readOnly (booking details): the client's choice in words, no switch.
 */
export default function MarketingConsent({ email, clientKey, marketing, onChange, readOnly = false }) {
  const [saving, setSaving] = useState(false);
  const [state, setState] = useState({ optIn: !!marketing?.optIn, smsOptIn: !!marketing?.smsOptIn });
  useEffect(() => { setState({ optIn: !!marketing?.optIn, smsOptIn: !!marketing?.smsOptIn }); }, [marketing?.optIn, marketing?.smsOptIn, clientKey]);
  if (!marketing || !email || !clientKey) return null;

  async function set(change) {
    const previous = state;
    const next = { ...state, ...change };
    setState(next);
    setSaving(true);
    try {
      await setClientMarketingChannels(clientKey, next);
      onChange?.(next);
    } catch (err) {
      setState(previous);
      showError(err);
    } finally { setSaving(false); }
  }

  const optedOut = <span title="The client opted out. Only they can opt back in."><Pill>Opted out</Pill></span>;
  if (readOnly) return (
    <Fact label="Email marketing">
      {marketing.unsubscribed ? optedOut : state.optIn ? 'Subscribed' : 'Not subscribed'}
    </Fact>
  );
  return (
    <Fact label="Email marketing" control>
      {marketing.unsubscribed ? optedOut : (
        <Switch aria-label="Client has agreed to marketing emails" checked={state.optIn} disabled={saving} onChange={value => set({ optIn: value })} />
      )}
    </Fact>
  );
}

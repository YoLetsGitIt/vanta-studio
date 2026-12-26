'use client';

// What an empty Bookings tab says, and what to do next. Requests: share the booking link or
// add a booking yourself; Upcoming: add a booking; the others say plainly that there's
// nothing waiting. Searching: no matches.
import { useState } from 'react';
import { getBookingLink } from '@/lib/api';

const TEXT = {
  pending: { title: 'appt_empty_requests', body: 'appt_empty_requests_body', link: true, add: true },
  requires_confirmation: { title: 'appt_empty_confirm' },
  awaiting_payment: { title: 'appt_empty_waiting' },
  confirmed: { title: 'appt_empty_upcoming', add: true },
  to_finish: { title: 'appt_empty_to_finish' },
};

export default function BookingsEmpty({ tab, search, t }) {
  const [copied, setCopied] = useState('');
  if (search) return <p className="studio-empty-line" role="status">{t('appt_no_results')}</p>;
  const text = TEXT[tab] ?? { title: 'appt_empty_past' };

  async function copyLink() {
    try {
      const data = await getBookingLink();
      const url = data?.url || '';
      if (!url) throw new Error('no link');
      await navigator.clipboard.writeText(url);
      setCopied('done');
    } catch {
      setCopied('failed');
    }
    setTimeout(() => setCopied(''), 2200);
  }

  if (!text.link && !text.add) return <p className="studio-empty-line" role="status">{t(text.title)}</p>;
  return (
    <section className="studio-empty-next" aria-labelledby="bookings-empty-title">
      <h2 id="bookings-empty-title">{t(text.title)}</h2>
      {text.body && <p>{t(text.body)}</p>}
      <div className="studio-empty-next-actions">
        {text.link && (
          <button type="button" className="studio-button" onClick={copyLink}>
            {copied === 'done' ? t('appt_link_copied') : copied === 'failed' ? t('appt_link_copy_failed') : t('appt_copy_booking_link')}
          </button>
        )}
        {text.add && (
          <button type="button" className={`studio-button${text.link ? ' studio-button--secondary' : ''}`}
            onClick={() => window.dispatchEvent(new CustomEvent('vanta:open-new-appointment', { detail: {} }))}>
            {t('sched_new_booking')}
          </button>
        )}
      </div>
    </section>
  );
}

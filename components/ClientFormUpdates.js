'use client';

import { useState } from 'react';
import { useLanguage } from '@/lib/i18n';
import { resolveClientFormUpdate } from '@/lib/api';
import { Section, detailStyles as d } from '@/components/ui/DetailParts';

// Details a form gave (the walk-in form, the booking form or page, a consent form) that
// differ from what the client record has. Anyone with a form's link can type any email,
// so the record only changes when the studio applies it.
const SOURCE_KEYS = {
  walk_in: 'clients_form_src_walk_in',
  booking_form: 'clients_form_src_booking_form',
  booking_page: 'clients_form_src_booking_page',
  consent_form: 'clients_form_src_consent_form',
};

function shortDay(iso) {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return '';
  const thisYear = when.getFullYear() === new Date().getFullYear();
  return when.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: thisYear ? undefined : 'numeric' });
}

export default function ClientFormUpdates({ updates, onResolved }) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  if (!updates?.length) return null;

  async function resolve(update, action) {
    setBusy(update.id);
    setError('');
    try {
      await resolveClientFormUpdate(update.id, action);
      onResolved?.(update, action);
    } catch (e) {
      // Someone else at the studio already applied or ignored it.
      if (e.status === 404) onResolved?.(update, null);
      else setError(t('clients_form_update_failed'));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Section title={t('clients_form_updates_title')}>
      <p style={{ ...d.hint, margin: 0, fontSize: '0.85rem', lineHeight: 1.45 }}>{t('clients_form_updates_hint')}</p>
      <ul style={st.list}>
        {updates.map(u => (
          <li key={u.id} style={st.item}>
            <div style={st.head}>
              <span style={d.itemTitle}>{u.field === 'address' ? t('clients_form_field_address') : t('clients_allergies')}</span>
              <span style={d.hint}>{[t(SOURCE_KEYS[u.source] ?? 'clients_form_src_consent_form'), shortDay(u.created_at)].filter(Boolean).join(' · ')}</span>
            </div>
            <dl style={st.values}>
              <div style={st.row}>
                <dt style={d.factLabel}>{t('clients_form_new')}</dt>
                <dd style={{ ...st.value, fontWeight: 600 }}>{u.value || '—'}</dd>
              </div>
              <div style={st.row}>
                <dt style={d.factLabel}>{t('clients_form_now')}</dt>
                <dd style={{ ...st.value, color: 'var(--text-dim)' }}>{u.current || '—'}</dd>
              </div>
            </dl>
            <div style={st.actions}>
              <button type="button" className="studio-button studio-button--sm" disabled={busy === u.id} onClick={() => resolve(u, 'apply')}>
                {t('clients_form_apply')}
              </button>
              <button type="button" className="studio-button studio-button--secondary studio-button--sm" disabled={busy === u.id} onClick={() => resolve(u, 'ignore')}>
                {t('clients_form_ignore')}
              </button>
            </div>
          </li>
        ))}
      </ul>
      {error && <p role="alert" style={{ margin: 0, fontSize: '0.85rem', color: 'var(--color-danger)' }}>{error}</p>}
    </Section>
  );
}

const st = {
  list: { listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '0.75rem' },
  item: { display: 'flex', flexDirection: 'column', gap: '0.55rem', padding: '0.8rem 0.9rem', borderRadius: 10, background: 'var(--bg-chip)' },
  head: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' },
  values: { margin: 0, display: 'grid', gridTemplateColumns: 'max-content minmax(0, 1fr)', columnGap: '0.75rem', rowGap: '0.3rem', alignItems: 'baseline' },
  row: { display: 'contents' },
  value: { margin: 0, fontSize: '0.9rem', color: 'var(--text)', lineHeight: 1.45, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
  actions: { display: 'flex', gap: '0.5rem', flexWrap: 'wrap' },
};

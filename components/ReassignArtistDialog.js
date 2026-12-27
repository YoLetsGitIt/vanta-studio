'use client';

// Reassign a request to another artist, in the studio's dialog style (Bookings and
// Schedule). The page keeps the choice and does the saving.
import Dialog from '@/components/ui/Dialog';
import Button from '@/components/ui/Button';
import Field, { Select } from '@/components/ui/Field';
import { useLanguage } from '@/lib/i18n';

export default function ReassignArtistDialog({ booking, artists, artistId, onArtist, resend, onResend, saving, onConfirm, onClose }) {
  const { t } = useLanguage();
  const name = booking?.requester_name ?? booking?.clientName ?? '';
  const first = name ? name.split(' ')[0] : '';
  const current = String(booking?.artist_id ?? booking?.artistId ?? '');
  // The artist it's with now isn't a choice.
  const choices = (artists ?? []).filter(a => String(a.artistId ?? a.id) !== current);
  return (
    <Dialog
      title={t('appt_reassign')}
      description={first ? `Give ${first}’s request to another artist.` : 'Give this request to another artist.'}
      onClose={onClose}
      dismissDisabled={saving}
      maxWidth={440}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>{t('cancel')}</Button>
          <Button onClick={onConfirm} disabled={!artistId} loading={saving} loadingLabel={t('saving')}>{t('appt_reassign_btn')}</Button>
        </>
      )}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
        <Field label={t('appt_new_artist')}>
          <Select value={artistId} onChange={e => onArtist(e.target.value)} disabled={saving}>
            <option value="">{t('appt_select_artist')}</option>
            {choices.map(a => <option key={a.artistId ?? a.id} value={a.artistId ?? a.id}>{a.name}</option>)}
          </Select>
        </Field>
        <label style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', minHeight: 44, cursor: 'pointer', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
          <input type="checkbox" checked={resend} onChange={e => onResend(e.target.checked)} disabled={saving}
            style={{ accentColor: 'var(--accent)', width: 18, height: 18, flexShrink: 0 }} />
          <span>{t('appt_resend_link')}</span>
        </label>
      </div>
    </Dialog>
  );
}

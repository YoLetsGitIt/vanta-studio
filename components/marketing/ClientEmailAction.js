'use client';

// A small "Email" button beside the client's address. The campaign picker, preview and
// send open in a dialog, so the panel keeps its room for the client.
import { useState } from 'react';
import { useLanguage } from '@/lib/i18n';
import Button from '@/components/ui/Button';
import Dialog from '@/components/ui/Dialog';
import ClientTemplateSend from './ClientTemplateSend';

export default function ClientEmailAction({ clientKey, name, email, marketing }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const first = String(name ?? '').trim().split(/\s+/)[0] || t('this client');
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)} aria-haspopup="dialog">{t('Email')}</Button>
      {open && (
        <Dialog title={`${t('Email')} ${first}`} description={t('Send one of your email campaigns to this client.')} onClose={() => setOpen(false)} maxWidth={440}>
          <ClientTemplateSend clientKey={clientKey} name={first} email={email} marketing={marketing} />
        </Dialog>
      )}
    </>
  );
}

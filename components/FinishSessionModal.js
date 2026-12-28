'use client';

// Finish session, step for step as the artist does it in the app (CompleteBookingSheet):
// what it was (the artist's booking types there, or Custom), how long it took, the final
// price, what the deposit did and what's left, how it was paid (split across methods if
// need be; PaymentStep, shared with Record payment), and a photo of the finished work. Confirm stays off until it's ready, with the
// reason shown above it. Then "Sold aftercare?" (no unless they say so) and how much.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Dialog from '@/components/ui/Dialog';
import Button from '@/components/ui/Button';
import { prepareWorkPhoto, uploadStudioWorkPhoto } from '@/lib/api';
import { fetchBooking, fetchFinishTypes, peekBooking, peekFinishTypes } from '@/lib/bookingCache';
import { formatMoney, priceFor } from '@/lib/appointmentTypes';
import { paymentRow } from '@/components/PaymentMethodPicker';
import PaymentStep, { depositOf } from '@/components/PaymentStep';
import styles from './FinishSessionModal.module.css';

const STEP = 15;
const MAX_AFTERCARE = 10000; // as the backend: catches a typo
const AFTERCARE_ANSWERS = [['sold', 'Sold'], ['not_sold', 'Not sold'], ['not_recorded', 'Not recorded']];
const MIN_LENGTH = 15;
const MAX_LENGTH = 720;
const clampLength = m => Math.min(MAX_LENGTH, Math.max(MIN_LENGTH, m));

// "90" → "1 h 30 min", the way Studio writes every duration.
export function formatMinutes(minutes) {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}
// "150" or "150.50" for the price field ("0" when it's free); '' when there's none.
const priceText = p => (p == null || !(p >= 0) ? '' : Number.isInteger(p) ? String(p) : p.toFixed(2));
// The time since the session began, to the nearest 15 minutes.
function initialLength(start, now) {
  if (!start || !(now > start)) return 60;
  return clampLength(Math.round((now - start) / 60000 / STEP) * STEP);
}
const timeOf = d => d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' });

// A booking copy this recent (the one the booking panel has just loaded) is used as it is.
const FRESH_BOOKING_MS = 60_000;

// One dialog from the tap to the form. A studio saw two windows open and vanish before the
// form came up: an empty one while the booking loaded again, then a second one waiting on
// the booking types. Now the form opens on the copy the booking panel has just loaded, and
// on the types fetched as the panel opened; anything still to come loads inside this same
// dialog, with the same buttons, so nothing closes and opens again. Lists only have a
// summary: without a recent copy the whole booking is loaded, falling back to what was given.
export default function FinishSessionModal({ bookingId, booking: given = null, saving = false, onConfirm, onCancel }) {
  const id = bookingId ?? given?.id;
  const [booking, setBooking] = useState(() => peekBooking(id, FRESH_BOOKING_MS));
  const [uploading, setUploading] = useState(false);
  const [footer, setFooter] = useState(null); // where the form puts its buttons
  useEffect(() => {
    if (booking) return undefined;
    let live = true;
    fetchBooking(id).then(b => { if (live) setBooking(b?.id ? b : { ...given, id }); })
      .catch(() => { if (live) setBooking({ ...given, id }); });
    return () => { live = false; };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const busy = saving || uploading;
  return (
    <Dialog title="Finish session" description="Record how long it took and how it was paid." onClose={onCancel} dismissDisabled={busy} maxWidth={480}
      footer={(<>
        {!booking && <Buttons status="Loading the booking…" onCancel={onCancel} />}
        <div ref={setFooter} className={styles.footerSlot} />
      </>)}>
      {booking
        ? <FinishForm booking={booking} saving={saving} uploading={uploading} setUploading={setUploading} onConfirm={onConfirm} onCancel={onCancel} footer={footer} />
        : <FormPlaceholder label="Loading the booking" />}
    </Dialog>
  );
}

// The dialog's buttons; Finish session stays off, with the reason above it, until it's ready.
function Buttons({ status, onCancel, onConfirm, busy = false, ready = false, uploading = false }) {
  return (
    <div className={styles.footer}>
      {status && <p className={styles.status} role="status">{status}</p>}
      <div className={styles.buttons}>
        <Button variant="secondary" onClick={onCancel} disabled={busy}>Cancel</Button>
        <Button onClick={onConfirm} disabled={!ready || busy} loading={busy} loadingLabel={uploading ? 'Uploading…' : 'Saving…'} className={styles.confirm}>Finish session</Button>
      </div>
    </div>
  );
}

// Roughly the form's shape while it loads, so the dialog keeps its size when the form arrives.
function FormPlaceholder({ label }) {
  return (
    <div className={styles.placeholder} role="status" aria-label={label}>
      <div className={styles.loadingShort} />
      <div className={styles.loadingShort} />
      <div className={styles.loading} />
      <div className={styles.loadingShort} />
    </div>
  );
}

// What the form starts on once the booking types are known: the booked type chosen, with its
// price filled in when the booking had none.
function startFromTypes(d, { walkIn, price, minutes }) {
  const types = d?.types ?? [];
  const rates = d?.rates ?? null;
  const booked = walkIn ? null : types.find(t => t.id === d?.selected_id) ?? null;
  const filled = booked && !price ? priceText(booked.price_basis ? priceFor(booked, rates, minutes) : booked.price) : null;
  return { types, rates, booked, filled };
}

function FinishForm({ booking, saving = false, uploading = false, setUploading, onConfirm, onCancel, footer }) {
  const bookingId = booking?.id;
  const walkIn = String(booking?.source ?? '').toLowerCase() === 'walkin';
  const scheduledMinutes = walkIn ? null : clampLength(Number(booking?.proposed_duration_minutes) || 60);
  const sessionStart = booking?.chosen_time ? new Date(booking.chosen_time) : null;
  const sessionUntil = booking?.open_until ? new Date(booking.open_until) : null;
  const startPrice = booking?.final_price ?? booking?.estimated_quote;

  const firstLength = useMemo(() => scheduledMinutes
    ?? initialLength(sessionStart, Math.min(Date.now(), sessionUntil?.getTime() ?? Infinity)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const bookedPrice = startPrice > 0 ? priceText(Number(startPrice)) : '';
  // The booking types, when they were fetched as the booking was opened: the form opens whole.
  const [early] = useState(() => {
    const d = bookingId ? peekFinishTypes(bookingId) : null;
    return d ? startFromTypes(d, { walkIn, price: bookedPrice, minutes: firstLength }) : null;
  });
  const [minutes, setMinutes] = useState(firstLength);
  const [finalPrice, setFinalPrice] = useState(early?.filled != null ? early.filled : bookedPrice);
  const [splits, setSplits] = useState(() => [paymentRow()]);
  const [presets, setPresets] = useState(early?.types ?? []);
  const [rates, setRates] = useState(early?.rates ?? null);
  const [loading, setLoading] = useState(Boolean(bookingId) && !early);
  const [bookedTypeId, setBookedTypeId] = useState(early?.booked?.id ?? null);
  const bookedEntry = useRef(early?.booked ? { price: bookedPrice, minutes: firstLength } : null); // { price, minutes } as booked
  const customEntry = useRef(bookedEntry.current); // what Custom had
  const [filledPrice, setFilledPrice] = useState(early?.filled || null); // a type's price; an hourly one follows the length
  const [choice, setChoice] = useState(early?.booked?.id ?? null); // a type id, 'custom', or null
  const [choosing, setChoosing] = useState(!early?.booked);
  const [photo, setPhoto] = useState(null); // { blob, url, path? }
  const [photoBusy, setPhotoBusy] = useState(false);
  // "Sold aftercare?": 'sold', 'not_sold' or 'not_recorded'. Nothing is assumed: it starts on
  // what was recorded before (the artist may have answered already), else Not recorded.
  const soldBefore = booking?.aftercare_sold === true && Number(booking?.aftercare_sold_amount) > 0 ? Number(booking.aftercare_sold_amount) : null;
  const [aftercare, setAftercare] = useState(soldBefore != null ? 'sold' : booking?.aftercare_sold === false ? 'not_sold' : 'not_recorded');
  const [aftercareAmount, setAftercareAmount] = useState(soldBefore != null ? priceText(soldBefore) : '');
  const [error, setError] = useState('');
  const aftercareRef = useRef(null);
  const fileRef = useRef(null);

  const presetId = choice && choice !== 'custom' ? choice : null;
  const quote = (type, m) => (type.price_basis ? priceFor(type, rates, m) : (type.price ?? null));
  const fillPrice = (type, m) => {
    const p = priceText(quote(type, m));
    if (!p && !walkIn) setFinalPrice((bookedEntry.current ?? customEntry.current)?.price ?? finalPrice);
    else setFinalPrice(p);
    setFilledPrice(p || null);
  };

  // The types the artist offers where the booking is. Slow or failed: just ask for the
  // length and price, as for any booking.
  useEffect(() => {
    if (!bookingId || early) return;
    let live = true;
    const limit = setTimeout(() => { if (live) { live = false; setLoading(false); } }, 8000);
    fetchFinishTypes(bookingId).then(d => {
      if (!live) return;
      const start = startFromTypes(d, { walkIn, price: finalPrice, minutes });
      setRates(start.rates);
      setPresets(start.types);
      if (start.booked) {
        bookedEntry.current = { price: finalPrice, minutes };
        customEntry.current = bookedEntry.current;
        setBookedTypeId(start.booked.id);
        setChoice(start.booked.id);
        setChoosing(false);
        if (start.filled != null) {
          setFinalPrice(start.filled);
          setFilledPrice(start.filled || null);
        }
      }
    }).catch(() => {}).finally(() => { clearTimeout(limit); if (live) setLoading(false); });
    return () => { live = false; clearTimeout(limit); };
  }, [bookingId]); // eslint-disable-line react-hooks/exhaustive-deps

  // An hourly type's price follows the length, until they type their own.
  function changeLength(m) {
    setMinutes(m);
    const preset = presets.find(t => t.id === presetId);
    if (!walkIn && preset?.price_basis === 'hourly' && finalPrice === filledPrice) {
      const p = priceText(priceFor(preset, rates, m));
      setFinalPrice(p);
      setFilledPrice(p || null);
    }
  }

  function choose(type) {
    if (presetId !== type.id) {
      if (!presetId) customEntry.current = { price: finalPrice, minutes };
      setChoice(type.id);
      const booked = type.id === bookedTypeId ? bookedEntry.current : null;
      const m = booked?.minutes ?? type.duration_minutes;
      setMinutes(clampLength(m));
      if (booked?.price) setFinalPrice(booked.price); else fillPrice(type, m);
    }
    fold();
  }
  function chooseCustom() {
    if (presetId && customEntry.current) { setFinalPrice(customEntry.current.price); setMinutes(customEntry.current.minutes); }
    setChoice('custom');
    fold();
  }
  function fold() { setError(''); setChoosing(false); }

  const total = Number(finalPrice) || 0;
  const isFree = finalPrice.trim() !== '' && Number(finalPrice) === 0;
  const splitsTotal = splits.reduce((n, s) => n + (Number(s.amount) || 0), 0);
  const balanced = Math.abs(total - splitsTotal) < 0.01;
  const needsChoice = loading || (presets.length > 0 && choice == null);

  const missing = (() => {
    if (needsChoice) return loading ? 'Loading booking types…' : 'Choose what it was.';
    const price = Number(finalPrice);
    if (finalPrice.trim() === '' || !Number.isFinite(price) || price < 0) return 'Enter the final price.';
    if (aftercare === 'sold') {
      const sold = Number(aftercareAmount);
      if (!(sold > 0)) return 'Enter how much aftercare was sold.';
      if (sold > MAX_AFTERCARE) return `Aftercare sold must be ${formatMoney(MAX_AFTERCARE)} or less.`;
    }
    if (isFree) return null;
    if (splits.length === 1) return splits[0].method ? null : 'Choose how the client paid.';
    const started = splits.filter(s => s.method || s.amount);
    if (!started.length) return 'Choose how the client paid.';
    if (started.some(s => !s.method)) return 'Choose a method for each payment.';
    if (started.some(s => !(Number(s.amount) > 0))) return 'Enter an amount for each payment.';
    if (!balanced) return 'Payments need to add up to the final price.';
    return null;
  })();

  async function pickPhoto(file) {
    if (!file) return;
    setPhotoBusy(true); setError('');
    try {
      const blob = await prepareWorkPhoto(file);
      setPhoto(old => { if (old?.url) URL.revokeObjectURL(old.url); return { blob, url: URL.createObjectURL(blob) }; });
    } catch (e) { setError(e.message); }
    finally { setPhotoBusy(false); if (fileRef.current) fileRef.current.value = ''; }
  }
  function removePhoto() { setPhoto(old => { if (old?.url) URL.revokeObjectURL(old.url); return null; }); }
  useEffect(() => () => { if (photo?.url) URL.revokeObjectURL(photo.url); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function confirm() {
    if (missing || saving || uploading) return;
    // Walk-ins always record the length; a booking only when it was changed.
    const length = walkIn || minutes !== firstLength ? minutes : null;
    const finish = presetId
      ? (presetId === bookedTypeId ? {} : { appointment_type_id: presetId })
      : (choice === 'custom' && bookedTypeId ? { no_appointment_type: true } : {});
    let path = photo?.path;
    if (photo && !path) {
      setUploading(true); setError('');
      try {
        path = await uploadStudioWorkPhoto(bookingId, photo.blob);
        setPhoto(p => (p ? { ...p, path } : p)); // trying again won't upload it twice
      } catch (e) { setError(e.message); setUploading(false); return; }
      setUploading(false);
    }
    if (path) finish.work_photos = [path];
    finish.aftercare = aftercare;
    if (aftercare === 'sold') finish.aftercare_sold_amount = Number(aftercareAmount);
    if (isFree) { onConfirm(0, [], length, finish); return; }
    const paid = splits.length === 1
      ? [{ method: splits[0].method, amount: total }]
      : splits.filter(s => s.method && s.amount).map(s => ({ method: s.method, amount: Number(s.amount) }));
    onConfirm(total, paid, length, finish);
  }

  const busy = saving || uploading;
  const status = uploading ? 'Uploading the photo…' : saving ? 'Saving…' : missing;

  const row = (key, title, detail, color, selected, onPick) => (
    <li key={key}>
      <button type="button" className={styles.preset} onClick={choosing ? onPick : () => setChoosing(true)}
        role={choosing ? 'radio' : undefined} aria-checked={choosing ? selected : undefined}
        aria-label={choosing ? undefined : `${title}, ${detail}. Change`}>
        <span className={styles.presetBar} style={{ background: color ?? undefined }} aria-hidden="true" />
        <span className={styles.presetText}>
          <span className={styles.presetName}>{title}</span>
          <span className={styles.presetDetail}>{detail}</span>
        </span>
        {choosing
          ? <span className={styles.tick} data-on={selected || undefined} aria-hidden="true" />
          : <span className={styles.change} aria-hidden="true">Change</span>}
      </button>
    </li>
  );
  const presetDetail = t => {
    const p = quote(t, t.duration_minutes);
    return [formatMinutes(t.duration_minutes), p == null ? null : p > 0 ? formatMoney(p) : 'Free'].filter(Boolean).join(' · ');
  };

  return (<>
      {footer && createPortal(<Buttons status={status} onCancel={onCancel} onConfirm={confirm} busy={busy} ready={!missing} uploading={uploading} />, footer)}
      <fieldset disabled={busy} className={styles.body}>
        {loading ? <FormPlaceholder label="Loading booking types" /> : presets.length > 0 && (
          <section className={styles.section}>
            <h3 className={styles.label} id="finish-what">What was it?</h3>
            <ul className={styles.presets} role={choosing ? 'radiogroup' : undefined} aria-labelledby="finish-what">
              {presets.filter(t => choosing || t.id === presetId).map(t => row(t.id, t.name, presetDetail(t), t.color, t.id === presetId, () => choose(t)))}
              {(choosing || choice === 'custom') && row('custom', 'Custom', 'Set the length and price yourself', null, choice === 'custom', chooseCustom)}
            </ul>
          </section>
        )}

        {!needsChoice && (<>
          {(!presetId || !walkIn) && (
            <section className={styles.section}>
              <div className={styles.lengthHead}>
                <label className={styles.label} htmlFor="finish-length">Session length</label>
                <span className={styles.lengthValue}>{formatMinutes(minutes)}</span>
              </div>
              <input id="finish-length" type="range" className={styles.slider} min={MIN_LENGTH} max={MAX_LENGTH} step={STEP} value={minutes}
                aria-valuetext={formatMinutes(minutes)} onChange={e => changeLength(Number(e.target.value))} />
              {sessionStart && <p className={styles.hint}>{timeOf(sessionStart)} – {timeOf(new Date(sessionStart.getTime() + minutes * 60000))}</p>}
            </section>
          )}

          <PaymentStep id="finish" price={finalPrice} onPrice={v => { setFinalPrice(v); setError(''); }}
            splits={splits} onSplits={rows => { setSplits(rows); setError(''); }} deposit={depositOf(booking)} />

          <section className={styles.section}>
            <h3 className={styles.label} id="finish-aftercare">Sold aftercare?</h3>
            <div className={styles.segmented} role="group" aria-labelledby="finish-aftercare">
              {AFTERCARE_ANSWERS.map(([value, label]) => (
                <button key={value} type="button" aria-pressed={aftercare === value}
                  onClick={() => { setAftercare(value); setError(''); if (value === 'sold') requestAnimationFrame(() => aftercareRef.current?.focus()); }}>
                  {label}
                </button>
              ))}
            </div>
            {aftercare === 'sold' && (
              <div className={styles.money}>
                <span aria-hidden="true">$</span>
                <input ref={aftercareRef} aria-label="Aftercare sold, in dollars" inputMode="decimal" placeholder="0.00"
                  value={aftercareAmount} onChange={e => { setAftercareAmount(e.target.value); setError(''); }} />
              </div>
            )}
          </section>

          <section className={styles.section}>
            <h3 className={styles.label}>Photo (optional)</h3>
            {photo ? (
              <div className={styles.photo}>
                <img src={photo.url} alt="Photo of the finished work" />
                <button type="button" className={styles.photoRemove} aria-label="Remove photo" onClick={removePhoto}>×</button>
              </div>
            ) : (
              <button type="button" className={styles.photoAdd} onClick={() => fileRef.current?.click()} disabled={photoBusy} aria-label="Add a photo">
                {photoBusy ? 'Preparing…' : '+'}
              </button>
            )}
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={e => pickPhoto(e.target.files?.[0])} />
            <p className={styles.hint}>Saved to the booking. Only the artist and your studio can see it.</p>
          </section>
        </>)}

        {error && <p role="alert" className={styles.error}>{error}</p>}
      </fieldset>
  </>);
}

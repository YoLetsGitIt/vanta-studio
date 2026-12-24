'use client';

// Mark as complete, step for step as the artist does it in the app (CompleteBookingSheet):
// what it was (the artist's appointment types there, or Custom), how long it took, the final
// price, the deposit already paid and what's left, how it was paid (split across methods if
// need be), and a photo of the finished work. Confirm stays off until it's ready, with the
// reason shown above it. Then "Sold aftercare?" (no unless they say so) and how much.
import { useEffect, useMemo, useRef, useState } from 'react';
import Dialog from '@/components/ui/Dialog';
import Button from '@/components/ui/Button';
import { getStudioBooking, getStudioFinishTypes, prepareWorkPhoto, uploadStudioWorkPhoto } from '@/lib/api';
import { formatMoney, priceFor } from '@/lib/appointmentTypes';
import styles from './FinishSessionModal.module.css';

const METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card / POS' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'afterpay', label: 'Afterpay' },
];
const STEP = 15;
const MAX_AFTERCARE = 10000; // as the backend: catches a typo
const AFTERCARE_ANSWERS = [['sold', 'Sold'], ['not_sold', 'Not sold'], ['not_recorded', 'Not recorded']];
const MIN_LENGTH = 15;
const MAX_LENGTH = 720;
const clampLength = m => Math.min(MAX_LENGTH, Math.max(MIN_LENGTH, m));

// "90" → "1 hr 30 min", as in the app.
export function formatMinutes(minutes) {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} hr ${m} min` : `${h} hr`;
}
// "150" or "150.50" for the price field ("0" when it's free); '' when there's none.
const priceText = p => (p == null || !(p >= 0) ? '' : Number.isInteger(p) ? String(p) : p.toFixed(2));
// The time since the session began, to the nearest 15 minutes.
function initialLength(start, now) {
  if (!start || !(now > start)) return 60;
  return clampLength(Math.round((now - start) / 60000 / STEP) * STEP);
}
const timeOf = d => d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' });

let nextSplit = 0;
const newSplit = () => ({ key: ++nextSplit, method: '', amount: '' });

// Loads the whole booking first (lists only have a summary), falling back to what was given.
export default function FinishSessionModal({ bookingId, booking: given = null, ...rest }) {
  const id = bookingId ?? given?.id;
  const [booking, setBooking] = useState(null);
  useEffect(() => {
    let live = true;
    getStudioBooking(id).then(b => { if (live) setBooking(b?.id ? b : { ...given, id }); })
      .catch(() => { if (live) setBooking({ ...given, id }); });
    return () => { live = false; };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!booking) {
    return (
      <Dialog title="Mark as Complete" description="Record how long it took and how it was paid." onClose={rest.onCancel} maxWidth={480}>
        <div className={styles.loading} aria-label="Loading the booking" />
      </Dialog>
    );
  }
  return <FinishForm booking={booking} {...rest} />;
}

function FinishForm({ booking, saving = false, onConfirm, onCancel }) {
  const bookingId = booking?.id;
  const walkIn = String(booking?.source ?? '').toLowerCase() === 'walkin';
  const scheduledMinutes = walkIn ? null : clampLength(Number(booking?.proposed_duration_minutes) || 60);
  const sessionStart = booking?.chosen_time ? new Date(booking.chosen_time) : null;
  const sessionUntil = booking?.open_until ? new Date(booking.open_until) : null;
  const depositPaidAt = booking?.deposit_paid_at ?? booking?.deposit_confirmed_at ?? null;
  const depositPaid = depositPaidAt && Number(booking?.deposit_amount) > 0 ? Number(booking.deposit_amount) : null;
  const startPrice = booking?.final_price ?? booking?.estimated_quote;

  const firstLength = useMemo(() => scheduledMinutes
    ?? initialLength(sessionStart, Math.min(Date.now(), sessionUntil?.getTime() ?? Infinity)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [minutes, setMinutes] = useState(firstLength);
  const [finalPrice, setFinalPrice] = useState(startPrice > 0 ? priceText(Number(startPrice)) : '');
  const [splits, setSplits] = useState(() => [newSplit()]);
  const [presets, setPresets] = useState([]);
  const [rates, setRates] = useState(null);
  const [loading, setLoading] = useState(Boolean(bookingId));
  const [bookedTypeId, setBookedTypeId] = useState(null);
  const bookedEntry = useRef(null); // { price, minutes } as booked
  const customEntry = useRef(null); // what Custom had
  const [filledPrice, setFilledPrice] = useState(null); // a type's price; an hourly one follows the length
  const [choice, setChoice] = useState(null); // a type id, 'custom', or null
  const [choosing, setChoosing] = useState(true);
  const [photo, setPhoto] = useState(null); // { blob, url, path? }
  const [photoBusy, setPhotoBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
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
    if (!bookingId) return;
    let live = true;
    const limit = setTimeout(() => { if (live) { live = false; setLoading(false); } }, 8000);
    getStudioFinishTypes(bookingId).then(d => {
      if (!live) return;
      const types = d?.types ?? [];
      setRates(d?.rates ?? null);
      setPresets(types);
      const booked = !walkIn && types.find(t => t.id === d?.selected_id);
      if (booked) {
        bookedEntry.current = { price: finalPrice, minutes };
        customEntry.current = bookedEntry.current;
        setBookedTypeId(booked.id);
        setChoice(booked.id);
        setChoosing(false);
        if (!finalPrice) {
          const p = priceText(booked.price_basis ? priceFor(booked, d?.rates, minutes) : booked.price);
          setFinalPrice(p);
          setFilledPrice(p || null);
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
  const multi = splits.length > 1;
  const balanced = Math.abs(total - splitsTotal) < 0.01;
  const needsChoice = loading || (presets.length > 0 && choice == null);

  const missing = (() => {
    if (needsChoice) return loading ? 'Loading appointment types…' : 'Choose what it was.';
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
  const balance = total - (depositPaid ?? 0);
  const paidInFull = depositPaid && total > 0 && Math.abs(balance) < 0.005;
  const over = depositPaid && total > 0 && balance < -0.005;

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

  return (
    <Dialog title="Mark as Complete" description="Record how long it took and how it was paid." onClose={onCancel} dismissDisabled={busy} maxWidth={480}
      footer={(
        <div className={styles.footer}>
          {status && <p className={styles.status} role="status">{status}</p>}
          <div className={styles.buttons}>
            <Button variant="secondary" onClick={onCancel} disabled={busy}>Cancel</Button>
            <Button onClick={confirm} disabled={Boolean(missing) || busy} loading={busy} loadingLabel={uploading ? 'Uploading…' : 'Saving…'} className={styles.confirm}>Confirm</Button>
          </div>
        </div>
      )}>
      <fieldset disabled={busy} className={styles.body}>
        {loading ? <div className={styles.loading} aria-label="Loading appointment types" /> : presets.length > 0 && (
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

          <section className={styles.section}>
            <label className={styles.label} htmlFor="finish-price">Final price</label>
            <div className={styles.money}>
              <span aria-hidden="true">$</span>
              <input id="finish-price" inputMode="decimal" placeholder="0.00" value={finalPrice} onChange={e => { setFinalPrice(e.target.value); setError(''); }} />
            </div>
            {depositPaid != null && (
              <div className={styles.balance} data-state={paidInFull ? 'paid' : over ? 'over' : undefined}>
                <div className={styles.balanceRow}><span>Final price</span><strong>{total > 0 ? formatMoney(total) : '—'}</strong></div>
                <div className={styles.balanceRow}>
                  <span>Deposit paid{depositPaidAt ? ` · ${new Date(depositPaidAt).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}` : ''}</span>
                  <strong className={styles.paid}>−{formatMoney(depositPaid)}</strong>
                </div>
                <div className={styles.balanceTotal}>
                  <span>{over ? 'Over the price by' : 'Left to pay'}</span>
                  {paidInFull ? <strong className={styles.paid}>✓ Paid in full</strong> : <strong>{total > 0 ? formatMoney(Math.abs(balance)) : '—'}</strong>}
                </div>
                {!(total > 0) && <p className={styles.hint}>Enter the final price to see the balance.</p>}
              </div>
            )}
          </section>

          {isFree ? <p className={styles.hint}>Free session. There’s no payment to record.</p> : (
            <section className={styles.section}>
              <h3 className={styles.label} id="finish-method">Payment method</h3>
              {splits.map((s, i) => (
                <div key={s.key} className={styles.split}>
                  <select aria-label={multi ? `Payment method ${i + 1}` : 'Payment method'} value={s.method}
                    onChange={e => { const v = e.target.value; setSplits(all => all.map(x => (x.key === s.key ? { ...x, method: v } : x))); setError(''); }}>
                    <option value="">Select…</option>
                    {METHODS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                  </select>
                  {multi && <>
                    <div className={`${styles.money} ${styles.amount}`}>
                      <span aria-hidden="true">$</span>
                      <input aria-label={`Payment split amount ${i + 1}`} inputMode="decimal" placeholder="0.00" value={s.amount}
                        onChange={e => { const v = e.target.value; setSplits(all => all.map(x => (x.key === s.key ? { ...x, amount: v } : x))); }} />
                    </div>
                    <button type="button" className={styles.remove} aria-label={`Remove payment method ${i + 1}`} onClick={() => setSplits(all => all.filter(x => x.key !== s.key))}>×</button>
                  </>}
                </div>
              ))}
              {multi && total > 0 && (
                <p className={styles.hint} data-bad={!balanced || undefined}>
                  {balanced ? `✓ Splits total $${splitsTotal.toFixed(2)}` : `Splits total $${splitsTotal.toFixed(2)} of $${total.toFixed(2)}`}
                </p>
              )}
              <button type="button" className={styles.add} onClick={() => setSplits(all => [...(all.length === 1 ? [{ ...all[0], amount: finalPrice }] : all), newSplit()])}>
                + Add payment method
              </button>
            </section>
          )}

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
    </Dialog>
  );
}

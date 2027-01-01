// The platform fee: what a client pays for booking a deposit through Vanta.
// It is the same however they pay (card, Apple Pay or from their bank), so pages
// show it as a booking fee with the total, never as a card or payment fee.
//
// The server sends the amounts (deposit_options.booking_fee / total). The formula
// here matches it (3% + A$0.50) for pages that only know the deposit.

import { msg, tr } from './form-i18n.mjs';
import { formatAmount } from './money.mjs';

export function bookingFee(deposit) {
  const amount = Number(deposit) || 0;
  if (amount <= 0) return 0;
  return (Math.round(amount * 3) + 50) / 100;
}

// What the client pays for this deposit: { deposit, fee, total, throughVanta, bank, absorbed }.
// A deposit paid straight to the studio (its own PayID or bank details) has no fee. When
// the studio or artist pays the platform fee (options.fee_absorbed), the client pays
// the deposit alone.
export function depositCharge(deposit, options) {
  const amount = Number(deposit) || 0;
  const throughVanta = options ? options.card !== false : true;
  if (!throughVanta || amount <= 0) return { deposit: amount, fee: 0, total: amount, throughVanta: false, bank: false, absorbed: false };
  if (options?.fee_absorbed) return { deposit: amount, fee: 0, total: amount, throughVanta: true, bank: Boolean(options?.bank), absorbed: true };
  const fee = Number(options?.booking_fee) > 0 ? Number(options.booking_fee) : bookingFee(amount);
  const total = Number(options?.total) > 0 ? Number(options.total) : Math.round((amount + fee) * 100) / 100;
  return { deposit: amount, fee, total, throughVanta: true, bank: Boolean(options?.bank), absorbed: false };
}

export const money = amount => formatAmount(amount, { short: false });

// How a deposit through Vanta can be paid. Both ways cost the same.
export const payWays = bank => (bank ? tr('Pay by card, Apple Pay or from your bank account.') : tr('Pay by card or Apple Pay.'));

// English here; show it with tr(BOOKING_FEE_NOTE).
export const BOOKING_FEE_NOTE = msg('The platform fee applies when you pay by card or PayTo.');

// When the studio or artist pays the booking fee for the client.
export const BOOKING_FEE_COVERED_NOTE = msg('The platform fee is covered for you, so you pay the deposit only.');

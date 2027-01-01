// Money in the studio's own currency: "$50" in Australia, "£50" in London, "¥5,000" in
// Tokyo. The server says which (the studio's currency, from where it is); Studio sets it
// when the studio account loads, and client pages when their booking loads. Until then,
// and for anything unknown, it's AUD.

let currency = 'AUD';

// Sets the currency amounts are in ("GBP"); anything else is ignored.
export function setCurrency(code) {
  if (typeof code === 'string' && /^[A-Za-z]{3}$/.test(code)) currency = code.toUpperCase();
}

export function currentCurrency() {
  return currency;
}

// The symbol on its own ("$", "£"), for money fields.
export function currencySymbol(code = currency) {
  try {
    const part = new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' })
      .formatToParts(0).find(p => p.type === 'currency');
    return part ? part.value : code;
  } catch {
    return code;
  }
}

// short: whole amounts without decimals ("$150", but "$150.50"); cents: always decimals.
export function formatAmount(amount, { currency: code = currency, short = true } = {}) {
  const n = Number(amount) || 0;
  try {
    const digits = new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits;
    const whole = short && Math.abs(Math.round(n * 10 ** digits) % 10 ** digits) === 0;
    return new Intl.NumberFormat('en', {
      style: 'currency', currency: code, currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: whole ? 0 : digits, maximumFractionDigits: whole ? 0 : digits,
    }).format(n);
  } catch {
    return `${code} ${n.toFixed(2)}`;
  }
}

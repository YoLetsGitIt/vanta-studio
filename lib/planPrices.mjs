// What Vanta Studio costs where a studio is, as the server says (GET /public/plans): A$60
// a month for up to 6 artists and A$15 for each one after that in Australia, plus GST;
// US$60 + US$15 in the US, £60 + £15 in the UK, ¥6,300 + ¥1,600 in Japan, no tax added.
// Until the server answers, and if it can't, the Australian prices.

export const AUSTRALIA = Object.freeze({
  country: 'AU',
  studio: Object.freeze({ base_seats: 6, base: 60, extra: 15, currency: 'AUD', plus_gst: true }),
});

// The browser's time zone ("Europe/London"): roughly where someone is, before they've
// given an address.
export function browserTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    return '';
  }
}

// A price with its currency unmistakable: "A$60", "US$60", "£60", "¥6,300", "US$0.50",
// "SGD 20". Whole amounts without decimals.
export function planAmount(amount, currency = 'AUD') {
  const n = Number(amount) || 0;
  try {
    const digits = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits;
    const whole = Math.abs(Math.round(n * 10 ** digits) % 10 ** digits) === 0;
    const text = new Intl.NumberFormat('en', {
      style: 'currency', currency, currencyDisplay: 'symbol',
      minimumFractionDigits: whole ? 0 : digits, maximumFractionDigits: whole ? 0 : digits,
    }).format(n);
    return currency.toUpperCase() === 'USD' ? text.replace('$', 'US$') : text;
  } catch {
    return `${currency} ${n}`;
  }
}

// The plans from a /public/plans answer, the Australian ones for anything missing.
export function plansFrom(data) {
  const studio = data?.studio;
  return {
    country: typeof data?.country === 'string' ? data.country : AUSTRALIA.country,
    studio: studio && typeof studio.currency === 'string' && Number(studio.base) > 0 ? { ...AUSTRALIA.studio, ...studio } : AUSTRALIA.studio,
  };
}

// "+ GST" after a price in Australia, nothing elsewhere.
export const gstNote = plan => (plan?.plus_gst ? ' + GST' : '');

// Production export with isolated services. Does not create a subscription.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3036';
(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {}) });
  try {
    for (const width of [390, 1440]) {
      const context = await browser.newContext({ viewport: { width, height: 1000 } });
      await setup(context);
      let billing = {};
      await context.route('**/studio/me/billing', route => route.fulfill({ json: billing }));
      const page = await context.newPage(), errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(`${base}/dashboard/settings?tab=account`, { waitUntil: 'networkidle' });
      await page.getByRole('heading', { name: 'Billing', exact: true }).waitFor();
      const section = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Billing', exact: true }) });
      await section.getByText('A$60/mo covers up to 6 artists, then A$15/artist beyond that, plus GST.', { exact: true }).waitFor();
      // Estimates are returned by the API; UI must not clamp larger studios to
      // the base fee, or replace Stripe's actual next-invoice amount.
      billing = { base_tier_cents: 3000, base_tier_seats: 6, per_extra_seat_cents: 500, seat_count: 8, estimated_monthly_cents: 4000 };
      await page.reload({ waitUntil: 'networkidle' });
      await section.getByText('A$40', { exact: true }).waitFor();
      billing = { ...billing, current_period_end: '2027-01-01T00:00:00Z', next_amount_due_cents: 4500 };
      await page.reload({ waitUntil: 'networkidle' });
      await section.getByText('A$45', { exact: true }).waitFor();
      await section.getByText(/^A\$30\/mo covers up to 6 artists/).waitFor();
      // Outside Australia the plan is in the studio's currency, without GST.
      billing = { currency: 'USD', base_tier_amount: 60, per_extra_seat_amount: 15, base_tier_seats: 6, seat_count: 2, estimated_monthly_amount: 60, plus_gst: false };
      await page.reload({ waitUntil: 'networkidle' });
      await section.getByText('US$60/mo covers up to 6 artists, then US$15/artist beyond that.', { exact: true }).waitFor();
      await section.getByText('US$60', { exact: true }).waitFor();
      billing = { currency: 'JPY', base_tier_amount: 6300, per_extra_seat_amount: 1600, base_tier_seats: 6, seat_count: 7, estimated_monthly_amount: 7900, plus_gst: false };
      await page.reload({ waitUntil: 'networkidle' });
      await section.getByText('¥6,300/mo covers up to 6 artists, then ¥1,600/artist beyond that.', { exact: true }).waitFor();
      await section.getByText('¥7,900', { exact: true }).waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      assert.deepEqual(errors, []);
      console.log(`PASS ${width}px: base-rate fallback, 8-artist estimate, actual Stripe invoice amount, US dollar and yen plans and responsive billing layout.`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });

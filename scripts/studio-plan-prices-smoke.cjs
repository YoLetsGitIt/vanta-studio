// Sign-up shows Vanta Studio's price where the visitor is: the server's answer for the
// browser's time zone (GET /public/plans). Australian visitors see A$60 + GST without a
// lookup. All server calls are faked; nothing is created.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3019';
const answers = {
  'America/New_York': { country: 'US', studio: { base_seats: 6, base: 60, extra: 15, currency: 'USD', plus_gst: false }, booking_fee: { percent: 3, fixed: 0.5, currency: 'USD' } },
  'Asia/Tokyo': { country: 'JP', studio: { base_seats: 6, base: 6300, extra: 1600, currency: 'JPY', plus_gst: false }, booking_fee: { percent: 3, fixed: 50, currency: 'JPY' } },
};
const cases = [
  ['America/New_York', 'US$60/month after your trial', 'Includes up to 6 artists. Additional artists US$15/month each. Card required.'],
  ['Asia/Tokyo', '¥6,300/month after your trial', 'Includes up to 6 artists. Additional artists ¥1,600/month each. Card required.'],
  ['Australia/Sydney', 'A$60/month + GST after your trial', 'Includes up to 6 artists. Additional artists A$15/month each + GST. Card required.'],
];
(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {}) });
  try {
    for (const [zone, price, extra] of cases) {
      const context = await browser.newContext({ viewport: { width: 390, height: 900 }, timezoneId: zone });
      const asked = [];
      await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === base) return route.continue();
        const headers = { 'access-control-allow-origin': '*' };
        if (url.pathname === '/public/plans') {
          asked.push(url.searchParams.get('timezone'));
          return route.fulfill({ json: answers[url.searchParams.get('timezone')] ?? {}, headers });
        }
        return route.fulfill({ json: {}, headers });
      });
      const page = await context.newPage(), errors = [];
      page.setDefaultTimeout(15000);
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(`${base}/signup/`, { waitUntil: 'networkidle' });
      await page.getByText(price, { exact: true }).waitFor();
      await page.getByText(extra, { exact: true }).waitFor();
      assert.deepEqual(asked, zone.startsWith('Australia/') ? [] : [zone]);
      assert.deepEqual(errors, []);
      console.log(`PASS ${zone}: ${price}`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });

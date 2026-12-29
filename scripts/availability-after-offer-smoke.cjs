// The client's "when suits you" page, opened from "None of these times work?" on a studio's
// offer: it says why they're here, shows the session length the studio set, and sends their
// availability. In the client's language. All server calls are intercepted.
// Serve out/ with clean URLs on STUDIO_TEST_URL first.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3019';

(async () => {
  const browser = await chromium.launch(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {});
  try {
    for (const [locale, intro, done] of [
      ['en-AU', 'None of those times work, Minseo? Tell us which days and times usually suit you and Ink Room will send new times.', 'You can ignore the times you were sent before.'],
      ['ko-KR', 'Minseo님, 보내 드린 시간이 모두 맞지 않으신가요?', '이전에 받은 시간은 무시하셔도 됩니다.'],
    ]) {
      const context = await browser.newContext({ locale, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      let sent = null;
      await context.route(/\/bookings\/b-1\/availability-request\?t=tok/, r => {
        if (r.request().method() === 'POST') { sent = r.request().postDataJSON(); return r.fulfill({ json: { status: 'received' } }); }
        return r.fulfill({ json: {
          status: 'open', after_offer: true, client_name: 'Minseo Park', studio_name: 'Ink Room', studio_logo: null, timezone: 'Australia/Melbourne',
          estimated_quote: 900, duration_minutes: 240, availability_windows: [], earliest_date: null,
          hours: [1, 2, 3, 4, 5, 6].map(d => ({ day_of_week: d, open_time: '10:00', close_time: '18:00', is_closed: false })),
        } });
      });
      await context.route(/supabase|googleapis|gstatic/, r => r.fulfill({ status: 204, body: '' }));
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(`${base}/availability?b=b-1&t=tok`, { waitUntil: 'networkidle' });
      await page.getByText(intro, { exact: false }).waitFor();
      // Lengths are written as in Studio: "4 h".
      await page.getByText(locale === 'en-AU' ? '4 h' : '4시간', { exact: false }).first().waitFor();
      // Mark a time in the grid and send.
      const day = page.locator('[data-day="Tuesday"]');
      await day.evaluate(el => el.scrollIntoView({ block: 'center' }));
      const box = await day.boundingBox();
      const x = box.x + box.width / 2;
      await page.mouse.move(x, box.y + 7);
      await page.mouse.down();
      await page.mouse.move(x, box.y + 4 * 15 + 7, { steps: 4 });
      await page.mouse.move(x, box.y + 8 * 15 + 7, { steps: 4 });
      await page.mouse.up();
      await page.locator('button[type="submit"]').click();
      await page.getByText(done).waitFor();
      assert.ok(sent && sent.availability_windows.length > 0, 'Availability sent');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'No sideways scroll');
      assert.deepEqual(errors, []);
      console.log(`PASS availability after an offer (${locale})`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });

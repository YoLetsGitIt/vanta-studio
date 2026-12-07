// The booking panel shows the artist's photos of the finished work, only on completed
// bookings, and nothing when there are none. A photo opens in a modal (not a new tab), with
// Previous/Next and arrow keys. APIs are mocked by the shared fixtures.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3059';
const svg = colour => `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="${colour}"/></svg>`;

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE });
  try {
    for (const width of [390, 1440]) {
      for (const [kind, booking, photos, shown] of [
        ['completed', { status: 'completed', outcome: 'completed' }, 2, 2],
        ['completed without photos', { status: 'completed', outcome: 'completed' }, 0, 0],
        ['no-show', { status: 'completed', outcome: 'no_show' }, 2, 0],
        ['confirmed', { status: 'confirmed' }, 2, 0],
        ['photos that fail to load', { status: 'completed', outcome: 'completed' }, -1, 0],
      ]) {
        const context = await browser.newContext({ viewport: { width, height: 900 } });
        await setup(context);
        let asked = 0;
        const row = { id: 'finished-1', requester_name: 'Finished Test', requester_email: 'done@example.test', source: 'studio', artist_id: 'artist-0', artist_name: 'Sam Anderson',
          chosen_time: '2026-11-05T01:00:00Z', created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-05T03:00:00Z', final_price: 200, payment_method: 'card', body_location: 'Arm', session_type: 'small', ...booking };
        await context.route(/\/studio\/me\/bookings\/finished-1$/, r => r.fulfill({ json: row }));
        await context.route(/\/studio\/me\/bookings\/finished-1\/work-photos$/, r => {
          asked += 1;
          if (photos < 0) return r.fulfill({ status: 500, json: { error: 'no' } });
          return r.fulfill({ json: { photos: Array.from({ length: photos }, (_, i) => ({ id: `p${i}`, url: `https://storage.test/p${i}.svg` })) } });
        });
        await context.route(/storage\.test\/p\d\.svg/, r => r.fulfill({ contentType: 'image/svg+xml', body: svg(r.request().url().includes('p0') ? '#8a5a44' : '#44618a') }));
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(`${base}/dashboard/appointments?booking=finished-1`, { waitUntil: 'domcontentloaded' });
        const panel = page.getByRole('complementary', { name: 'Finished Test booking details' });
        await panel.waitFor();
        await page.waitForFunction(() => document.querySelector('.studio-booking-detail')?.getAttribute('aria-busy') !== 'true');
        await panel.getByText(/(^| · )Arm$/).first().waitFor(); // phones: in the Session row ('Tattoo · Arm')
        await page.waitForTimeout(600);
        const links = panel.getByRole('button', { name: /Open finished work photo/ });
        assert.equal(await links.count(), shown, kind);
        assert.equal(await panel.getByText('Finished work', { exact: true }).count(), shown ? 1 : 0, kind);
        if (kind === 'no-show' || kind === 'confirmed') assert.equal(asked, 0, `${kind}: photos aren't asked for`);
        if (shown) {
          assert.ok(await links.first().locator('img').evaluate(i => i.complete && i.naturalWidth > 0));
          await links.first().scrollIntoViewIfNeeded();
          const pagesBefore = context.pages().length;
          await links.first().click();
          const viewer = page.getByRole('dialog', { name: 'Finished work' });
          await viewer.waitFor();
          assert.equal(context.pages().length, pagesBefore, 'no new tab');
          const shownSrc = () => viewer.locator('img').getAttribute('src');
          assert.equal(await shownSrc(), 'https://storage.test/p0.svg');
          await viewer.getByText('1 of 2').waitFor();
          await viewer.locator('img').evaluate(i => i.decode());
          const box = await viewer.locator('img').boundingBox();
          const vp = page.viewportSize();
          assert.ok(box.width > 200 && box.x >= 0 && box.x + box.width <= vp.width + 1, `photo fits: ${JSON.stringify(box)}`);
          if (process.env.STUDIO_SHOTS) await page.screenshot({ path: `${process.env.STUDIO_SHOTS}/studio-work-${width}.png` });
          await viewer.getByRole('button', { name: 'Next photo' }).click();
          assert.equal(await shownSrc(), 'https://storage.test/p1.svg');
          await page.keyboard.press('ArrowRight');
          assert.equal(await shownSrc(), 'https://storage.test/p0.svg', 'wraps round');
          await page.keyboard.press('ArrowLeft');
          await viewer.getByText('2 of 2').waitFor();
          await page.keyboard.press('Escape');
          await viewer.waitFor({ state: 'detached' });
          assert.ok(await panel.isVisible(), 'Escape closes the photo, not the booking');
          await links.nth(1).click();
          await viewer.getByText('2 of 2').waitFor();
          await viewer.getByRole('button', { name: 'Close' }).click();
          await viewer.waitFor({ state: 'detached' });
        }
        assert.deepEqual(errors, [], kind);
        console.log(`PASS ${kind} at ${width}px`);
        await context.close();
      }
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });

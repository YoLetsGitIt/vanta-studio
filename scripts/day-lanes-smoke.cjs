// Day view: bookings for one artist that overlap (walk-ins can) sit side by side instead of
// on top of each other, and one with nothing overlapping keeps the column's full width. On
// a phone, narrow lanes still show who and when. No real services: fixtures answer all.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3036';

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE });
  const d = new Date();
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const e = (id, artist, name, hm) => ({ bookingId: id, artistId: `artist-${artist}`, artistName: ['Jamie Lee', 'Sam Anderson'][artist], clientName: name, source: 'walkin', status: 'confirmed', chosenTime: `${date}T${hm}:00`, durationMins: 60 });
  const entries = [e('a', 0, 'Sam Clemens', '16:57'), e('b', 0, 'Marieke Tuakore', '17:00'), e('c', 0, 'Soni Barnes', '17:00'), e('d', 0, 'Sarah Abernethy', '19:07'), e('f', 1, 'Dani Shaaked', '15:48'), e('g', 1, 'Eda Ceyhan', '16:43')];
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const context = await browser.newContext({ viewport: { width, height } });
      await setup(context);
      await context.route(/\/studio\/me\/schedule/, route => route.fulfill({ json: { entries } }));
      const page = await context.newPage();
      const errors = []; page.on('pageerror', x => errors.push(x.message));
      await page.goto(`${base}/dashboard/schedule`, { waitUntil: 'networkidle' });
      await page.getByRole('button', { name: 'Day', exact: true }).first().click();
      await page.locator('.studio-day-block').first().waitFor();
      const box = async id => page.locator(`.studio-day-block[data-booking-id="${id}"]`).boundingBox();
      const [a, b, c, solo] = [await box('a'), await box('b'), await box('c'), await box('d')];
      for (const [x, y] of [[a, b], [a, c], [b, c]]) assert.ok(x.x + x.width <= y.x + 1 || y.x + y.width <= x.x + 1, `${width}: overlapping bookings must not cover each other`);
      assert.ok(Math.abs(a.width - b.width) <= 1 && Math.abs(b.width - c.width) <= 1, `${width}: lanes share the column evenly`);
      assert.ok(solo.width > a.width * 2.5, `${width}: a booking with nothing overlapping keeps the full width`);
      const [f, g] = [await box('f'), await box('g')];
      assert.ok(f.x + f.width <= g.x + 1, `${width}: two overlapping bookings sit side by side`);
      // Every lane still says who and when (the visible text, not cut to nothing).
      for (const id of ['a', 'b', 'c', 'f', 'g']) {
        const text = (await page.locator(`.studio-day-block[data-booking-id="${id}"]`).innerText()).trim();
        assert.match(text, /\d:\d\d/, `${width}: booking ${id} shows its time`);
        assert.ok(text.split('\n')[0].length >= 2, `${width}: booking ${id} shows a name`);
      }
      // Early and late bookings stretch the day instead of disappearing.
      entries.push(e('early', 0, 'Early Bird', '05:30'), e('late', 1, 'Night Owl', '21:15'));
      await page.reload({ waitUntil: 'networkidle' });
      await page.getByRole('button', { name: 'Day', exact: true }).first().click();
      for (const id of ['early', 'late', 'a']) await page.locator(`.studio-day-block[data-booking-id="${id}"]`).waitFor({ state: 'visible' });
      entries.length -= 2;
      assert.deepEqual(errors, []);
      console.log(`PASS day lanes ${width}px`);
      await context.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

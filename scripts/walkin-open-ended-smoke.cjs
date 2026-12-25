// Walk-ins whose length isn't known yet are drawn open-ended (to now, then fading) and say
// so, in Day, Week and List; one left unfinished says "Finished? Add the time"; a known length is
// drawn as usual. Marking one complete in Studio asks how long it took. Nothing real is called.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3036';
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE });
  try {
    for (const [width, height] of [[1440, 950], [390, 844]]) {
      const context = await browser.newContext({ viewport: { width, height }, timezoneId: 'Australia/Melbourne' });
      await setup(context);
      const e = (id, artist, clientName, day, hm, extra = {}) => ({ bookingId: id, artistId: `artist-${artist}`, artistName: ['Sam Anderson', 'Jamie Lee'][artist], clientName, source: 'walkin', status: 'confirmed', chosenTime: new Date(`2026-12-0${day}T${hm}:00+11:00`).toISOString(), durationMins: 60, lengthOpen: true, ...extra });
      const entries = [e('run', 0, 'Marieke Tuakore', 2, '16:57'), e('late', 1, 'Dani Shaaked', 2, '14:30'), e('known', 1, 'Eda Ceyhan', 2, '11:00', { lengthOpen: false, durationMins: 90, status: 'completed' }), e('done', 0, 'Soni Barnes', 2, '13:00', { status: 'completed' }), e('old', 0, 'Sarah Abernethy', 1, '15:00'), e('stop', 1, 'Robin Stopped', 1, '10:00', { openUntil: new Date('2026-12-01T12:30:00+11:00').toISOString() }), e('wait', 0, 'Kai Waiter', 2, '17:23', { waiting: true })];
      await context.route(/\/studio\/me\/schedule/, r => r.fulfill({ json: { entries: /start=/.test(r.request().url()) ? entries : entries.filter(x => !['old', 'stop'].includes(x.bookingId)) } }));
      const writes = [];
      await context.route(/\/studio\/me\/bookings\/run/, r => {
        if (r.request().method() === 'POST') { writes.push(r.request().postDataJSON()); return r.fulfill({ json: { outcome: 'completed' } }); }
        return r.fulfill({ json: { id: 'run', requester_name: 'Marieke Tuakore', artist_id: 'artist-0', artist_name: 'Sam Anderson', status: 'confirmed', source: 'walkin', chosen_time: entries[0].chosenTime, proposed_duration_minutes: 60, length_open: true } });
      });
      const page = await context.newPage();
      await page.clock.install({ time: new Date('2026-12-02T17:35:00+11:00') });
      const errors = []; page.on('pageerror', x => errors.push(x.message));
      await page.goto(`${base}/dashboard/schedule`, { waitUntil: 'networkidle' });
      const shot = async name => process.env.STUDIO_QA_OUTPUT && page.screenshot({ path: `${process.env.STUDIO_QA_OUTPUT}/walkin-${name}-${width}.png` });
      const block = id => page.locator(`[data-booking-id="${id}"]`).first();
      if (width < 500) { await page.clock.runFor(300); await block('run').waitFor(); assert.match(await block('run').innerText(), /38 min so far/); assert.match(await block('done').innerText(), /Length not recorded/); assert.match(await block('known').innerText(), /12:30/); await shot('list'); }
      await page.getByRole('button', { name: 'Day', exact: true }).first().click(); await page.clock.runFor(500);
      await block('run').waitFor();
      const px = width < 500 ? 80 : 64, size = async id => (await block(id).boundingBox()).height;
      const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 3, `${width} ${what}: ${a} vs ${b}`);
      near(await size('run'), (38 + 45) / 60 * px, 'to now plus the fade');
      near(await size('late'), (185 + 45) / 60 * px, 'past its default hour');
      near(await size('known'), 90 / 60 * px, 'known length');
      assert.equal(await block('run').getAttribute('data-open-ended'), 'running');
      assert.equal(await block('wait').getAttribute('data-open-ended'), 'waiting');
      near(await size('wait'), 30 / 60 * px, 'a waiting walk-in is a short chip');
      if (width > 500) assert.match(await block('wait').innerText(), /Waiting 12 min/i);
      assert.match(await block('wait').getAttribute('class') + (await block('wait').getAttribute('aria-label') ?? ''), /./);
      assert.equal(await block('done').getAttribute('data-open-ended'), 'unrecorded');
      assert.equal(await block('known').getAttribute('data-open-ended'), null);
      if (width > 500) assert.match(await block('run').innerText(), /Since 4:57\s?pm · 38 min so far/i);
      await shot('day');
      await page.clock.runFor(5 * 60000); await page.clock.runFor(200);
      near(await size('run'), (43 + 45) / 60 * px, 'grows with the clock');
      // The artist finishes in the app: the one waiting starts here by itself.
      const run = entries[0], waiting = entries.find(x => x.bookingId === 'wait');
      const before = [{ ...run }, { ...waiting }];
      Object.assign(run, { status: 'completed', lengthOpen: false, durationMins: 40 });
      Object.assign(waiting, { waiting: false, chosenTime: new Date('2026-12-02T17:37:00+11:00').toISOString() });
      await page.clock.runFor(61000);
      await page.waitForFunction(() => document.querySelector('[data-booking-id="wait"]')?.dataset.openEnded === 'running');
      assert.equal(await block('run').getAttribute('data-open-ended'), null, `${width}: finished elsewhere`);
      assert.equal(await page.getByText('Loading…').count(), 0);
      Object.assign(run, before[0]); Object.assign(waiting, before[1]);
      await page.clock.runFor(61000);
      await page.waitForFunction(() => document.querySelector('[data-booking-id="wait"]')?.dataset.openEnded === 'waiting');
      await page.getByRole('button', { name: 'Week', exact: true }).first().click(); await page.clock.runFor(600);
      // Three walk-ins at once don't fit side by side (a phone shows two, a computer's seven
      // narrow days one): the rest are behind "+N", whose list says the same.
      const more = page.getByRole('region', { name: 'Weekly schedule' }).locator('[aria-haspopup="dialog"]');
      const list = page.getByRole('dialog', { name: 'All 3 bookings at this time' });
      await more.first().click(); await page.clock.runFor(300);
      assert.match(await list.innerText(), /Since 4:57\s?pm · \d+ min so far/i);
      assert.match(await list.innerText(), /Arrived 5:23\s?pm · Waiting/i);
      await page.keyboard.press('Escape'); await page.clock.runFor(300);
      if (width >= 500) {
        // The client who was waiting starts: the list says so a minute later.
        Object.assign(waiting, { waiting: false });
        await page.clock.runFor(61000);
        await more.first().click(); await page.clock.runFor(300);
        assert.doesNotMatch(await list.innerText(), /Arrived 5:23\s?pm · Waiting/i);
        await page.keyboard.press('Escape'); await page.clock.runFor(300);
        Object.assign(waiting, before[1]);
      }
      assert.match(await block('old').getAttribute('aria-label'), /Finished\? Add the time/);
      assert.match(await block('stop').getAttribute('aria-label'), /Finished\? Add the time/);
      near((await size('stop')) / (await size('old')), 2.5, 'keeps the 2½ h it had when it stopped');
      await shot('week');
      await more.first().click(); await page.clock.runFor(300); await list.getByRole('button', { name: /Marieke/ }).click();
      await page.clock.runFor(800);
      const panel = page.locator('.studio-bdp-hero').first();
      await panel.getByText(/Since 4:57/i).waitFor();
      await shot('panel');
      await page.getByRole('button', { name: 'Mark Complete' }).or(page.getByRole('button', { name: /mark.*complete/i })).first().click(); await page.clock.runFor(400);
      const dialog = page.getByRole('dialog').last();
      assert.equal(await dialog.getByLabel('Session length').inputValue(), '45');
      await shot('complete');
      await dialog.getByLabel('Session length').fill('105');
      await dialog.getByLabel('Final price').fill('300');
      await dialog.getByRole('group', { name: 'Payment method' }).getByRole('button', { name: 'Cash', exact: true }).click();
      await dialog.getByRole('button', { name: /confirm/i }).click(); await page.clock.runFor(600);
      assert.equal(writes.find(w => w.outcome).duration_minutes, 105);
      assert.deepEqual(errors, []);
      console.log(`PASS open-ended walk-ins ${width}px`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });

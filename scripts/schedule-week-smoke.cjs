// Run against the local static preview. All remote services are mocked.
const assert = require('node:assert/strict');
const { mkdirSync } = require('node:fs');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3034';
const screenshots = process.env.STUDIO_SCREENSHOT_DIR || '../artifacts/schedule-week-2026-10-26';
const artists = ['Sam Anderson', 'Jamie Lee', 'Taylor Smith'];
const entry = (id, at, changes = {}) => ({ bookingId: id, artistId: 'artist-0', artistName: artists[0], stationId: 'station-0', stationName: 'Station 1', clientName: id, chosenTime: at, durationMins: 60, source: 'studio', status: 'confirmed', ...changes });
const monday = Array.from({ length: 6 }, (_, i) => entry(`Monday client ${i + 1}`, `2026-10-26T${i < 3 ? '10' : '14'}:00:00+11:00`, { artistId: `artist-${i % 3}`, artistName: artists[i % 3], stationId: `station-${i % 3}`, stationName: `Station ${i % 3 + 1}`, source: ['studio', 'personal', 'walkin', 'app', 'import', 'studio'][i], status: i === 1 ? 'awaiting_payment' : i === 2 ? 'requires_confirmation' : 'confirmed' }));
let entries = [
  ...monday,
  entry('Early Tuesday', '2026-10-27T06:30:00+11:00'),
  entry('Late Tuesday', '2026-10-27T22:00:00+11:00'),
  entry('Overnight Wednesday', '2026-10-28T23:00:00+11:00', { durationMins: 180 }),
  entry('Sunday client', '2026-11-01T13:00:00+11:00'),
  entry('Previous Sunday carry', '2026-10-25T23:00:00+11:00', { durationMins: 180 }),
  entry('Unassigned client', '2026-10-30T12:00:00+11:00', { artistId: null, artistName: null, stationId: null, stationName: null }),
  entry('Former artist client', '2026-10-31T12:00:00+11:00', { artistId: 'former', artistName: 'Former Artist' }),
  entry('Next week client', '2026-11-02T11:00:00+11:00'),
];

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {}) });
  const errors = [];
  mkdirSync(screenshots, { recursive: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, timezoneId: 'Australia/Melbourne' });
    await setup(context);
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date('2026-10-26T12:00:00+11:00'));
    page.on('pageerror', error => errors.push(error.message));
    let fail = false;
    const ranges = [];
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== new URL(base).origin && url.pathname === '/studio/me/schedule') {
        ranges.push(Object.fromEntries(url.searchParams));
        return route.fulfill({ status: fail ? 503 : 200, json: fail ? { error: 'Unavailable' } : { entries } });
      }
      if (url.origin !== new URL(base).origin && /^\/studio\/me\/bookings\/[^/]+$/.test(url.pathname)) {
        const booking = entries.find(item => item.bookingId === decodeURIComponent(url.pathname.split('/').at(-1))) || entries[0];
        return route.fulfill({ json: { id: booking.bookingId, requester_name: booking.clientName, requester_email: 'client@example.test', artist_id: booking.artistId, artist_name: booking.artistName, chosen_time: booking.chosenTime, proposed_duration_minutes: booking.durationMins, status: booking.status, source: booking.source, session_type: 'tattoo' } });
      }
      return route.fallback();
    });
    const week = page.getByRole('region', { name: 'Weekly schedule' });
    const filter = page.getByRole('combobox', { name: 'Filter weekly schedule' });
    const card = id => week.locator(`[data-booking-id="${id}"]`);
    await page.goto(`${base}/dashboard/schedule.html?view=week`, { waitUntil: 'networkidle' });
    await week.waitFor();
    assert.equal(await week.locator('section').count(), 7);
    // A computer's seven day columns are too narrow for two readable bookings side by side:
    // the first shows and the rest fold into "+N" in its corner. Every booking is still there.
    const chips = week.locator('[aria-haspopup="dialog"]');
    await chips.first().waitFor();
    const folded = (await chips.allInnerTexts()).reduce((n, text) => n + Number(text.match(/\+(\d+)/)?.[1] ?? 0), 0);
    assert.equal(await week.locator('[data-booking-id]').count() + folded, 14, 'All appointments and the overnight continuation must render');
    const shownOrFolded = async id => (await card(id).count()) + (await chips.filter({ has: page.locator(`xpath=self::*[contains(@aria-label, "${id}")]`) }).count());
    assert.equal(await shownOrFolded('Monday client 6'), 1, 'Week must not use the month chip limit');
    assert.equal(await card('Early Tuesday').count(), 1);
    assert.equal(await card('Late Tuesday').count(), 1);
    assert.equal(await card('Overnight Wednesday').count(), 2);
    assert.equal(await card('Next week client').count(), 0);
    assert.deepEqual(ranges.at(-1), { start: '2026-10-25', end: '2026-11-02' });
    // Time grid: blocks sit at their time, and simultaneous bookings share the column.
    const box = async id => (await card(id).first().boundingBox());
    assert.ok((await box('Early Tuesday')).y < (await box('Late Tuesday')).y, 'Earlier bookings must sit higher');
    // Three at 10am: Monday client 1 at full width, "+2" in its corner listing all three.
    const first = await box('Monday client 1');
    const corner = chips.filter({ has: page.locator('xpath=self::*[contains(@aria-label, "Monday client 2") and contains(@aria-label, "Monday client 3")]') });
    assert.equal(await corner.count(), 1, 'The other two 10am bookings fold into one +2');
    assert.match(await corner.innerText(), /\+2/);
    const badge = await corner.boundingBox();
    assert.ok(badge.x >= first.x + first.width - 2 && Math.abs(badge.y - first.y) < 12, 'The +2 sits beside the booking it overlaps, clear of its name');
    await corner.click();
    const list = page.getByRole('dialog', { name: /All 3 bookings at this time/ });
    await list.getByText('Monday client 3').waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await week.locator('[data-booking-id]').count() > 0, true); // (the weekly total line was removed)
    // Scrolling the week (opening the +2 list can) hides the toolbar; scroll up to it.
    const showToolbar = async () => { await page.mouse.move(700, 400); await page.mouse.wheel(0, -2000); await page.waitForTimeout(250); };
    await showToolbar();
    await filter.selectOption('artist-1');
    assert.equal(await week.locator('[data-booking-id]').count(), 2);
    await filter.selectOption('__unassigned__');
    assert.equal(await card('Unassigned client').count(), 1);
    await filter.selectOption('all');
    // (The by-station view is hidden for now; the week is by artist.)
    await card('Monday client 1').click();
    await page.getByRole('complementary', { name: 'Monday client 1 booking details' }).waitFor();
    await page.getByRole('button', { name: 'Close booking details' }).click();
    // Next week comes from the server or, when the sidebar month already loaded it, from memory.
    // (Scrolling the week hides the toolbar; scroll back up to it.)
    await showToolbar();
    await page.getByRole('button', { name: 'Next week', exact: true }).click();
    await card('Next week client').waitFor();
    assert.equal(await week.locator('[data-booking-id]').count(), 1);
    await page.getByRole('button', { name: 'Previous week', exact: true }).click();
    await card('Monday client 1').waitFor();
    // Changing week scrolls the grid to the morning, which can hide the toolbar: scroll up to it.
    await showToolbar();
    await filter.waitFor();
    entries.push(entry('Fresh booking', '2026-10-30T16:00:00+11:00'));
    await page.evaluate(() => window.dispatchEvent(new Event('booking-created')));
    await card('Fresh booking').waitFor();
    fail = true;
    await page.evaluate(() => window.dispatchEvent(new Event('booking-created')));
    await page.getByRole('alert').getByText('Failed to fetch schedule').waitFor();
    fail = false;
    await page.getByRole('button', { name: 'Try again', exact: true }).click();
    await card('Fresh booking').waitFor();
    for (const theme of ['dark', 'light']) {
      await page.evaluate(value => document.documentElement.dataset.theme = value, theme);
      await page.waitForTimeout(400); // let colour transitions finish
      await page.screenshot({ path: `${screenshots}/week-${theme}-1440.png` });
    }
    await week.locator('section').first().getByRole('button').first().click();
    assert.equal(await page.getByRole('button', { name: 'Day', exact: true }).getAttribute('aria-pressed'), 'true');
    await page.getByRole('button', { name: 'Week', exact: true }).click();
    await week.waitFor();
    for (const width of [1280, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      const bounds = await page.evaluate(() => ({ document: document.documentElement.scrollWidth, width: innerWidth, main: document.querySelector('.studio-dashboard-main')?.scrollWidth, mainWidth: document.querySelector('.studio-dashboard-main')?.clientWidth }));
      assert.ok(bounds.document <= bounds.width + 1, `Document overflow at ${width}: ${JSON.stringify(bounds)}`);
      if (bounds.main) assert.ok(bounds.main <= bounds.mainWidth + 1, `Main overflow at ${width}`);
      await week.evaluate(element => { element.scrollLeft = element.scrollWidth; });
      assert.equal(await page.evaluate(() => scrollX), 0);
      await week.evaluate(element => { element.scrollLeft = 0; });
      if (width === 390) await page.screenshot({ path: `${screenshots}/week-light-390.png` });
    }
    const phone = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, timezoneId: 'Australia/Melbourne' });
    await setup(phone);
    const landscape = await phone.newPage();
    await landscape.clock.setFixedTime(new Date('2026-10-26T12:00:00+11:00'));
    await landscape.goto(`${base}/dashboard/schedule.html`, { waitUntil: 'networkidle' });
    await landscape.getByRole('combobox', { name: 'Calendar view', exact: true }).selectOption('week:artist');
    await landscape.getByRole('region', { name: 'Weekly schedule' }).waitFor();
    await landscape.getByRole('button', { name: 'Next week', exact: true }).click();
    await landscape.getByRole('button', { name: 'Previous week', exact: true }).click();
    await landscape.screenshot({ path: `${screenshots}/week-landscape-844.png` });
    // A phone's bookings never cover each other, and the week ends at the screen's edge.
    const same = (id, at, i) => entry(id, at, { artistId: `artist-${i % 3}`, artistName: artists[i % 3] });
    const crowded = [0, 1, 2, 3].map(i => same(`Crowd ${i}`, `2026-10-26T13:${['00', '10', '15', '20'][i]}:00+11:00`, i))
      .concat([same('Pair A', '2026-10-27T13:00:00+11:00', 0), same('Pair B', '2026-10-27T13:05:00+11:00', 1), same('Alone', '2026-10-28T13:00:00+11:00', 0), entry('Quick', '2026-10-28T15:00:00+11:00', { durationMins: 15 }), entry('After quick', '2026-10-28T15:15:00+11:00')]);
    for (const [width, height] of [[402, 820], [320, 640], [844, 390]]) {
      const small = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, timezoneId: 'Australia/Melbourne' });
      await setup(small);
      await small.route(/\/studio\/me\/schedule(\?|$)/, route => route.fulfill({ json: { entries: crowded } }));
      const p = await small.newPage();
      await p.clock.setFixedTime(new Date('2026-10-26T12:00:00+11:00'));
      await p.goto(`${base}/dashboard/schedule.html`, { waitUntil: 'networkidle' });
      if (width === 844) await p.getByRole('combobox', { name: 'Calendar view', exact: true }).selectOption('week:artist');
      else await p.getByRole('button', { name: 'Week', exact: true }).click();
      const view = p.getByRole('region', { name: 'Weekly schedule' });
      await view.locator('[data-booking-id="Pair A"]').waitFor();
      const layout = await view.evaluate(el => {
        const days = el.querySelector('section').parentElement;
        const bad = [];
        for (const day of el.querySelectorAll('section')) {
          const edge = day.getBoundingClientRect();
          const boxes = [...day.querySelectorAll('[data-booking-id], [aria-haspopup="dialog"]')].map(b => ({ name: b.dataset.bookingId || '+N', r: b.getBoundingClientRect() }));
          boxes.forEach((a, i) => {
            if (a.r.right > edge.right + 1) bad.push(`${a.name} past its day`);
            boxes.slice(i + 1).forEach(b => { if (a.r.left < b.r.right - 1 && b.r.left < a.r.right - 1 && a.r.top < b.r.bottom - 1 && b.r.top < a.r.bottom - 1) bad.push(`${a.name} over ${b.name}`); });
          });
        }
        const column = el.querySelector('section > div').getBoundingClientRect(), gutter = el.querySelector('[data-gutter] > div:last-child').getBoundingClientRect();
        return { bad, extra: el.scrollWidth - days.getBoundingClientRect().width, offset: column.top - gutter.top, opaque: getComputedStyle(el.querySelector('[data-booking-id]')).backgroundColor };
      });
      assert.deepEqual(layout.bad, [], `Bookings cover each other at ${width}`);
      assert.ok(layout.extra <= 1, `The week scrolls ${layout.extra}px past Sunday at ${width}`);
      assert.ok(Math.abs(layout.offset) <= 1, `Hours are ${layout.offset}px out of line at ${width}`);
      assert.match(layout.opaque, /^rgb\(|, 1\)$/, 'Lines must not show through a booking');
      const more = view.locator('[aria-haspopup="dialog"]');
      assert.equal(await more.count(), 1);
      await more.tap();
      const sheet = await p.getByRole('dialog', { name: 'All 4 bookings at this time' }).boundingBox();
      assert.ok(sheet.x >= 0 && sheet.x + sheet.width <= width && sheet.y >= 0 && sheet.y + sheet.height <= height, `The list must fit the screen at ${width}`);
      await p.getByRole('dialog', { name: 'All 4 bookings at this time' }).getByRole('button', { name: /Crowd 3/ }).tap();
      await p.getByRole('complementary', { name: /booking details/ }).waitFor();
      await small.close();
    }
    assert.deepEqual(errors, []);
    console.log('Week view passed: full schedules, overnight/after-hours bookings, artist filter, details, navigation, refresh/retry, themes and mobile layouts.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });

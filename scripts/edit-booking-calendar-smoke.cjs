// Edit booking: the new time is picked on the same week calendar as Offer times (it used to
// be bare date and time boxes). The artist and length come first; the calendar shades the
// artist's hours and draws their other bookings (this booking doesn't count against itself);
// the booking shows at its time; tapping a free spot moves it there and the date and time
// fields follow; a busy spot is refused; a date typed in shows its week; Save sends the new
// time. All requests mocked.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup, booking } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3019';
const shots = process.env.STUDIO_QA_OUTPUT;
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const local = d => `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
// A week ahead at 11am: always a future day, in a week of its own.
const day = new Date(); day.setDate(day.getDate() + 7); day.setHours(11, 0, 0, 0);
const dayIndex = (day.getDay() + 6) % 7; // Mon = 0
const upcoming = { ...booking, chosen_time: local(day), proposed_duration_minutes: 60, station_id: 'station-0', studio_id: 'test-studio' };

(async () => {
  const browser = await chromium.launch(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {});
  try {
    for (const width of [1280, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, isMobile: width < 800, hasTouch: width < 800 });
      await setup(context);
      const saved = [];
      await context.route(/\/studio\/me\/bookings\/booking-1$/, r => (r.request().method() === 'PATCH'
        ? (saved.push(r.request().postDataJSON()), r.fulfill({ json: { ...upcoming } }))
        : r.fulfill({ json: upcoming })));
      // Works 9–6 every day at this studio; booked elsewhere 2–3pm on the booking's day.
      await context.route(/\/artists\/[^/]+\/work-schedule(\?|$)/, r => r.fulfill({ json: {
        schedule: [0, 1, 2, 3, 4, 5, 6].map(d => ({ day_of_week: d, start_time: '09:00:00', end_time: '18:00:00' })), overrides: [],
      } }));
      const busyAsks = [];
      await context.route(/\/studio\/me\/artists\/[^/]+\/busy\?/, r => {
        busyAsks.push(new URL(r.request().url()).searchParams.get('exclude'));
        const two = new Date(day); two.setHours(14, 0, 0, 0);
        return r.fulfill({ json: { busy: [{ start: two.toISOString(), end: new Date(two.getTime() + 3600e3).toISOString(), here: true, booking_id: 'other', kind: 'booking' }] } });
      });
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(`${base}/dashboard/appointments?booking=booking-1`, { waitUntil: 'networkidle' });
      const panel = page.locator('.studio-booking-detail');
      await panel.getByRole('button', { name: 'Edit time, length, artist and station' }).click();
      const dialog = page.getByRole('dialog', { name: 'Edit booking' });
      const week = dialog.getByRole('region', { name: 'Week view' });
      await week.waitFor();
      // Artist and length first, the calendar, then the date and time.
      const y = async locator => (await locator.boundingBox()).y;
      assert.ok(await y(dialog.getByLabel('Artist')) < await y(week), 'The artist is above the calendar');
      assert.ok(await y(week) < await y(dialog.getByLabel('Date')), 'The date fields are under the calendar');
      assert.ok(busyAsks.includes('booking-1'), 'This booking doesn’t count as busy against itself');
      const column = week.locator('div[aria-hidden="true"]').nth(dayIndex);
      await column.locator('span[title^="Booked 2pm"]').waitFor();
      await week.locator('button[title^="New time: 11am"]').waitFor();
      await week.getByText('New time', { exact: true }).waitFor();
      await week.getByText(/Tap a free spot to move it there\./).waitFor();
      // A busy time is refused; a free one moves the booking (the grid starts at 9am, 14px a half hour).
      await column.click({ position: { x: 8, y: 10 * 14 + 4 } }); // 2pm
      await week.getByRole('status').filter({ hasText: /is busy then/ }).waitFor();
      assert.equal(await dialog.getByLabel('Start time').inputValue(), '11:00', 'A busy time is not taken');
      await column.click({ position: { x: 8, y: 12 * 14 + 4 } }); // 3pm
      assert.equal(await dialog.getByLabel('Start time').inputValue(), '15:00');
      assert.equal(await dialog.getByLabel('Date').inputValue(), ymd(day));
      await week.locator('button[title^="New time: 3pm"]').waitFor();
      if (shots) await page.screenshot({ path: `${shots}/edit-booking-calendar-${width}.png` });
      // A date typed in shows its week.
      const later = new Date(day); later.setDate(later.getDate() + 14);
      await dialog.getByLabel('Date').fill(ymd(later));
      await week.locator('button[title^="New time: 3pm"]').waitFor();
      assert.ok((await week.textContent()).includes(`${later.getDate()}`), 'The typed date’s week is shown');
      await dialog.getByLabel('Date').fill(ymd(day));
      await dialog.getByRole('button', { name: 'Save changes' }).click();
      await dialog.waitFor({ state: 'hidden' });
      const three = new Date(day); three.setHours(15, 0, 0, 0);
      assert.equal(saved.length, 1);
      assert.equal(new Date(saved[0].chosen_time).getTime(), three.getTime(), 'Saved at the tapped time');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no sideways scroll');
      assert.deepEqual(errors, []);
      console.log(`PASS edit booking calendar ${width}px`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });

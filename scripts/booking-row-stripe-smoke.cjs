// A booking row's coloured stripe on the left (its status) keeps its colour when the row
// is selected and let go. The row's edge used to change with borderColor, which also
// repainted the stripe in the edge's grey the first time the row was clicked.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3061';

const now = Date.now();
const iso = ms => new Date(ms).toISOString();
const bookings = [
  { id: 'r1', requester_name: 'Noah Patel', requester_email: 'noah@example.test', status: 'requires_confirmation', source: 'booking_page', artist_id: 'artist-1', artist_name: 'Jamie Lee',
    chosen_time: iso(now + 3 * 86400e3), proposed_duration_minutes: 120, estimated_quote: 450, created_at: iso(now - 86400e3) },
  { id: 'r2', requester_name: 'Isla Grant', requester_email: 'isla@example.test', status: 'confirmed', source: 'studio', artist_id: 'artist-1', artist_name: 'Jamie Lee',
    chosen_time: iso(now + 4 * 86400e3), proposed_duration_minutes: 60, estimated_quote: 200, created_at: iso(now - 86400e3) },
];

(async () => {
  const browser = await chromium.launch(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {});
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await setup(context);
    await context.route(/\/studio\/me\/bookings(\?|$)/, r => r.fulfill({ json: { bookings } }));
    for (const b of bookings) await context.route(new RegExp(`/studio/me/bookings/${b.id}$`), r => r.fulfill({ json: b }));
    const page = await context.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${base}/dashboard/appointments`, { waitUntil: 'networkidle' });

    const row = page.locator('.studio-booking-row[data-booking-id="r1"]');
    await row.waitFor();
    const edges = () => row.evaluate(el => {
      const cs = getComputedStyle(el);
      return { left: cs.borderLeftColor, top: cs.borderTopColor, width: cs.borderLeftWidth };
    });
    const before = await edges();
    assert.equal(before.width, '4px');
    assert.notEqual(before.left, before.top, 'the stripe has the status colour, not the edge colour');

    await row.click();
    await page.waitForTimeout(400); // the edge's colour change is animated
    const selected = await edges();
    assert.equal(selected.left, before.left, 'selected: the stripe keeps its colour');

    // Let go of it: close the booking.
    await page.getByRole('button', { name: 'Close booking details' }).first().click();
    await page.waitForTimeout(400);
    const after = await edges();
    assert.equal(after.left, before.left, 'let go: the stripe keeps its colour');
    assert.deepEqual(errors, []);
    console.log('booking row stripe ok: keeps the status colour when selected and let go');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });

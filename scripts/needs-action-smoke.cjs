// The Needs action page: sessions over 30 days old can be cleared in one go as "didn't
// happen" (a no-show with nothing paid), leaving out any the studio unticks. Nothing real is called.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup, booking } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3036';
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 950 } });
    await setup(context);
    await context.addInitScript(() => { const get = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return String(k).startsWith('vanta-payments-prompt-snooze') ? String(Date.now() + 9e9) : get.call(this, k); }; });
    const ago = d => new Date(Date.now() - d * 86400000).toISOString();
    const s = (id, name, days) => ({ ...booking, id, requester_name: name, status: 'confirmed', source: 'studio', deposit_required: false, chosen_time: ago(days), proposed_duration_minutes: 60 });
    let bookings = [s('old1', 'Olive Old', 86), s('old2', 'Oscar Older', 49), s('new1', 'Nina New', 2)];
    const recorded = [];
    await context.route('**/studio/me/dashboard-attention', r => r.fulfill({ json: { bookings, open_walkins: [], deposit_claims: {}, pending_artists: [], pending_reimbursements: [] } }));
    await context.route('**/studio/me/bookings/*/outcome', r => {
      const id = r.request().url().split('/').at(-2);
      recorded.push([id, JSON.parse(r.request().postData()).outcome]);
      bookings = bookings.filter(b => b.id !== id);
      return r.fulfill({ json: { outcome: 'no_show' } });
    });
    const page = await context.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${base}/dashboard/needs-action`, { waitUntil: 'networkidle' });
    await page.getByText('2 sessions are over 30 days old').waitFor();
    // Oldest first.
    assert.deepEqual((await page.locator('main li').allInnerTexts()).map(t => t.split('\n')[0]), ['Olive Old', 'Oscar Older', 'Nina New']);
    await page.getByRole('button', { name: 'Clear old sessions' }).click();
    const dialog = page.getByRole('dialog', { name: 'Clear old sessions' });
    assert.equal(await dialog.getByRole('checkbox').count(), 2, 'only the old ones');
    await dialog.getByRole('checkbox', { name: /Oscar Older/ }).uncheck();
    if (process.env.STUDIO_QA_OUTPUT) await page.screenshot({ path: `${process.env.STUDIO_QA_OUTPUT}/clear-old-sessions.png` });
    await dialog.getByRole('button', { name: 'Mark 1 as didn’t happen' }).click();
    await dialog.waitFor({ state: 'detached' });
    assert.deepEqual(recorded, [['old1', 'no_show']]);
    await page.getByText('One session is over 30 days old').waitFor();
    assert.equal(await page.locator('main li', { hasText: 'Olive Old' }).count(), 0);
    assert.deepEqual(errors, []);
    await context.close();
    console.log('PASS needs action: clear old sessions');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });

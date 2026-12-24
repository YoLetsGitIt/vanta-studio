// A tab left open across a deploy offers a reload: same build, nothing; a new build in
// /version.json, "Studio has been updated" with Reload when the tab is looked at again.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3019';
const { build } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'out', 'version.json'), 'utf8'));

(async () => {
  const browser = await chromium.launch(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {});
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await setup(context);
    let live = build;
    await context.route(/\/version\.json/, r => r.fulfill({ json: { build: live } }));
    const page = await context.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${base}/dashboard/needs-action`, { waitUntil: 'networkidle' });
    const notice = page.getByRole('status').filter({ hasText: 'Studio has been updated' });
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForTimeout(500);
    assert.equal(await notice.count(), 0, 'Same build: no notice');
    live = 'newer-build';
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await notice.waitFor();
    await notice.getByRole('button', { name: 'Later' }).click();
    assert.equal(await notice.count(), 0, 'Later hides it');
    assert.deepEqual(errors, []);
    console.log('PASS update notice');
    await context.close();
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });

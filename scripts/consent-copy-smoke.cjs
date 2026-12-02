// Settings → Consent form: "Email signed forms to the studio" turns on and off, takes its
// own address or uses the account email, and shows the server's error for a bad one.
// Remote services are mocked.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3029';
const shots = process.env.STUDIO_QA_OUTPUT;
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE });
  try {
    for (const [width, height, theme] of [[1280, 900, 'light'], [390, 844, 'dark']]) {
      const context = await browser.newContext({ viewport: { width, height }, isMobile: width < 500, hasTouch: width < 500, colorScheme: theme });
      await setup(context);
      let setting = { enabled: false, email: '', account_email: 'owner@studio.test' };
      const puts = [];
      await context.route(/\/studio\/me\/consent-copy$/, route => {
        if (route.request().method() === 'PUT') {
          const body = route.request().postDataJSON();
          puts.push(body);
          if (body.email && !body.email.includes('@')) return route.fulfill({ status: 400, json: { error: 'Enter a valid email address' } });
          setting = { ...setting, enabled: body.enabled, email: (body.email || '').toLowerCase() };
        }
        return route.fulfill({ json: setting });
      });
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(`${base}/dashboard/settings?tab=consent`, { waitUntil: 'networkidle' });
      const toggle = page.getByRole('switch', { name: 'Email signed forms to the studio' });
      await toggle.waitFor();
      assert.equal(await toggle.getAttribute('aria-checked'), 'false');
      assert.equal(await page.getByLabel('Send to').count(), 0, 'no address field while off');
      await toggle.click();
      await page.waitForFunction(() => document.querySelector('[role="switch"][aria-labelledby="consent-copy-title"]')?.getAttribute('aria-checked') === 'true');
      assert.deepEqual(puts.at(-1), { enabled: true, email: '' });
      const field = page.getByLabel('Send to');
      assert.equal(await field.getAttribute('placeholder'), 'owner@studio.test');
      await page.getByText(/Forms go to owner@studio\.test, your account email/).waitFor();
      if (shots) await page.locator('section[aria-labelledby="consent-copy-title"]').screenshot({ path: `${shots}/consent-copy-${width}-${theme}.png` });
      // A bad address: the server's message shows and nothing changes.
      await field.fill('front desk');
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await page.getByRole('alert').filter({ hasText: 'Enter a valid email address' }).waitFor();
      await field.fill('Desk@Studio.test');
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await page.getByText(/Forms go to desk@studio\.test\./).waitFor();
      assert.deepEqual(puts.at(-1), { enabled: true, email: 'Desk@Studio.test' });
      assert.equal(await page.getByRole('button', { name: 'Save', exact: true }).count(), 0, 'saved: no Save button');
      // Off keeps the address for next time.
      await toggle.click();
      await page.waitForFunction(() => document.querySelector('[role="switch"][aria-labelledby="consent-copy-title"]')?.getAttribute('aria-checked') === 'false');
      assert.deepEqual(puts.at(-1), { enabled: false, email: 'desk@studio.test' });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(overflow <= 1, `page wider than the screen at ${width}: ${overflow}`);
      assert.deepEqual(errors, []);
      console.log(`PASS consent copy setting ${width}px ${theme}`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });

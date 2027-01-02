// Guided setup without trips to Settings: the first question lists Google Forms, and its
// filled button is Continue (skipping is the quiet one); "Where are you?" takes the address
// and logo right there and saves the address; the Bookings step sets who confirms and the
// booking types in place, and only the consent form builder still opens Settings. Choosing
// Google Forms says how to download its responses. All requests mocked.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3019';
const shots = process.env.STUDIO_QA_OUTPUT;

(async () => {
  const browser = await chromium.launch(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {});
  try {
    for (const width of [1280, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, isMobile: width < 800, hasTouch: width < 800 });
      await setup(context);
      const profiles = [];
      await context.route(/\/studio\/me$/, r => r.fulfill({ json: { status: 'approved', studio_id: 'test-studio', studio: { name: 'Northside Tattoo Studio', addressString: '', timezone: 'Australia/Melbourne', subscription_status: 'active' } } }));
      await context.route(/\/studio\/me\/profile$/, r => { profiles.push(r.request().postDataJSON()); return r.fulfill({ json: { ok: true } }); });
      await context.route(/\/studio\/me\/onboarding$/, r => r.fulfill({ json: { steps: {}, detected: {}, facts: { consent_forms: 0, appointment_types: 0, approved_artists: 1 } } }));
      await context.route(/\/studio\/me\/booking-management$/, r => r.fulfill({ json: { mode: 'studio' } }));
      await context.route(/\/studio\/me\/appointment-types(\?|$)/, r => r.fulfill({ json: { types: [], studio_sets_for: [] } }));
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));

      // The first question: Continue is the filled button, off until something is chosen.
      await page.goto(`${base}/dashboard/setup/start`, { waitUntil: 'networkidle' });
      const question = page.getByRole('group', { name: 'Are you moving from another booking system?' });
      await question.getByRole('radio', { name: 'Google Forms' }).waitFor();
      const next = page.getByRole('button', { name: 'Continue', exact: true });
      assert.equal(await next.isDisabled(), true, 'Continue waits for a choice');
      assert.match(await next.getAttribute('class'), /^studio-button$/, 'Continue is the filled button');
      assert.match(await page.getByRole('button', { name: 'Skip this question' }).getAttribute('class'), /studio-button--ghost/, 'Skipping is the quiet button');
      await question.getByRole('radio', { name: 'Google Forms' }).check();
      assert.equal(await page.getByRole('button', { name: 'Skip this question' }).count(), 0);
      await next.click();
      await page.getByText(/In Google Forms, open Responses/).waitFor();

      // Where are you: the address is entered and saved here, with the logo beside it.
      await page.goto(`${base}/dashboard/setup/start?step=details`, { waitUntil: 'networkidle' });
      await page.getByRole('heading', { name: 'Where are you?' }).waitFor();
      assert.equal(await page.locator('[class*="stepBody"] a[href^="/dashboard/settings"]').count(), 0, 'No trip to Settings');
      await page.getByLabel('Studio address').fill('12 Smith Street, Fitzroy VIC 3065');
      await page.getByRole('button', { name: 'Upload logo' }).waitFor();
      if (shots) await page.screenshot({ path: `${shots}/guided-setup-details-${width}.png` });
      await page.getByRole('button', { name: 'Save and continue' }).click();
      await page.getByRole('heading', { name: 'When are you open?' }).waitFor();
      assert.deepEqual(profiles, [{ name: 'Northside Tattoo Studio', address: '12 Smith Street, Fitzroy VIC 3065' }]);

      // Bookings: who confirms and the booking types are right here; only the consent form opens Settings.
      await page.goto(`${base}/dashboard/setup/start?step=bookings`, { waitUntil: 'networkidle' });
      await page.getByRole('heading', { name: 'Who confirms booking times' }).waitFor();
      await page.getByRole('heading', { name: 'Booking types', exact: true }).waitFor();
      await page.getByRole('radio', { name: /studio/i }).first().waitFor();
      const settingsLinks = await page.locator('[class*="stepBody"] a[href^="/dashboard/settings"]').evaluateAll(links => links.map(a => a.getAttribute('href')));
      assert.deepEqual(settingsLinks, ['/dashboard/settings?tab=consent'], 'One trip: the consent form');
      if (shots) await page.screenshot({ path: `${shots}/guided-setup-bookings-${width}.png`, fullPage: true });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no sideways scroll');
      assert.deepEqual(errors, []);
      console.log(`PASS guided setup ${width}px`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });

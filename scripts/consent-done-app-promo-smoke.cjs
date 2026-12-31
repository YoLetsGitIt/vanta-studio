// After a client signs the studio's consent form (the studio's QR code), the done screen
// shows the Vanta app promo, the same card clients see after booking on the website.
// All requests mocked; the submit is answered locally.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3029';
const template = { id: 'local-form', name: 'Consent for studio services', requires_signature: false, requires_minor_guardian: false, fields: [{ id: 'details', type: 'text', label: 'Additional details', required: false }] };

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE || undefined });
  try {
    for (const android of [false, true]) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
        userAgent: android ? 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36' : undefined });
      let submitted = null;
      await context.route('**/*', route => {
        const req = route.request(), url = new URL(req.url());
        if (url.origin === new URL(base).origin) return route.continue();
        if (req.method() === 'POST' && url.pathname === '/studios/local/consent') { submitted = req.postDataJSON(); return route.fulfill({ json: { ok: true } }); }
        let json = {};
        if (url.pathname.endsWith('/public')) json = { name: 'Northside Tattoo Studio' };
        if (url.pathname.endsWith('/consent-templates')) json = { templates: [template] };
        if (url.pathname === '/auth/v1/user') json = { id: '22222222-2222-4222-8222-222222222222', email: 'local@example.test' };
        if (url.pathname === '/auth/users/me') json = { name: 'Local Client', phone: '+61412345678', date_of_birth: '1990-01-01' };
        return route.fulfill({ json });
      });
      await context.addInitScript(() => {
        localStorage.setItem('vanta-client-auth', JSON.stringify({ access_token: 'local-test-token', refresh_token: 'r', expires_at: 2000000000, user: { id: '22222222-2222-4222-8222-222222222222', email: 'local@example.test', user_metadata: { full_name: 'Local Client' } } }));
      });
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(`${base}/consent?s=local`, { waitUntil: 'networkidle' });
      const submit = page.getByRole('button', { name: 'Submit consent', exact: true });
      await submit.waitFor();
      const name = page.getByLabel(/full name|your name/i).first();
      if (await name.count() && !(await name.inputValue())) await name.fill('Local Client');
      // Date of birth: day, month, year dropdowns.
      const selects = page.locator('select');
      await selects.nth(0).selectOption({ index: 1 });
      await selects.nth(1).selectOption({ index: 1 });
      await selects.nth(2).selectOption('1990');
      await page.getByLabel(/I have read and agreed/).check();
      await submit.click();
      await page.getByRole('heading', { name: 'Consent recorded' }).waitFor();
      assert.ok(submitted, 'the form was submitted');
      // Signed out of this device once it's sent (the next person at the desk starts fresh);
      // the done screen stays.
      await page.waitForFunction(() => !localStorage.getItem('vanta-client-auth'));
      await page.getByRole('heading', { name: 'Consent recorded' }).waitFor();
      const link = page.getByRole('link', { name: android ? 'Join the Android beta' : 'Download on the App Store' });
      await link.waitFor();
      assert.match(await link.getAttribute('href'), android ? /play\.google\.com/ : /apps\.apple\.com/);
      await page.getByText('Browse tattoos and book seamlessly on the Vanta app').waitFor();
      assert.equal(await page.getByText(/You can close this page/).count(), 0);
      if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/consent-done-${android ? 'android' : 'iphone'}.png` });
      assert.deepEqual(errors, []);
      console.log(`PASS consent done shows the app (${android ? 'Android' : 'iPhone'})`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });

// Opening a signed consent form shows the whole form as it was signed: headings, the
// form's own text, every question in order (unanswered ones say so), the agreement, the
// signature and the signing record — not only the answers. The form as signed wins over
// a later edit of the template. All requests mocked.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3019';
const email = 'kirra@example.test';
// Today's template was edited after signing; the viewer must show the signed copy.
const template = { id: 'tmpl-1', name: 'Tattoo consent', updated_at: '2026-12-01T00:00:00Z', fields: [{ id: 'f_heart', type: 'yesno', label: 'EDITED LATER' }] };
const formFields = [
  { id: 'h1', type: 'heading', label: 'Health' },
  { id: 'p1', type: 'paragraph', label: 'Please answer honestly. Some conditions affect healing.' },
  { id: 'f_heart', type: 'yesno', label: 'Do you have a heart condition?' },
  { id: 'f_notes', type: 'text', label: 'Anything else we should know?' },
  { id: 'h2', type: 'heading', label: 'Aftercare' },
  { id: 'p2', type: 'paragraph', label: 'Keep it clean and out of the sun for two weeks.' },
  { id: 'f_ok', type: 'checkbox', label: 'I understand the aftercare instructions' },
];
const sub = { id: 'sub-1', template_id: 'tmpl-1', template_name: 'Tattoo consent', signer_name: 'Kirra MacQueen', submitted_at: '2026-12-03T09:30:00Z',
  answers: { f_heart: 'No', f_ok: 'true', __agreed__: 'true' }, form_fields: formFields,
  esign_statement: 'By signing I agree that my electronic signature is legally binding.',
  client_signature_url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=' };
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE || undefined });
  try {
    for (const width of [390, 1440]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, isMobile: width < 800, hasTouch: width < 800 });
      await setup(context);
      await context.route('**/studio/me/consent-templates', route => route.fulfill({ json: { templates: [template] } }));
      await context.route('**/studio/me/clients/consent-submissions?**', route => {
        const url = new URL(route.request().url());
        if (url.searchParams.get('emails')) return route.fulfill({ json: { submissions: [{ ...sub, client_email: email }] } });
        return route.fulfill({ json: { submissions: [sub] } });
      });
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(base + '/dashboard/clients?client=client-1', { waitUntil: 'networkidle' });
      const panel = page.locator('#client-detail');
      await panel.waitFor();
      await panel.getByRole('button', { name: /Tattoo consent/ }).first().click();
      const dialog = page.getByRole('dialog').last();
      await dialog.getByText('Do you have a heart condition?', { exact: true }).waitFor();
      const text = await dialog.locator('.studio-consent-form').innerText();
      const order = ['Health', 'Please answer honestly', 'Do you have a heart condition?', 'No', 'Anything else we should know?', 'Not answered',
        'Aftercare', 'Keep it clean', 'I understand the aftercare instructions', 'Yes', 'I have read and agreed to the above.'];
      let at = 0;
      for (const piece of order) { const i = text.indexOf(piece, at); assert.ok(i >= 0, `"${piece}" in order in:\n${text}`); at = i + piece.length; }
      assert.equal(await dialog.getByText('EDITED LATER').count(), 0, 'the form as signed, not today\'s template');
      await dialog.getByRole('img', { name: 'Client signature' }).waitFor();
      await dialog.getByText('Signing record').waitFor();
      await dialog.getByText(/electronic signature is legally binding/).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'No sideways scroll');
      assert.deepEqual(errors, []);
      if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/consent-whole-${width}.png` });
      console.log(`PASS whole consent form at ${width}px`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });

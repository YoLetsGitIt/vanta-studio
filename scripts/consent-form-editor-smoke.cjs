// Settings → Consent form is edited in place: type into the form itself, + adds a piece
// where it's pressed, the selected piece's toolbar sets Required / expected answer, moves,
// duplicates and deletes, the grip drags, and Save sends the fields in the new order.
// Remote services are mocked.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3029';
const shots = process.env.STUDIO_QA_OUTPUT;

const template = () => ({
  id: 'tpl-1', name: 'Tattoo consent', requires_signature: true, requires_minor_guardian: false, ask_address: '',
  fields: [
    { id: 'h1', type: 'heading', label: 'Your health', required: false },
    { id: 'p1', type: 'paragraph', label: 'Please answer honestly.', required: false },
    { id: 'c1', type: 'checkbox', label: 'I am over 18', required: true },
  ],
});

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE });
  try {
    for (const [width, height, theme] of [[1440, 900, "light"], [390, 844, "dark"]]) {
      const phone = width < 500;
      const context = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, colorScheme: theme });
      await setup(context);
      let saved = template();
      const patches = [];
      await context.route(/\/studio\/me\/consent-templates(\/tpl-1)?$/, route => {
        const method = route.request().method();
        if (method === 'PATCH') {
          const body = route.request().postDataJSON();
          patches.push(body);
          saved = { ...saved, ...body };
          return route.fulfill({ json: saved });
        }
        return route.fulfill({ json: { templates: [saved] } });
      });
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(`${base}/dashboard/settings?tab=consent`, { waitUntil: 'networkidle' });
      if (phone) {
        // The builder is computer-only: phones are told to open it on a computer.
        await page.getByText(/Open Vanta Studio on a computer to use it/).first().waitFor();
        assert.equal(await page.getByRole('region', { name: 'Consent form editor' }).count(), 0);
        console.log(`PASS consent form editor ${width}px ${theme}: computer-only note on phones`);
        await context.close();
        continue;
      }
      const editor = page.getByRole('region', { name: 'Consent form editor' });
      const title = editor.getByRole('textbox', { name: 'Form name' });
      await title.waitFor();
      assert.equal(await title.inputValue(), 'Tattoo consent');
      assert.equal(await editor.getByRole('textbox', { name: 'Paragraph 2' }).inputValue(), 'Please answer honestly.');
      assert.equal(await editor.getByRole('toolbar').count(), 0, 'nothing selected at first');

      // Type straight into the form.
      await title.fill('Tattoo consent form');
      const para = editor.getByRole('textbox', { name: 'Paragraph 2' });
      await para.click();
      await editor.getByRole('toolbar', { name: 'Paragraph 2 options' }).waitFor();
      await para.fill('Please answer every question honestly.');

      // + right after the selected paragraph adds a Yes / No question there, ready to type.
      await editor.getByRole('button', { name: 'Add here (position 3)' }).click();
      const menu = editor.getByRole('group', { name: 'Add to the form' });
      await menu.getByRole('button', { name: /Yes \/ No/ }).click();
      const q = editor.getByRole('textbox', { name: 'Question 3' });
      await q.waitFor();
      assert.ok(await q.evaluate(el => el === document.activeElement), 'new question has the cursor');
      await page.keyboard.type('Are you pregnant?');
      const tools = editor.getByRole('toolbar', { name: 'Yes / No 3 options' });
      await tools.getByRole('switch', { name: 'Required' }).click();
      await editor.getByRole('radiogroup', { name: 'Question 3 expected answer' }).getByRole('radio', { name: 'No' }).click();
      await editor.getByText('Answering Yes flags the booking.').waitFor();
      if (shots) await editor.screenshot({ path: `${shots}/consent-editor-${width}-${theme}.png` });

      // Duplicate, then delete the copy.
      await tools.getByRole('button', { name: 'Duplicate' }).click();
      assert.equal(await editor.getByRole('textbox', { name: 'Question 4' }).inputValue(), 'Are you pregnant?');
      await editor.getByRole('toolbar', { name: 'Yes / No 4 options' }).getByRole('button', { name: 'Delete' }).click();
      assert.equal(await editor.getByRole('textbox', { name: 'Question 4' }).count(), 0);

      // Add at the end: a short answer.
      await editor.getByRole('button', { name: 'Add to the form' }).click();
      await menu.getByRole('button', { name: /Short answer/ }).click();
      await page.keyboard.type('Medications');

      // No arrow buttons; the drag handle sits with the actions and also moves with the arrow keys.
      const tools5 = editor.getByRole('toolbar', { name: 'Short answer 5 options' });
      assert.equal(await tools5.getByRole('button', { name: /^Move (up|down)$/ }).count(), 0, 'no move arrows');
      const names = await tools5.getByRole('button').evaluateAll(bs => bs.map(b => b.getAttribute('aria-label') || b.textContent.trim()));
      assert.deepEqual(names.slice(-3), ['Drag to move Short answer 5', 'Duplicate', 'Delete'], 'handle sits before Duplicate and Delete');
      assert.equal((await tools5.getByRole('button', { name: 'Drag to move Short answer 5' }).innerText()).trim(), 'Move', 'the handle is labelled');
      await tools5.getByRole('button', { name: 'Drag to move Short answer 5' }).press('ArrowUp');

      // Drag the tick box (now 5th) to the very top by its grip.
      await editor.getByRole('textbox', { name: 'Tick box 5' }).click();
      const grip = editor.getByRole('button', { name: 'Drag to move Tick box 5' });
      const g = await grip.boundingBox();
      const top = await editor.getByRole('textbox', { name: 'Heading 1' }).boundingBox();
      await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
      await page.mouse.down();
      for (let i = 1; i <= 12; i++) await page.mouse.move(g.x + g.width / 2, g.y + (top.y - 6 - g.y) * i / 12);
      await page.mouse.up();
      assert.equal(await editor.getByRole('textbox', { name: 'Tick box 1' }).inputValue(), 'I am over 18', 'tick box dragged to the top');

      // Signature off, then save.
      await editor.getByRole('switch', { name: 'Ask for a signature' }).click();
      await page.getByRole('status').filter({ hasText: 'Unsaved' }).waitFor();
      if (shots) { await page.waitForTimeout(300); await page.screenshot({ path: `${shots}/consent-savebar-${width}-${theme}.png` }); }
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await page.getByText('All changes saved').waitFor();
      const body = patches.at(-1);
      assert.equal(body.name, 'Tattoo consent form');
      assert.equal(body.requires_signature, false);
      assert.deepEqual(body.fields.map(f => [f.type, f.label, !!f.required, f.expected ?? '']), [
        ['checkbox', 'I am over 18', true, ''],
        ['heading', 'Your health', false, ''],
        ['paragraph', 'Please answer every question honestly.', false, ''],
        ['yesno', 'Are you pregnant?', true, 'no'],
        ['text', 'Medications', false, ''],
      ]);

      assert.equal(await page.getByRole('button', { name: 'Save', exact: true }).count(), 0, 'saved: no Save button');

      // Press and hold on a heading, then drag: its whole section moves (heading + 3 under it).
      const heading = editor.getByRole('textbox', { name: 'Heading 2' });
      await editor.getByRole('textbox', { name: 'Tick box 1' }).scrollIntoViewIfNeeded();
      await page.waitForTimeout(200);
      const h = await heading.boundingBox();
      const first = await editor.getByRole('textbox', { name: 'Tick box 1' }).boundingBox();
      const x = h.x + 20, y = h.y + h.height / 2, endY = first.y - 8;
      // A finger on phones (the page must not scroll), the mouse on desktop.
      const cdp = phone ? await context.newCDPSession(page) : null;
      const press = async () => phone ? cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }) : (await page.mouse.move(x, y), page.mouse.down());
      const moveTo = async py => phone ? cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: py }] }) : page.mouse.move(x, py);
      const lift = async () => phone ? cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) : page.mouse.up();
      await press();
      await page.waitForTimeout(500);
      await page.locator('[class*="ghost"]').filter({ hasText: 'Your health + 3 more' }).waitFor();
      for (let i = 1; i <= 10; i++) { await moveTo(y + (endY - y) * i / 10); await page.waitForTimeout(20); }
      await lift();
      assert.equal(await editor.getByRole('textbox', { name: 'Heading 1' }).inputValue(), 'Your health');
      assert.equal(await editor.getByRole('textbox', { name: 'Tick box 5' }).inputValue(), 'I am over 18');
      // A quick click still just edits.
      await editor.getByRole('textbox', { name: 'Paragraph 2' }).click();
      await editor.getByRole('toolbar', { name: 'Paragraph 2 options' }).waitFor();
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await page.getByText('All changes saved').waitFor();
      assert.deepEqual(patches.at(-1).fields.map(f => f.type), ['heading', 'paragraph', 'yesno', 'text', 'checkbox']);

      // Escape puts the form back to reading.
      await editor.getByRole('textbox', { name: 'Heading 1' }).click();
      await page.keyboard.press('Escape');
      assert.equal(await editor.getByRole('toolbar').count(), 0);

      if (phone) {
        // Toolbar buttons are big enough to tap.
        await editor.getByRole('textbox', { name: 'Heading 1' }).click();
        const small = await editor.getByRole('toolbar').locator('button').evaluateAll(bs => bs.map(b => b.getBoundingClientRect()).filter(r => r.height < 43).length);
        assert.equal(small, 0, 'toolbar buttons are at least 44px');
      }
      // Accept clients under 18: off at first; on, the parent's part shows at the end of the
      // same form, and a question added with "For minors only" is marked and saved as such.
      const minors = page.getByRole('switch', { name: 'Accept clients under 18' });
      assert.equal(await minors.getAttribute('aria-checked'), 'false');
      assert.equal(await editor.getByRole('group', { name: 'Parent or guardian part' }).count(), 0);
      await minors.click();
      await editor.getByRole('group', { name: 'Parent or guardian part' }).waitFor();
      await editor.getByRole('button', { name: 'Add to the form' }).last().click();
      const menu2 = editor.getByRole('group', { name: 'Add to the form' });
      await menu2.getByRole('switch', { name: 'For minors only' }).click();
      await menu2.getByRole('button', { name: /Short answer/ }).click();
      const kidQ = editor.getByRole('textbox', { name: 'Question 6' });
      await kidQ.fill('Which school do you go to?');
      await editor.getByText('Under 18 only', { exact: true }).first().waitFor();
      if (shots) { await page.waitForTimeout(300); await editor.screenshot({ path: `${shots}/minors-${width}-${theme}.png` }); }
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await page.getByText('All changes saved').waitFor();
      const saved2 = patches.at(-1);
      assert.equal(saved2.requires_minor_guardian, true);
      assert.deepEqual(saved2.guardian_fields, []);
      const kid = saved2.fields.find(f => f.label === 'Which school do you go to?');
      assert.ok(kid && kid.minors_only === true && kid.type === 'text', `minors-only question saved: ${JSON.stringify(kid)}`);
      assert.equal(saved2.fields.filter(f => f.minors_only).length, 1, 'only that question is minors-only');

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(overflow <= 1, `page wider than the screen at ${width}: ${overflow}`);
      assert.deepEqual(errors, []);
      console.log(`PASS consent form editor ${width}px ${theme}`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });

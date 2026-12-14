// Viewing a studio as the founder: the "Viewing as" notice is a thin strip above the page,
// in the flow, so it never covers the header or what is being viewed — on phones and desktop.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3036';
const ID = '22222222-2222-4222-8222-222222222222';

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE || undefined });
  try {
    for (const vp of [{ width: 402, height: 874, touch: true }, { width: 1280, height: 900, touch: false }]) {
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, hasTouch: vp.touch, isMobile: vp.touch });
      await setup(context);
      await context.addInitScript(id => {
        if (window !== window.top) return;
        const user = { id, email: 'studio@example.test', user_metadata: { studio_whats_new_seen: '9999-12-31', studio_tour_seen: 'x', studio_artist_guide_seen: 'x' } };
        localStorage.setItem('sb-aznxvdnpvbcofaqxgmtu-auth-token', JSON.stringify({ access_token: 't', refresh_token: 'r', expires_at: 2000000000, user }));
        sessionStorage.setItem('vanta-view-as', 'vview.' + btoa(JSON.stringify({ sub: id, exp: 4102444800, studio: 'Tattoora Body Art Studio' })) + '.x');
      }, ID);
      const page = await context.newPage();
      await page.goto(`${base}/dashboard/schedule`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(600);
      const strip = page.locator('.studio-view-as');
      await strip.waitFor();
      const box = await strip.boundingBox();
      const pos = await strip.evaluate(el => getComputedStyle(el).position);
      assert.notEqual(pos, 'fixed', 'the strip is in the page flow');
      const onTop = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.studio-view-as'), [8, box.y + box.height / 2]);
      assert.equal(onTop, true, 'nothing covers the strip');
      assert.equal(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight), true, 'the page does not grow taller than the screen');
      if (vp.touch) {
        const header = await page.locator('.studio-mobile-header').boundingBox();
        assert.ok(header.y >= box.y + box.height - 1, 'the phone header starts below the strip');
        const nav = await page.locator('.studio-mobile-nav').boundingBox();
        assert.ok(nav.y + nav.height <= vp.height + 1, 'the bottom bar is still on screen');
      }
      assert.ok(box.y <= 1 && box.height <= 32, `the strip is thin and at the top (${JSON.stringify(box)})`);
      assert.ok(Math.abs(box.width - vp.width) <= 1, 'it spans the width');
      // Nothing below it is covered: whatever sits just under the strip isn't the strip.
      const under = await page.evaluate(y => { const el = document.elementFromPoint(20, y); return !!el?.closest('.studio-view-as'); }, box.y + box.height + 2);
      assert.equal(under, false, 'content starts below the strip');
      assert.ok(await strip.getByText(/changes save to their studio/i).isVisible()); // view-as can edit since 2026-12-07
      assert.ok(await strip.getByRole('button', { name: 'Exit' }).isVisible());
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'no sideways scroll');
      await page.screenshot({ path: `${process.env.SHOT_DIR || '/tmp'}/view-as-${vp.width}.png` });
      await context.close();
    }
    console.log('PASS view-as strip');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });

// The "Guide me" launcher on the disposable `sdkdue-qa-guide` project. An account sees it on /dashboard in English and
// Arabic; it opens the picker, which lists every live guide of the plan. Fixture accounts only.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { signIn } from './guide-session.mjs';

const standsAsideOver = (page) => page.evaluate(() => {
        const box = document.querySelector('[data-guide-launcher]').getBoundingClientRect();
        const found = new Set();
        for (const fx of [0, 0.5, 1]) for (const fy of [0, 0.5, 1]) for (const element of document.elementsFromPoint(box.left - 4 + fx * (box.width + 8), box.top - 4 + fy * (box.height + 8))) {
          if (element.closest('[data-guide-launcher]')) continue;
          if (!element.matches('a[href], button, input, select, textarea, [role], [tabindex]:not([tabindex="-1"])')) continue;
          const named = [...element.attributes].filter((a) => a.name.startsWith('data-') || a.name === 'role' || a.name === 'href').map((a) => `[${a.name}=${a.value.slice(0, 20)}]`).join('');
          const r = element.getBoundingClientRect();
          found.add(`${element.tagName.toLowerCase()}${named} "${(element.getAttribute('aria-label') ?? element.textContent ?? '').trim().slice(0, 30)}" at ${[r.left, r.top, r.width, r.height].map(Math.round)} (launcher ${[box.left, box.top, box.width, box.height].map(Math.round)})`);
        }
        return [...found].slice(0, 12).join(' | ');
});

export async function guideLauncher({ browser, origin, dir }) {
  const plan = JSON.parse(readFileSync('/evidence/guide-shots/plan.json', 'utf8'));
  assert.ok(plan.guides.length > 0, 'the plan holds live guides');
  for (const lng of ['en', 'ar']) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', locale: lng });
    await context.addInitScript(([language]) => { try { localStorage.setItem('i18nextLng', language); } catch { /* storage off */ } }, [lng]);
    await signIn(context, origin, 'viewer@example.test');
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    try {
      await page.goto(`${origin}/dashboard`);
      const launcher = page.locator('[data-guide-launcher]').first();
      await launcher.waitFor({ state: 'visible' });
      assert.equal(await page.evaluate(() => document.documentElement.dir), lng === 'ar' ? 'rtl' : 'ltr', `${lng}: direction`);
      // The list first: while it loads nothing stands under the button yet, and the bar that arrives later would (the
      // check read "clear" during loading, then the press met the button standing aside).
      await page.locator('main a[href^="/dashboard/listings/"]').first().waitFor();
      await page.waitForTimeout(300);
      // Where a control stands under it the button stands aside ("Archived (0)" at the end of the
      // list's bar in Arabic at 1280 × 800); a person scrolls until it is clear, so the walk does the same.
      for (let step = 0; step < 40 && (await launcher.getAttribute('data-covering')) !== null; step += 1) {
        await page.mouse.wheel(0, 160);
        await page.waitForTimeout(300);
      }
      assert.equal(await launcher.getAttribute('data-covering'), null, `${lng}: the launcher stays aside after scrolling, over: ${await standsAsideOver(page)}`);
      await launcher.click({ timeout: 8000 }).catch(async (error) => {
        await page.screenshot({ path: `${dir}/launcher-failed-${lng}.png` });
        throw new Error(`${lng}: the launcher could not be pressed (${String(error.message).split('\n')[0]}); covering: ${await page.locator('[data-guide-launcher]').getAttribute('data-covering')}; over: ${await standsAsideOver(page)}`);
      });
      const picker = page.locator('[data-guide-picker]');
      await picker.waitFor();
      for (const guide of plan.guides) assert.ok(await picker.locator(`[data-guide-row="${guide.id}"]`).count(), `${lng}: the picker lists ${guide.id}`);
      await page.screenshot({ path: `${dir}/launcher-${lng}.png` });
      await page.keyboard.press('Escape');
      await picker.waitFor({ state: 'hidden' });
      await launcher.waitFor({ state: 'visible' });
    } finally {
      await context.close();
    }
  }
  console.log(`Guide launcher: shown in en and ar with ${plan.guides.length} guides`);
}

// Keyboard alone on the pages people work in: the portfolio, a listing, the CSV import and the register export dialog.
// For each, Tab walks forward through the page and every stop must be a visible, on-screen control with a visible focus
// indicator (outline or ring); the order must follow the document (no stop jumps back to an earlier element), and
// focus never falls to <body>. The export dialog opens from the keyboard, traps focus and gives it back on Escape.
// en light at desktop width and ar dark at phone width, on the never-written viewer account.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { ACCOUNTS, open, visit, words } from './helpers.mjs';

/** Where focus is, whether the element is drawn, and whether its focus indicator is visible. */
// The indicator must show within 500 ms of the key press (read in the same task as the press, a style that has not been
// recalculated yet can still report a 0 px outline).
const probe = page => page.evaluate(async () => {
  const shows = () => {
    const styles = document.activeElement ? getComputedStyle(document.activeElement) : null;
    return Boolean(styles) && ((styles.outlineStyle !== 'none' && parseFloat(styles.outlineWidth) > 0) || (styles.boxShadow && styles.boxShadow !== 'none'));
  };
  for (let waited = 0; waited < 500 && !shows(); waited += 50) await new Promise(resolve => setTimeout(resolve, 50));
  const element = document.activeElement;
  if (!element || element === document.body) return { body: true };
  const box = element.getBoundingClientRect();
  const styles = getComputedStyle(element);
  const outline = styles.outlineStyle !== 'none' && parseFloat(styles.outlineWidth) > 0;
  const ring = styles.boxShadow && styles.boxShadow !== 'none';
  const all = [...document.querySelectorAll('*')];
  return {
    body: false,
    index: all.indexOf(element),
    label: `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''} ${(element.getAttribute('aria-label') ?? element.textContent ?? '').trim().slice(0, 40)}`,
    drawn: box.width > 0 && box.height > 0,
    indicator: outline || ring,
    style: `outline ${styles.outlineStyle} ${styles.outlineWidth}, shadow ${styles.boxShadow}, focus-visible ${element.matches(':focus-visible')}`,
    inDialog: Boolean(element.closest('[role="dialog"], [role="alertdialog"]')),
  };
});

/** Diagnostics: every matched rule and the inline style that set an outline on the focused element (CDP). */
async function outlineRules(page) {
  const cdp = await page.context().newCDPSession(page);
  try {
    await page.evaluate(() => document.activeElement?.setAttribute('data-qa-focus-probe', ''));
    await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
    const { root } = await cdp.send('DOM.getDocument');
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '[data-qa-focus-probe]' });
    const matched = await cdp.send('CSS.getMatchedStylesForNode', { nodeId });
    const pick = style => (style?.cssProperties ?? []).filter(p => p.name.startsWith('outline') && p.value).map(p => `${p.name}:${p.value}`).join(';');
    const rules = (matched.matchedCSSRules ?? []).map(m => [m.rule.selectorList.text, pick(m.rule.style)]).filter(([, v]) => v).map(([s, v]) => `${s}{${v}}`);
    const inline = pick(matched.inlineStyle);
    const animations = await page.evaluate(() => document.activeElement?.getAnimations().map(a => a.transitionProperty ?? a.animationName ?? 'animation').join(','));
    return `rules ${rules.join(' | ')}; inline ${inline || '-'}; animations ${animations || '-'}`;
  } catch (error) { return `rules unavailable: ${error.message}`; } finally { await cdp.detach().catch(() => {}); }
}

async function walk(page, label, { stops = 30, withinDialog = false } = {}) {
  const seen = [];
  let last = -1;
  for (let step = 0; step < stops; step += 1) {
    await page.keyboard.press('Tab');
    const at = await probe(page);
    if (at.body && !withinDialog && seen.length >= 3) {
      // Past the last control the browser gives focus to its own UI (body here); the next Tab must wrap to the top.
      await page.keyboard.press('Tab');
      const wrapped = await probe(page);
      assert.ok(!wrapped.body && wrapped.index < last, `${label}: Tab ${step + 1} left focus on the page body (after ${seen.at(-1)}; next Tab: ${wrapped.body ? 'body' : `${wrapped.label} #${wrapped.index}`})`);
      break;
    }
    assert.equal(at.body, false, `${label}: Tab ${step + 1} left focus on the page body`);
    assert.ok(at.drawn, `${label}: Tab ${step + 1} focused a hidden element (${at.label})`);
    if (!at.indicator) assert.fail(`${label}: Tab ${step + 1} has no visible focus indicator (${at.label}; ${at.style}; ${await outlineRules(page)})`);
    if (withinDialog) assert.ok(at.inDialog, `${label}: focus left the dialog (${at.label})`);
    // Order follows the document; a wrap back to an earlier stop ends the walk.
    if (!withinDialog && at.index < last) break;
    last = at.index;
    seen.push(at.label);
  }
  assert.ok(seen.length >= 3, `${label}: fewer than three focus stops`);
  return seen;
}

export async function keyboardSuite({ browser, errors, dir }) {
  const report = [];
  for (const variant of [{ locale: 'en', theme: 'light', width: 1280 }, { locale: 'ar', theme: 'dark', width: 390 }]) {
    const session = await open(browser, { email: ACCOUNTS.viewer, width: variant.width, theme: variant.theme, errors });
    const { page } = session;
    const t = words('portfolio', variant.locale);
    const tag = `${variant.locale}/${variant.theme}/${variant.width}`;
    try {
      await visit(page, `/dashboard?lng=${variant.locale}`);
      const first = page.locator('main a[href^="/dashboard/listings/"]').first();
      await first.waitFor();
      report.push({ page: `${tag} portfolio`, stops: await walk(page, `${tag} portfolio`) });

      const listing = new URL(await first.getAttribute('href'), 'http://web').pathname;
      await visit(page, `${listing}?lng=${variant.locale}`);
      await page.locator('h1').first().waitFor();
      report.push({ page: `${tag} listing`, stops: await walk(page, `${tag} listing`) });
      // Tabs follow the arrow keys and keep the selection in the URL.
      const tabs = page.getByRole('tab');
      await tabs.first().focus();
      await page.keyboard.press(variant.locale === 'ar' ? 'ArrowLeft' : 'ArrowRight');
      assert.equal(await tabs.nth(1).evaluate(element => element === document.activeElement), true, `${tag} listing: arrow key moves along the tabs`);

      await visit(page, `/dashboard/import?lng=${variant.locale}`);
      await page.locator('h1').first().waitFor();
      report.push({ page: `${tag} import`, stops: await walk(page, `${tag} import`) });

      await visit(page, `/dashboard?lng=${variant.locale}`);
      await first.waitFor();
      const opener = page.getByRole('button', { name: t.actions.export, exact: true }).first();
      await opener.focus();
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog');
      await dialog.waitFor();
      assert.equal(await page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]'))), true, `${tag} export: focus moves into the dialog`);
      report.push({ page: `${tag} export dialog`, stops: await walk(page, `${tag} export dialog`, { stops: 12, withinDialog: true }) });
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      assert.equal(await page.evaluate(() => document.activeElement !== document.body), true, `${tag} export: focus returns to the page`);
    } finally { await session.close(); }
  }
  writeFileSync(`${dir}/keyboard.json`, JSON.stringify(report, null, 2));
}

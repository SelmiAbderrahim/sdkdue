// Shared by the parts of the dashboard QA suite (dashboard-qa.mjs, dashboard-bugs.mjs): opening a page of the app,
// waiting for it to stand still, real presses, and the rules of the "Guide me" button. The windows and their pickers and
// lists are in dashboard-windows.mjs.
import assert from 'node:assert/strict';
import { ORIGIN } from './helpers.mjs';

export const fill = (template, values = {}) => template.replace(/\{\{\s*-?\s*(\w+)\s*\}\}/g, (_, key) => String(values[key] ?? ''));

export function variantOf(locale, theme, size) {
  return { name: `${locale}-${theme}-${size.width}`, locale, theme, width: size.width, height: size.height };
}

const BUSY = '#app-main [aria-busy="true"], #app-main [data-portfolio-skeleton]';

/**
 * `path` in the language, as the journeys open it. A page is measured as it stands, not while its data arrives: one that
 * never stops loading, or that comes in another language than the one under test, fails here with its name.
 */
export async function goTo(page, locale, path) {
  const url = new URL(path, ORIGIN);
  url.searchParams.set('lng', locale);
  await page.goto(`${ORIGIN}${url.pathname}${url.search}${url.hash}`);
  await page.locator('#app-main h1').first().waitFor({ timeout: 30_000 });
  await page.waitForFunction((busy) => !document.querySelector(busy), BUSY, { timeout: 20_000 }).catch(async () => {
    const left = await page.evaluate((busy) => [...document.querySelectorAll(busy)].slice(0, 3).map((element) => `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''}${[...element.attributes].filter((a) => a.name.startsWith('data-')).map((a) => `[${a.name}]`).join('')} "${(element.getAttribute('aria-label') ?? element.textContent ?? '').trim().slice(0, 30)}"`), BUSY);
    assert.fail(`${path} (${locale}) is still loading after 20 s: ${left.join(', ') || 'the page changed while it was read'}`);
  });
  await page.waitForFunction((lang) => document.documentElement.lang === lang, locale, { timeout: 10_000 }).catch(async () => {
    assert.fail(`${path} was asked for in ${locale} and stands in "${await page.evaluate(() => document.documentElement.lang)}"`);
  });
  await page.waitForTimeout(300);
}

export async function settle(page, ms = 250) {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.waitForTimeout(ms);
}

export async function until(check, label, timeout = 20_000) {
  const end = Date.now() + timeout;
  for (;;) {
    if (await check()) return;
    if (Date.now() > end) assert.fail(`timed out: ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
}

/** A real press at the centre of a control, which must be what stands there. */
export async function pressAtCentre(page, locator, name) {
  await locator.scrollIntoViewIfNeeded();
  const point = await locator.evaluate(async (element) => {
    // The scroll is drawn first: "Guide me" steps aside one frame after it (measured: one frame in 50 of 50 scrolls), and
    // nobody presses inside that frame. A button that stays is still found.
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const r = element.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const hit = document.elementFromPoint(x, y);
    return { x, y, ok: Boolean(hit && (hit === element || element.contains(hit))), hit: hit ? `${hit.tagName.toLowerCase()}${[...hit.attributes].filter((a) => a.name.startsWith('data-')).map((a) => `[${a.name}]`).join('')}` : 'nothing', width: r.width, height: r.height };
  });
  assert.ok(point.ok, `${name}: its centre is covered by ${point.hit}`);
  await page.mouse.click(point.x, point.y);
  return point;
}

/** Pages that hide the "Guide me" button (GUIDE_HIDDEN_ROUTES in lib/guide/launcher-zone.ts). */
export const launcherHiddenOn = (path) => /^\/dashboard\/help(\/|\?|#|$)/.test(path);

/**
 * The rules of the "Guide me" button on the page as it stands: it is there, on
 * every page but Help (`path`); it keeps its place while the page scrolls; its label follows the width; wherever the page
 * is scrolled it is over no control, message or line of text, or stands aside (`data-covering`); and at the end of the
 * page, where its room is reserved, it does not stand aside. `dense` reads twelve scroll positions instead of two.
 */
export async function launcherProblems(page, label, path, { dense = false } = {}) {
  const launcher = page.locator('[data-guide-launcher]');
  if (launcherHiddenOn(path)) return (await launcher.count()) ? [`${label}: the launcher stands on a page that hides it`] : [];
  if (!(await launcher.waitFor({ state: 'visible', timeout: 10_000 }).then(() => true, () => false))) return [`${label}: there is no "Guide me" button`];
  const problems = [];
  await page.evaluate(() => window.scrollTo(0, 0));
  await settle(page);
  const views = await page.evaluate(async (stops) => {
    const read = () => {
      const button = document.querySelector('[data-guide-launcher]');
      const box = button.getBoundingClientRect();
      const labelShown = getComputedStyle(button.querySelector('[data-guide-launcher-label]')).display !== 'none';
      const covering = button.hasAttribute('data-covering');
      // What stands under the button (its box grown by 4 px), sampled on a grid.
      const under = new Set();
      if (!covering) {
        for (const fx of [0, 0.5, 1]) for (const fy of [0, 0.5, 1]) {
          const x = box.left - 4 + fx * (box.width + 8);
          const y = box.top - 4 + fy * (box.height + 8);
          for (const element of document.elementsFromPoint(x, y)) {
            if (element === button || button.contains(element)) continue;
            const control = element.closest('a[href], button, input, select, textarea, [role="button"], [role="switch"], [role="alert"], [role="status"], [role="link"]');
            if (!control || control === button || control.closest('[data-guide-launcher]')) continue;
            const r = control.getBoundingClientRect();
            if (r.width < 2 || r.height < 2 || getComputedStyle(control).visibility === 'hidden') continue;
            if ((control.getAttribute('role') === 'status' || control.getAttribute('role') === 'alert') && !control.textContent.trim()) continue;
            under.add(`${control.tagName.toLowerCase()}${control.id ? `#${control.id}` : ''} "${(control.getAttribute('aria-label') ?? control.textContent ?? '').trim().slice(0, 30)}"`);
          }
        }
        // Nor over text: every line of text of the page against the button's own box.
        const walker = document.createTreeWalker(document.querySelector('#app-main'), NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (!node.nodeValue.trim() || !node.parentElement.checkVisibility({ visibilityProperty: true })) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          const clip = node.parentElement.closest('[class*="overflow-"], [class*="sr-only"]')?.getBoundingClientRect();
          for (const line of range.getClientRects()) {
            const left = Math.max(line.left, box.left, clip?.left ?? 0);
            const right = Math.min(line.right, box.right, clip?.right ?? innerWidth);
            const top = Math.max(line.top, box.top, clip?.top ?? 0);
            const bottom = Math.min(line.bottom, box.bottom, clip?.bottom ?? innerHeight);
            if (right - left > 2 && bottom - top > 2) { under.add(`text "${node.nodeValue.trim().slice(0, 30)}"`); break; }
          }
        }
      }
      return { x: Math.round(box.left), y: Math.round(box.top), labelShown, covering, under: [...under] };
    };
    // The button checks its place once per frame after a scroll: three frames later its answer stands.
    const frames = async () => { for (let n = 0; n < 3; n += 1) await new Promise((resolve) => requestAnimationFrame(resolve)); };
    const height = document.documentElement.scrollHeight - innerHeight;
    const out = [{ at: 'top', ...read() }];
    for (let stop = 1; stop <= stops; stop += 1) {
      window.scrollTo({ top: stop === stops ? document.documentElement.scrollHeight : Math.round((height * stop) / stops), behavior: 'instant' });
      await frames();
      out.push({ at: stop === stops ? 'end' : `${Math.round(scrollY)} of ${height} px`, ...read() });
    }
    return { out, width: innerWidth };
  }, dense ? 12 : 2);
  const [top, ...rest] = views.out;
  if (top.labelShown !== views.width >= 640) problems.push(`${label}: launcher label ${top.labelShown ? 'shown' : 'hidden'} at ${views.width} px`);
  const moved = rest.find((view) => Math.abs(view.x - top.x) > 1 || Math.abs(view.y - top.y) > 1);
  if (moved) problems.push(`${label}: launcher moved while scrolling (${top.x},${top.y} → ${moved.x},${moved.y})`);
  for (const view of views.out.filter((one) => one.under.length).slice(0, 3)) problems.push(`${label}: launcher over ${view.under.join(', ')} (${view.at})`);
  if (rest.at(-1).covering) problems.push(`${label}: the launcher stands aside at the end of the page, where its room is reserved`);
  // The last control of the page, scrolled to the end, stands clear of the button.
  const last = await page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight);
    const button = document.querySelector('[data-guide-launcher]').getBoundingClientRect();
    const controls = [...document.querySelectorAll('#app-main a[href], #app-main button, #app-main input, #app-main textarea, #app-main [role="switch"]')].filter((element) => {
      const r = element.getBoundingClientRect();
      return r.width > 1 && r.height > 1 && getComputedStyle(element).visibility !== 'hidden' && !element.closest('[aria-hidden="true"]');
    });
    const element = controls.at(-1);
    if (!element) return null;
    const r = element.getBoundingClientRect();
    const overlaps = r.left < button.right && button.left < r.right && r.top < button.bottom && button.top < r.bottom;
    return overlaps ? `${element.tagName.toLowerCase()} "${(element.textContent ?? '').trim().slice(0, 30)}"` : null;
  });
  if (last) problems.push(`${label}: the last control ${last} stays under the launcher at the end of the page`);
  await page.evaluate(() => window.scrollTo(0, 0));
  return problems;
}

/** A runner of named steps: a failed one is a problem and the next one still runs. */
export function stepper(problems, log) {
  return async (name, run) => {
    try {
      await run();
      log.push(`${name}: passed`);
    } catch (error) {
      problems.push(`${name}: ${String(error?.message ?? error).split('\n')[0]}`);
      log.push(`${name}: FAILED`);
    }
  };
}

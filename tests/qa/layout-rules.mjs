// The text rules of the width sweep, shared by `make qa-responsive` (signed-in pages) and
// `make qa-translations` (public and sign-in pages): no sideways page scroll; no label, chip, button or menu item whose
// text is cut off or lies on another text; no word broken in the middle without a hyphen.
import assert from 'node:assert/strict';

export const WIDTHS = [320, 375, 768, 1024, 1440];
export const LOCALES = ['en', 'ar', 'fr', 'de', 'es'];

const GUIDE_TOPICS = ['add-your-first-listing', 'import-a-portfolio-from-csv', 'read-a-deadline-status', 'record-an-extension', 'add-upgrade-evidence', 'set-reminder-stages-and-a-channel', 'push-from-ci-with-an-api-key', 'export-the-exception-register'];
/** Every page a visitor can open without an account. */
export const PUBLIC_VIEWS = ['/', '/deadline-check', '/requirements', ...['phone-tablet', 'wear-os', 'android-tv', 'automotive', 'xr'].map((slug) => `/requirements/${slug}`), '/guide', ...GUIDE_TOPICS.map((slug) => `/guide/${slug}`), '/privacy', '/cookies', '/terms', '/login', '/signup', '/forgot-password', '/reset-password'];
/** The signed-in pages both suites open; the width sweep adds the listing tabs, and the other help topics. */
export const APP_VIEWS = ['/dashboard', '/dashboard?archived=true', '/dashboard/import', '/dashboard/developer-accounts', '/dashboard/settings/reminders', '/dashboard/channels', '/dashboard/api-keys', '/dashboard/api-docs', '/dashboard/help', '/dashboard/help/statuses', '/dashboard/help/rules', '/dashboard/help/csv', '/dashboard/help/ci', '/dashboard/help/reminders'];
export const LISTING_TABS = ['', '?tab=evidence', '?tab=extensions', '?tab=history', '?tab=reminders'];

/**
 * Text that may be cut off on purpose: customer text in one line with an ellipsis and its full value in the title, the
 * page or a detail view. Keep this list short; a product label never belongs here.
 */
const TRUNCATES = ['.truncate'];
/** Product labels that carry an ellipsis only as a last resort: cut off, they are a fault like any other label. */
const WHOLE = ['[data-status]'];
/** Data that may break anywhere: package names, code, links and addresses. */
const BREAKS = ['.data', 'code', 'pre', 'kbd', 'bdi[dir="ltr"]', 'a [dir="ltr"]', 'a[dir="ltr"]'];

/** The problems of the page as it stands, each prefixed with `label`. */
export async function layoutProblems(page, label, root = 'body') {
  return page.evaluate(({ label, root, truncates, whole, breaks }) => {
    const problems = [];
    const add = (message) => { if (problems.length < 12) problems.push(`${label}: ${message}`); };
    const sideways = document.documentElement.scrollWidth - window.innerWidth;
    if (sideways > 0) {
      const wide = [...document.querySelectorAll('body *')].filter((element) => { const r = element.getBoundingClientRect(); return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1) && getComputedStyle(element).position !== 'fixed'; }).at(-1);
      add(`sideways page scroll of ${sideways} px${wide ? ` (${wide.tagName.toLowerCase()} "${wide.textContent.trim().slice(0, 40)}")` : ''}`);
    }
    const shown = (element) => {
      // False in a closed disclosure (the language list), whose content keeps its boxes.
      if (!element.checkVisibility()) return false;
      for (let node = element; node && node !== document.documentElement; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0 || style.clipPath !== 'none' || (style.clip !== 'auto' && style.position === 'absolute')) return false;
        const r = node.getBoundingClientRect();
        if (r.width <= 2 && r.height <= 2) return false;
      }
      return true;
    };
    /** The layer a text belongs to: a fixed, sticky or absolute part may lie over the page by design. */
    const layer = (element) => {
      for (let node = element; node; node = node.parentElement) {
        const position = getComputedStyle(node).position;
        if (position === 'fixed' || position === 'sticky' || position === 'absolute') return node;
      }
      return null;
    };
    const quote = (text) => `"${text.trim().replace(/\s+/g, ' ').slice(0, 40)}"`;
    const texts = [];
    const walker = document.createTreeWalker(document.querySelector(root) ?? document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const element = node.parentElement;
      if (!node.nodeValue.trim() || !element || element.closest('script, style, noscript, svg, option, textarea, [aria-hidden="true"]') || !shown(element)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const lines = [...range.getClientRects()].filter((line) => line.width > 1 && line.height > 1 && line.bottom + scrollY > 0); // not the skip link waiting above the page
      if (!lines.length) continue;
      const exempt = (list) => list.some((selector) => element.closest(selector));
      // Cut off: a line of the text leaves the nearest box that clips it (a scrolling box shows the rest on demand).
      for (let box = element; box && box !== document.body; box = box.parentElement) {
        const style = getComputedStyle(box);
        if (style.display === 'inline' || (style.overflowX === 'visible' && style.overflowY === 'visible')) continue;
        if (/auto|scroll/.test(style.overflowX)) break;
        const r = box.getBoundingClientRect();
        const ellipsis = style.textOverflow === 'ellipsis';
        const product = exempt(whole);
        const cut = (product && ellipsis && box.scrollWidth > box.clientWidth + 1) || lines.some((line) => line.right > r.right + 1.5 || line.left < r.left - 1.5 || (!/auto|scroll/.test(style.overflowY) && (line.bottom > r.bottom + 4 || line.top < r.top - 4)));
        if (cut && !(exempt(truncates) && !product && ellipsis) && style.webkitLineClamp === 'none') { add(`text cut off: ${quote(node.nodeValue)}`); }
        if (cut || !/auto|scroll/.test(style.overflowY)) { if (cut) break; } else break;
      }
      // Broken: a word of letters on two lines without a hyphen (the browser writes one where it hyphenates by language).
      const hyphens = getComputedStyle(element).hyphens === 'auto' && !document.documentElement.lang.startsWith('ar');
      if (lines.length > 1 && !exempt(breaks) && !hyphens) {
        for (const word of node.nodeValue.matchAll(/[\p{L}\p{M}]{3,}/gu)) {
          range.setStart(node, word.index);
          range.setEnd(node, word.index + word[0].length);
          const parts = [...range.getClientRects()].filter((part) => part.width > 0.5);
          if (parts.length > 1 && Math.abs(parts.at(-1).top - parts[0].top) > parts[0].height / 2) { add(`word broken without a hyphen: "${word[0]}" in ${quote(node.nodeValue)}`); break; }
        }
      }
      const home = layer(element);
      // Behind an ellipsis nothing is drawn, but the range still measures the whole text: only the part in its box counts.
      let cell = element;
      while (cell && !(getComputedStyle(cell).textOverflow === 'ellipsis' && getComputedStyle(cell).overflowX !== 'visible')) cell = cell.parentElement;
      const edge = cell?.getBoundingClientRect();
      for (const line of lines) {
        const left = Math.max(line.left, edge?.left ?? line.left);
        const right = Math.min(line.right, edge?.right ?? line.right);
        if (right > left) texts.push({ line: { left, right, top: line.top, bottom: line.bottom, height: line.height }, element, home, text: node.nodeValue });
      }
    }
    // Overlapping: two texts of one layer share an area.
    texts.sort((a, b) => a.line.top - b.line.top);
    const pairs = new Set();
    for (let i = 0; i < texts.length; i += 1) {
      const a = texts[i];
      for (let j = i + 1; j < texts.length && texts[j].line.top < a.line.bottom - 3; j += 1) {
        const b = texts[j];
        if (a.element === b.element || a.home !== b.home) continue;
        const across = Math.min(a.line.right, b.line.right) - Math.max(a.line.left, b.line.left);
        const down = Math.min(a.line.bottom, b.line.bottom) - Math.max(a.line.top, b.line.top);
        // Line boxes are taller than their letters: neighbours may share a few pixels of empty leading.
        if (across <= 2 || down <= Math.min(a.line.height, b.line.height) * 0.4) continue;
        // Inside a scrolling box a text outside the view is not drawn.
        const drawn = [a, b].every(({ line, element }) => { const scroll = element.closest('[data-sidebar-scroll], .overflow-x-auto, .overflow-y-auto, .overflow-auto, [class*="overflow-"]'); if (!scroll) return true; const r = scroll.getBoundingClientRect(); return line.left < r.right && line.right > r.left && line.top < r.bottom && line.bottom > r.top; });
        const key = `${a.text}|${b.text}`;
        if (!drawn || pairs.has(key)) continue;
        pairs.add(key);
        add(`texts overlap: ${quote(a.text)} and ${quote(b.text)}`);
      }
    }
    return problems;
  }, { label, root, truncates: TRUNCATES, whole: WHOLE, breaks: BREAKS });
}

/** The page as loaded, then at every width of the sweep without a new load (one load per page and language). */
export async function sweep(page, label, problems, { height = 800, each } = {}) {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.waitForTimeout(200);
    problems.push(...await layoutProblems(page, `${label}@${width}`));
    if (each) await each(width);
  }
}

/** Proof that the rules see what they forbid: planted faults are found, the allowed look-alikes beside them are not. */
export async function selfTest(browser) {
  const context = await browser.newContext({ viewport: { width: 320, height: 600 } });
  try {
    const page = await context.newPage();
    const found = async (html) => {
      await page.setContent(`<!doctype html><html lang="en"><body style="margin:0;font:16px sans-serif">${html}</body></html>`);
      return layoutProblems(page, 'self');
    };
    const faults = [
      ['sideways page scroll', '<div style="width:500px;height:10px">wide</div>'],
      ['text cut off', '<button style="width:60px;overflow:hidden;white-space:nowrap">Export the register</button>'],
      ['text cut off', '<div style="width:80px;height:20px;overflow:hidden">Export the exception register</div>'],
      ['text cut off', '<span data-status="update_blocked" style="display:inline-flex;max-width:80px;white-space:nowrap"><span class="truncate" style="overflow:hidden;text-overflow:ellipsis">Actualización bloqueada</span></span>'],
      ['texts overlap', '<div style="display:flex;width:200px"><span style="width:20px;white-space:nowrap">Import a portfolio</span><b style="white-space:nowrap">From a CSV file</b></div>'],
      ['texts overlap', '<div style="display:flex;width:200px"><span class="truncate" style="flex:none;width:100px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">A long customer name</span><b style="margin-left:-50px;white-space:nowrap">One-time</b></div>'],
      ['word broken without a hyphen', '<p style="width:60px;overflow-wrap:anywhere">Benachrichtigungskanal</p>'],
    ];
    for (const [rule, html] of faults) assert.ok((await found(html)).some((problem) => problem.includes(rule)), `the sweep does not see: ${rule} in ${html}`);
    const allowed = '<p>Two plain lines of text that wrap between their words and nowhere else.</p><span class="data" style="display:block;width:80px;overflow-wrap:anywhere">com.example.application</span><span class="truncate" style="display:block;width:60px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">A long customer name</span><span data-status="update_blocked" style="display:inline-flex;max-width:100%;white-space:nowrap"><span class="truncate" style="overflow:hidden;text-overflow:ellipsis">Actualización bloqueada</span></span><div style="display:flex"><span class="truncate" style="flex:none;width:60px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">LxRlBrYitEf422QULcVx</span><b>6</b></div>';
    assert.deepEqual(await found(allowed), [], 'the sweep reports allowed text');
  } finally { await context.close(); }
}

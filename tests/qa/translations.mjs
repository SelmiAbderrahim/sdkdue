// Every translated public and signed-in page in ar (RTL) and fr/de/es at 320 and 375 px, and the width sweep of every
// public and sign-in page in five languages from 320 to 1440 px (layout-rules.mjs).
// Checks direction, horizontal overflow, unresolved interpolation/key leaks and clipped text,
// and writes a screenshot per surface plus translations.json.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { APP_VIEWS as APP, LOCALES as ALL_LOCALES, PUBLIC_VIEWS, selfTest, sweep } from './layout-rules.mjs';

const LOCALES = ['ar', 'fr', 'de', 'es'];
const WIDTHS = [320, 375];
async function inspect(page, locale) {
  return page.evaluate(locale => {
    // Visually-hidden (sr-only) text is 1px by design and is not a layout defect.
    const visible = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && s.display !== 'none' && !(s.clip && s.clip !== 'auto') && s.clipPath === 'none'; };
    const text = document.body.innerText;
    const clipped = [...document.querySelectorAll('main *, header *, footer *, [role="dialog"] *')]
      .filter(el => visible(el) && el.children.length === 0 && el.textContent.trim() && getComputedStyle(el).overflow !== 'visible' && getComputedStyle(el).textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 2)
      .slice(0, 5).map(el => el.textContent.trim().slice(0, 50));
    return {
      dir: document.documentElement.dir,
      lang: document.documentElement.lang,
      scrollWidth: document.documentElement.scrollWidth,
      leaks: [...text.matchAll(/{{[^}]*}}|\b[a-z]+(?:\.[a-zA-Z_]+){2,}\b/g)].map(match => match[0]).filter(token => !/\.(com|org|io|net|dev)\b|^v?\d/.test(token) && !/example|hooks\.slack|discord/.test(token)).slice(0, 5),
      arabicIndic: /[٠-٩۰-۹]/.test(text),
      clipped,
    };
  }, locale);
}

/** The sign-in pages: no `PageHero`, no public footer. */
const PLAIN = /^\/(login|signup|forgot-password|reset-password)/;
const RULE_PAGES = ['/', '/requirements'];

/**
 * Bug 6: from 1024 px the rule table with every column in its container, below it one card per form factor with the
 * same words and links. Also run on the page without scripts: CSS alone makes the switch.
 */
export async function ruleTableProblems(page, width) {
  return page.evaluate((width) => {
    const out = [];
    const shown = (element) => Boolean(element?.checkVisibility() && element.getBoundingClientRect().width > 0);
    const words = (element) => element.textContent.trim().replace(/\s+/g, ' ');
    const wide = document.querySelector('.pp-rule-wide');
    const list = document.querySelector('[data-rule-cards]');
    if (!wide || !list) return [`the page carries ${wide ? '' : 'no rule table '}${list ? '' : 'no rule cards'}`.trim()];
    if (shown(wide) !== width >= 1024 || shown(list) !== width < 1024) out.push(`the rule table is shown as ${shown(wide) ? 'a table' : ''}${shown(list) ? 'cards' : ''}`);
    if (shown(wide)) for (let box = wide.querySelector('table'); box && box !== document.body; box = box.parentElement) {
      if (box.scrollWidth > box.clientWidth + 1 && getComputedStyle(box).overflowX !== 'visible') { out.push(`the rule table hides ${box.scrollWidth - box.clientWidth} px`); break; }
    }
    const heads = [...wide.querySelectorAll('thead th')];
    const rows = [...wide.querySelectorAll('tbody tr')];
    const cards = [...list.children];
    if (!rows.length || cards.length !== rows.length) out.push(`${rows.length} table rows, ${cards.length} cards`);
    for (const part of shown(wide) ? wide.querySelectorAll('th, td') : list.querySelectorAll('p, dt, dd')) if (!shown(part)) { out.push(`a part of the rules is hidden: "${words(part).slice(0, 40)}"`); break; }
    rows.forEach((row, index) => {
      const card = cards[index];
      if (!card) return;
      const links = (element) => [...element.querySelectorAll('a')].map((link) => `${words(link)} ${link.getAttribute('href')}`).join(', ');
      const inTable = [...row.cells].map((cell, column) => (column ? `${words(heads[column])}: ` : '') + words(cell));
      const inCard = [words(card.firstElementChild), ...[...card.querySelectorAll('dl > div')].map((item) => `${words(item.querySelector('dt'))}: ${words(item.querySelector('dd'))}`)];
      const at = inTable.findIndex((text, column) => text !== inCard[column]);
      if (at >= 0 || inTable.length !== inCard.length) out.push(`row ${index + 1}: the table says "${inTable[at]}", the card "${inCard[at]}"`);
      if (links(row) !== links(card)) out.push(`row ${index + 1}: the table links ${links(row) || 'nothing'}, the card ${links(card) || 'nothing'}`);
    });
    return out;
  }, width);
}

/** No empty area under a page heading: the hero is as high as its content and ends at most 96 px below its last line. */
export async function heroProblems(page, path) {
  if (PLAIN.test(path)) return [];
  return page.evaluate(() => {
    const hero = document.querySelector('.pp-page-hero');
    if (!hero?.querySelector('h1')) return ['no page hero around the h1'];
    const out = [];
    const bottom = hero.getBoundingClientRect().bottom;
    let last = 0;
    const walker = document.createTreeWalker(hero, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.nodeValue.trim() || !node.parentElement.checkVisibility()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      last = Math.max(last, range.getBoundingClientRect().bottom);
    }
    if (bottom - last > 96) out.push(`${Math.round(bottom - last)} px of empty area under the heading`);
    const parts = [...hero.children].filter((part) => part.checkVisibility() && getComputedStyle(part).position !== 'absolute');
    const style = getComputedStyle(hero);
    const slack = hero.clientHeight - Number.parseFloat(style.paddingTop) - Number.parseFloat(style.paddingBottom) - parts.reduce((sum, part) => sum + part.getBoundingClientRect().height + Number.parseFloat(getComputedStyle(part).marginTop) + Number.parseFloat(getComputedStyle(part).marginBottom), 0);
    if (slack > 2) out.push(`the hero is ${Math.round(slack)} px higher than its content`);
    return out;
  });
}

/** Bug 18: the chosen value of a list, and the value or hint of a field, fits its control: also every other form factor. */
export async function controlProblems(page) {
  return page.evaluate(() => {
    const out = [];
    const widthOf = (text, like) => {
      const style = getComputedStyle(like);
      const probe = document.createElement('span');
      probe.textContent = text;
      Object.assign(probe.style, { position: 'absolute', visibility: 'hidden', whiteSpace: 'pre', font: style.font, letterSpacing: style.letterSpacing });
      document.body.append(probe);
      const { width } = probe.getBoundingClientRect();
      probe.remove();
      return width;
    };
    const formFactors = [...document.querySelectorAll('[data-footer-column="requirements"] li a')].map((link) => link.textContent.trim());
    for (const control of document.querySelectorAll('[role="combobox"], [aria-haspopup="listbox"], select, input, textarea')) {
      // Radix keeps a hidden native list beside its button.
      if (!control.checkVisibility() || control.closest('[aria-hidden="true"]') || (control.matches('input') && /^(hidden|checkbox|radio|file|range|color|submit|button)$/.test(control.type))) continue;
      const style = getComputedStyle(control);
      const texts = control.matches('select') ? [...control.options].map((option) => option.text)
        : control.matches('input, textarea') ? [control.type === 'password' ? '' : control.value, control.placeholder].filter(Boolean)
          : [control.textContent.trim(), ...(control.closest('.pp-check-form-factor') ? formFactors : [])];
      const room = control.clientWidth - Number.parseFloat(style.paddingInlineStart) - Number.parseFloat(style.paddingInlineEnd) - (control.matches('select') ? 20 : 0);
      for (const text of new Set(texts)) {
        const needs = widthOf(text, control);
        if (!control.matches('textarea') && needs > room + 0.5) out.push(`the value "${text}" needs ${Math.ceil(needs)} px, its control has ${Math.floor(room)} px`);
      }
      // The value's own box, cut with an ellipsis inside a control with room to spare.
      const value = control.matches('select, input, textarea') ? null : control.querySelector('span');
      if (value && value.scrollWidth > value.clientWidth + 1) out.push(`the chosen value "${value.textContent.trim()}" is cut off`);
    }
    return out;
  });
}

/**
 * Bug 19: footer links stay inside their column, and no word breaks without a hyphen where the style says `hyphens: auto`.
 * The sweep's word rule trusts that style, but a browser without the language's hyphenation dictionary (this image's
 * Chromium) breaks such a word without a hyphen as soon as `overflow-wrap` or `word-break` allows it. A break that stays
 * when only hyphenation may make it carries a hyphen.
 */
export async function wordProblems(page) {
  return page.evaluate(() => {
    const out = [];
    const range = document.createRange();
    const lines = (node, from, to) => { range.setStart(node, from); range.setEnd(node, to); return [...range.getClientRects()].filter((line) => line.width > 0.5); };
    for (const link of document.querySelectorAll('.pp-footer li a')) {
      range.selectNodeContents(link);
      const text = range.getBoundingClientRect();
      const column = link.closest('ul').getBoundingClientRect();
      if (link.checkVisibility() && (text.right > column.right + 1 || text.left < column.left - 1)) out.push(`the footer link "${link.textContent.trim()}" leaves its column by ${Math.ceil(Math.max(text.right - column.right, column.left - text.left))} px`);
    }
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const element = node.parentElement;
      if (!node.nodeValue.trim() || element.closest('script, style, noscript, svg, .data, code, [dir="ltr"]:not(html)') || !element.checkVisibility() || getComputedStyle(element).hyphens !== 'auto') continue;
      for (const word of node.nodeValue.matchAll(/[\p{L}\p{M}]{3,}/gu)) {
        const broken = () => { const parts = lines(node, word.index, word.index + word[0].length); return parts.length > 1 && Math.abs(parts.at(-1).top - parts[0].top) > parts[0].height / 2; };
        if (!broken()) continue;
        const before = element.getAttribute('style');
        element.style.setProperty('overflow-wrap', 'normal', 'important');
        element.style.setProperty('word-break', 'normal', 'important');
        const hyphenated = broken();
        if (before === null) element.removeAttribute('style'); else element.setAttribute('style', before);
        if (!hyphenated) out.push(`word broken without a hyphen: "${word[0]}"`);
      }
    }
    return out;
  });
}

/** Heading levels never skip one, as assistive technology meets them: visually hidden ones, `role="heading"` and closed answers included. */
export async function headingProblems(page) {
  return page.evaluate(() => {
    let level = 0;
    for (const heading of document.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"]')) {
      if (heading.closest('[aria-hidden="true"]') || !(heading.checkVisibility({ visibilityProperty: true }) || heading.closest('details:not([open])'))) continue;
      const next = Number(heading.getAttribute('aria-level') ?? heading.tagName[1]) || 2;
      if (next > level + 1) return [`h${level} is followed by h${next} "${heading.textContent.trim().slice(0, 30)}"`];
      level = next;
    }
    return level ? [] : ['no heading'];
  });
}

/** The public pages' own checks, at one width. */
export async function publicRules(page, path, width) {
  const out = RULE_PAGES.includes(path) ? await ruleTableProblems(page, width) : [];
  out.push(...await page.evaluate((width) => {
    const out = [];
    // Bug 19: the footer links hyphenate at the narrowest widths where the language's dictionary is there.
    const link = document.querySelector('.pp-footer li a');
    if (link && width === 320 && getComputedStyle(link).hyphens !== 'auto') out.push('footer links do not hyphenate');
    return out;
  }, width));
  out.push(...await heroProblems(page, path), ...await controlProblems(page), ...await wordProblems(page), ...await headingProblems(page));
  // A hero height in `vh`: a tall window shows it where 800 px hide it.
  if (width >= 1024 && !PLAIN.test(path)) {
    const { height } = page.viewportSize();
    await page.setViewportSize({ width, height: 1600 });
    out.push(...(await heroProblems(page, path)).map((problem) => `${problem} (window 1600 px high)`));
    await page.setViewportSize({ width, height });
  }
  return out;
}

/** The deadline check with an answer: its levels, dates and headings stand on the page only after a level is typed. */
export async function answerDeadlineCheck(page) {
  await page.locator('input[inputmode="numeric"]').first().fill('1');
  await page.locator('[data-result]').first().waitFor();
}

/**
 * Bug 13, at the page's present width: Arabic text in a label or a mono cell is drawn in IBM Plex Sans Arabic (DevTools'
 * platform fonts), at 12 px or more, without letter-spacing or capitals; a label that is only words has no mono letter in
 * it; data without Arabic letters is IBM Plex Mono. `known` keeps the faces already read for a text in a style.
 */
export async function arabicFonts(page, path, known = new Map()) {
  await page.evaluate(() => document.fonts.ready);
  const marks = await page.evaluate(() => {
    const LABELS = '.pp-eyebrow, .pp-hero-meta, .pp-hero-meta *, .pp-footer h3, [data-legal-toc-label]';
    for (const element of document.querySelectorAll('[data-qa-font]')) element.removeAttribute('data-qa-font');
    const out = [];
    for (const element of document.querySelectorAll('body *')) {
      const own = [...element.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.nodeValue).join('');
      if (!own.trim() || element.closest('script, style, noscript, svg') || !element.checkVisibility()) continue;
      const style = getComputedStyle(element);
      const arabic = /[؀-ۿ]/.test(own);
      const label = element.matches(LABELS);
      const mono = /^"?IBM Plex Mono/.test(style.fontFamily);
      const data = element.matches('.data, .data *, code, code *, pre, kbd, .font-mono');
      if (!(arabic ? label || mono || data || element.matches('.ledger-table th') : mono || data)) continue;
      element.setAttribute('data-qa-font', String(out.length));
      out.push({ arabic, label, data, size: Number.parseFloat(style.fontSize), spaced: !/^(normal|0px)$/.test(style.letterSpacing) || style.textTransform !== 'none', text: element.textContent.trim().slice(0, 30), key: [style.fontFamily, style.fontWeight, label, element.textContent].join('|') });
    }
    return out;
  });
  const problems = marks.some((mark) => mark.label && mark.arabic) || PLAIN.test(path) ? [] : ['no Arabic label found'];
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
    for (const [index, mark] of marks.entries()) {
      if (mark.arabic && mark.size < 12) problems.push(`"${mark.text}" is ${mark.size} px`);
      if (mark.arabic && mark.spaced) problems.push(`"${mark.text}" has letter-spacing or capitals`);
      if (!known.has(mark.key)) {
        const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: `[data-qa-font="${index}"]` });
        known.set(mark.key, (await cdp.send('CSS.getPlatformFontsForNode', { nodeId })).fonts.map((font) => font.familyName));
      }
      const faces = known.get(mark.key);
      const right = mark.arabic ? faces.some((face) => /Plex Sans Arabic/.test(face)) && faces.every((face) => (mark.label ? /^IBM Plex Sans/ : /^IBM Plex (Sans|Mono)/).test(face)) : faces.every((face) => /^IBM Plex Mono/.test(face));
      if (!right) problems.push(`${mark.arabic ? '' : 'data '}"${mark.text}" is drawn in ${faces.join(', ')}`);
    }
  } finally { await cdp.detach(); }
  return problems;
}

/**
 * No control and no line of text leaves the window at its sides. The public layout clips what is wider than the page
 * (`overflow-x: clip`), so the page never scrolls sideways and the sweep's scroll rule cannot see it (the menu button stood
 * outside a 320 px window in French). What a scrolling box holds is reached by scrolling it.
 */
export async function edgeProblems(page) {
  return page.evaluate(() => {
    const scrolls = (element) => { for (let box = element.parentElement; box && box !== document.body; box = box.parentElement) if (/auto|scroll/.test(getComputedStyle(box).overflowX)) return true; return false; };
    const out = [];
    const outside = (r) => r.width > 2 && r.height > 2 && r.bottom + scrollY > 0 && (r.left < -1 || r.right > innerWidth + 1);
    const add = (element, r, what) => out.push(`${what} "${(element.getAttribute('aria-label') || element.textContent).trim().slice(0, 30)}" leaves the window (${Math.round(r.left)} to ${Math.round(r.right)} px)`);
    for (const element of document.querySelectorAll('a[href], button, summary, input, select, textarea, [role="button"], [role="combobox"]')) {
      const r = element.getBoundingClientRect();
      if (outside(r) && element.checkVisibility({ visibilityProperty: true }) && !element.closest('[aria-hidden="true"]') && !scrolls(element)) add(element, r, 'control');
    }
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const element = node.parentElement;
      if (!node.nodeValue.trim() || !element || element.closest('script, style, noscript, svg, option, [aria-hidden="true"], a, button, summary')) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const line = [...range.getClientRects()].find(outside);
      if (line && element.checkVisibility({ visibilityProperty: true }) && !scrolls(element)) add(element, line, 'text');
    }
    return out.slice(0, 8);
  });
}

/** Proof that the public rules see what they forbid, and pass the same page without the fault. */
export async function publicSelfTest(browser) {
  const context = await browser.newContext({ viewport: { width: 375, height: 800 } });
  try {
    const page = await context.newPage();
    const table = '<style>@media (min-width:1024px){[data-rule-cards]{display:none}}@media (max-width:1023px){.pp-rule-wide{display:none}}</style><div class="pp-rule-wide" style="overflow:auto"><table><thead><tr><th>Form factor</th><th>Level</th></tr></thead><tbody><tr><th><a href="/a">Phones</a></th><td>API 1</td></tr></tbody></table></div><ul data-rule-cards><li><p><a href="/a">Phones</a></p><dl><div><dt>Level</dt><dd>API 1</dd></div></dl></li></ul>';
    const hero = '<section class="pp-page-hero" style="display:flex;flex-direction:column"><div style="padding:20px"><h1>Title</h1></div></section>';
    const field = '<button role="combobox" style="display:flex;width:200px;padding:0 20px"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Phones and tablets</span></button>';
    const footer = '<footer class="pp-footer"><nav style="width:200px"><ul><li><a style="hyphens:auto;overflow-wrap:anywhere">Datenschutzerklärung</a></li></ul></nav></footer>';
    const cases = [
      [ruleTableProblems, [375], table, [[/a card|the card/, (html) => html.replace('<dd>API 1', '<dd>API 2')], [/links/, (html) => html.replace('<p><a href="/a">Phones</a></p>', '<p>Phones</p>')], [/hidden/, (html) => html.replace('<dd>', '<dd style="display:none">')], [/shown as/, (html) => html.replace('<style>', '<style>.x{}').replaceAll('min-width:1024px', 'min-width:300px')]]],
      [heroProblems, ['/requirements'], hero, [[/higher than/, (html) => html.replace('flex-direction', 'min-height:56vh;flex-direction')], [/empty area/, (html) => html.replace('padding:20px', 'padding:20px 20px 200px')], [/no page hero/, (html) => html.replace('pp-page-hero', '')]]],
      [controlProblems, [], field, [[/needs/, (html) => html.replace('width:200px', 'width:120px')], [/cut off/, (html) => html.replace('overflow:hidden', 'width:60px;overflow:hidden')]]],
      [wordProblems, [], footer, [[/without a hyphen/, (html) => html.replace('width:200px', 'width:70px')], [/leaves its column/, (html) => html.replace('width:200px', 'width:70px').replace('overflow-wrap:anywhere', 'white-space:nowrap')]]],
      [edgeProblems, [], '<div style="overflow-x:clip;width:375px"><header style="display:flex"><button style="flex:none;width:60px">Menu</button></header><p style="white-space:nowrap">Text</p><div style="overflow:auto"><p style="width:700px;white-space:nowrap;text-align:end">Scrolls</p></div></div>', [[/control "Menu" leaves/, (html) => html.replace('<button style="', '<button style="margin-inline-start:340px;')], [/text "Text" leaves/, (html) => html.replace('<p style="', '<p style="margin-inline-start:360px;')]]],
      [headingProblems, [], '<h1>One</h1><h2>Two</h2><details><summary>More</summary><h3>Three</h3></details>', [[/followed/, (html) => html.replaceAll('h3>', 'h5>')], [/followed/, (html) => html.replace('<h2>Two</h2>', '<p role="heading" aria-level="4">Two</p>')], [/followed/, (html) => html.replace('<h2>', '<h4 style="position:absolute;width:1px;height:1px;overflow:hidden">x</h4><h2>')]]],
    ];
    const found = async (rule, args, html) => { await page.setContent(`<!doctype html><html lang="de"><body style="margin:0;font:16px sans-serif">${html}</body></html>`); return rule(page, ...args); };
    for (const [rule, args, html, faults] of cases) {
      assert.deepEqual(await found(rule, args, html), [], `${rule.name} reports a sound page`);
      for (const [message, plant] of faults) assert.ok((await found(rule, args, plant(html))).some((problem) => message.test(problem)), `${rule.name} does not see: ${message}`);
    }
  } finally { await context.close(); }
}

/** The sweep of one public page in one language: every width, the deadline check also with an answer. */
export async function sweepPublic(page, origin, path, locale, findings, faces) {
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto(`${origin}${path}?lng=${locale}`, { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle').catch(() => {});
  for (const answered of path === '/deadline-check' ? [false, true] : [false]) {
    if (answered) await answerDeadlineCheck(page);
    const label = `${path} ${locale}${answered ? ' (answered)' : ''}`;
    await sweep(page, label, findings, { each: async (width) => {
      const problems = [...await publicRules(page, path, width), ...await edgeProblems(page)];
      if (locale === 'ar') problems.push(...await arabicFonts(page, path, faces));
      for (const problem of problems) findings.push(`${label}@${width}: ${problem}`);
    } });
  }
}

/** Bug 6: the rule table and its cards in the served document, switched on both sides of 1024 px without any script. */
export async function ruleTableWithoutScripts(browser, origin, findings) {
  const context = await browser.newContext({ viewport: { width: 1024, height: 800 }, javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    for (const locale of ALL_LOCALES) for (const path of RULE_PAGES) {
      await page.goto(`${origin}${path}?lng=${locale}`, { waitUntil: 'load' });
      for (const width of [1023, 1024]) {
        await page.setViewportSize({ width, height: 800 });
        for (const problem of await ruleTableProblems(page, width)) findings.push(`${path} ${locale}@${width} without scripts: ${problem}`);
      }
    }
  } finally { await context.close(); }
}

export async function translations({ browser, origin, dir, userPage }) {
  await selfTest(browser);
  await publicSelfTest(browser);
  const results = [];
  const findings = [];
  const guest = await browser.newContext({ viewport: { width: 375, height: 800 }, reducedMotion: 'reduce' });
  const guestPage = await guest.newPage();
  const visit = async (page, path, locale, width, kind) => {
    const sep = path.includes('?') ? '&' : '?';
    await page.goto(`${origin}${path}${sep}lng=${locale}`, { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForTimeout(400);
    const result = await inspect(page, locale);
    const name = `${kind}-${locale}-${width}-${path.replace(/[^a-z0-9]+/gi, '_')}`;
    await page.screenshot({ path: `${dir}/translations-${name}.png`, fullPage: true });
    const label = `${locale}/${width} ${path}`;
    if (result.dir !== (locale === 'ar' ? 'rtl' : 'ltr')) findings.push(`${label}: dir ${result.dir}`);
    if (result.scrollWidth > width) findings.push(`${label}: horizontal overflow ${result.scrollWidth}px`);
    if (result.leaks.length) findings.push(`${label}: key/interpolation leak ${result.leaks.join(', ')}`);
    if (result.arabicIndic) findings.push(`${label}: Arabic-Indic digits`);
    if (result.clipped.length) findings.push(`${label}: clipped text ${JSON.stringify(result.clipped)}`);
    results.push({ label, kind, ...result });
  };
  try {
    await userPage.goto(`${origin}/dashboard?lng=en`, { waitUntil: 'domcontentloaded' });
    await userPage.evaluate(() => localStorage.setItem('sdkdue-theme', 'light'));
    // The seeded demo portfolio's first listing: its detail page is checked like every other screen.
    const listing = userPage.locator('main a[href^="/dashboard/listings/"]').first();
    await listing.waitFor();
    const listingPath = new URL(await listing.getAttribute('href'), origin).pathname;
    for (const locale of LOCALES) for (const width of WIDTHS) {
      await guestPage.setViewportSize({ width, height: 800 });
      await userPage.setViewportSize({ width, height: 800 });
      for (const path of PUBLIC_VIEWS) await visit(guestPage, path, locale, width, 'public');
      for (const path of [...APP, listingPath, `${listingPath}?tab=history`]) await visit(userPage, path, locale, width, 'app');
    }
    // The width sweep of every public and sign-in page: five languages, 320 to 1440 px.
    const faces = new Map();
    for (const locale of ALL_LOCALES) for (const path of PUBLIC_VIEWS) await sweepPublic(guestPage, origin, path, locale, findings, faces);
    await ruleTableWithoutScripts(browser, origin, findings);
  } finally {
    writeFileSync(`${dir}/translations.json`, JSON.stringify({ findings, results }, null, 2));
    await guest.close();
  }
  console.log(`Translations: ${results.length} visits and ${ALL_LOCALES.length * PUBLIC_VIEWS.length * 5} swept views, ${findings.length} findings\n${findings.slice(0, 80).join('\n')}`);
  assert.deepEqual(findings, [], 'translated-surface layout findings');
  return results;
}

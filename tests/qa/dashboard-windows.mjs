// The windows of the dashboard, judged the way a person meets them (parts `bugs` and `dialogs` of `make qa-dashboard`):
// a window, menu or panel (windowProblems), a list of options (listProblems, windowLists) and the date picker
// (pickerProblems). What is taller than its room is scrolled by a real wheel with a mouse and by a real finger in a
// context that has a touch screen (touchable); what can be pressed is pressed. `note` receives what was measured, so the
// results say whether a box had to scroll at all. Nothing here reads the value of a field: a secret is never quoted.
import assert from 'node:assert/strict';
import { pressAtCentre, settle, until } from './dashboard-kit.mjs';
import { words } from './helpers.mjs';
import { layoutProblems } from './layout-rules.mjs';

export const OPEN_WINDOW = '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]';
export const windows = (page) => page.locator(OPEN_WINDOW);
export const shown = (page, selector) => page.locator(selector).filter({ visible: true }).first();
/** A control by its id, whatever characters React put in it. */
const byId = (page, id) => page.locator(`[id="${id}"]`);

/** The same browser with a touch screen in every new context (Playwright fixes it when the context is made). */
export const touchable = (browser) => ({ newContext: (options) => browser.newContext({ ...options, hasTouch: true }) });

/** Close what is open, answering the discard question of a changed draft. */
export async function closeAll(page, locale) {
  const discard = page.getByRole('alertdialog').getByRole('button', { name: words('common', locale).actions.discard, exact: true });
  for (let tries = 0; tries < 8 && (await page.locator(`${OPEN_WINDOW}, [role="menu"][data-state="open"], [role="listbox"]`).count()); tries += 1) {
    if (await discard.isVisible().catch(() => false)) await discard.click();
    else await page.keyboard.press('Escape');
    await settle(page, 250);
  }
  assert.equal(await windows(page).count(), 0, 'a window stays open');
}

/** Choose an option of one of the app's lists by its visible name. */
export async function choose(page, trigger, name) {
  await trigger.click();
  await page.getByRole('option', { name, exact: true }).click();
}

/**
 * The topmost window (or `selector`): inside the screen, every control reachable and answering at its centre, its text
 * neither cut off nor overlapping. `inline`: a panel in the page's flow, which may stand below the fold.
 */
export async function windowProblems(page, label, selector = OPEN_WINDOW, inline = false) {
  await settle(page, 300);
  const found = await page.evaluate(async ({ selector, inline }) => {
    const out = [];
    const root = [...document.querySelectorAll(selector)].filter((element) => element.checkVisibility()).at(-1);
    if (!root) return ['no window is open'];
    for (const old of document.querySelectorAll('[data-qa-top]')) old.removeAttribute('data-qa-top');
    root.setAttribute('data-qa-top', '');
    const box = root.getBoundingClientRect();
    if (!inline && (box.left < -1 || box.top < -1 || box.right > innerWidth + 1 || box.bottom > innerHeight + 1)) out.push(`the window leaves the screen (${[box.left, box.top, box.right, box.bottom].map(Math.round)} in ${innerWidth} × ${innerHeight})`);
    const name = (element) => `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''} "${(element.getAttribute('aria-label') ?? element.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 30)}"`;
    const squashed = (element) => { const r = element.getBoundingClientRect(); return r.width <= 2 || r.height <= 2; };
    /** Hidden from sight on purpose, for a screen reader. */
    const readerOnly = (element) => { for (let node = element; node && node !== root; node = node.parentElement) { const style = getComputedStyle(node); if (style.position === 'absolute' && (style.clip !== 'auto' || style.clipPath !== 'none')) return true; } return false; };
    let checked = 0;
    const controls = [...root.querySelectorAll('button, a[href], input, textarea, [role="combobox"], [role="switch"], [role="checkbox"], [role="radio"], [role="menuitem"], h2')];
    for (const control of controls) {
      if (control.closest('[aria-hidden="true"]') || !control.checkVisibility({ visibilityProperty: true })) continue;
      let target = control;
      if (squashed(control)) {
        if (control.matches('h2') || (!control.matches('input') && readerOnly(control))) continue;
        // A visually hidden input is pressed through its label; nothing else may be too small to press.
        target = control.matches('input') ? control.closest('label') ?? (control.id ? root.querySelector(`label[for="${CSS.escape(control.id)}"]`) : null) : null;
        if (!target || squashed(target)) { out.push(`${name(control)} is too small to press`); continue; }
      }
      target.scrollIntoView({ block: 'center', inline: 'center' });
      // A script also scrolls a box that hides what overflows it; a person cannot, so such a box goes back to its start.
      for (let node = target.parentElement; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (/hidden|clip/.test(style.overflowY) && node.scrollTop) node.scrollTop = 0;
        if (/hidden|clip/.test(style.overflowX) && node.scrollLeft) node.scrollLeft = 0;
      }
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const r = target.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) { out.push(`${name(target)} cannot be brought into view (${Math.round(x)},${Math.round(y)})`); continue; }
      if (control.matches('h2')) continue;
      checked += 1;
      // A disabled control takes no press by design; any other one that lets presses through is a fault.
      if (control.matches(':disabled, [aria-disabled="true"], [data-disabled]:not([data-disabled="false"])')) continue;
      if (getComputedStyle(target).pointerEvents === 'none') { out.push(`${name(target)} takes no press (pointer-events: none)`); continue; }
      // A link over two lines has no text at the middle of its box: one answering point of its lines is enough.
      const points = [[x, y], ...[...target.getClientRects()].map((line) => [line.left + line.width / 2, line.top + line.height / 2])];
      const hits = points.map(([px, py]) => document.elementFromPoint(px, py));
      if (!hits.some((hit) => hit && (hit === target || target.contains(hit) || hit.closest('label')?.contains(target)))) out.push(`${name(target)} is covered by ${hits[0] ? name(hits[0]) : 'nothing'}`);
    }
    if (!checked) out.push('no control was found to check');
    for (const element of [root, ...root.querySelectorAll('*')]) element.scrollTop = 0;
    return out;
  }, { selector, inline });
  return [...found.map((message) => `${label}: ${message}`), ...(await layoutProblems(page, label, '[data-qa-top]'))];
}

/** A finger drawn over the box, move by move (a synthesized scroll gesture scrolls nothing in this browser build). */
async function swipe(page, { x, y, height }, direction) {
  const reach = Math.max(30, Math.min(height / 2 - 16, 200));
  const from = y + direction * reach;
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: from }] });
    for (let moved = 12; moved <= 2 * reach; moved += 12) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: from - direction * moved }] });
      await page.waitForTimeout(16);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally { await cdp.detach(); }
}

/** Longer than this, a list is proven to follow the finger and then taken to its end by the wheel. */
const SWIPES = 1200;

/**
 * Scrolls a box to its end as a person does, never by script. `hidden`: how much did not fit (0: nothing to scroll);
 * `problem`: why the end was not reached.
 */
async function scrollToEnd(page, box, touch) {
  const read = () => box.evaluate((root) => { const r = root.getBoundingClientRect(); return { top: root.scrollTop, left: root.scrollHeight - root.clientHeight - root.scrollTop, x: r.left + r.width / 2, y: r.top + r.height / 2, height: r.height }; });
  const first = await read();
  const hidden = Math.round(first.top + first.left);
  if (hidden <= 1) return { hidden: 0, problem: null };
  const wheel = async (at, direction) => { await page.mouse.move(at.x, at.y); await page.mouse.wheel(0, direction * Math.max(600, hidden)); };
  const go = async (direction, means, name) => {
    for (let tries = 0; tries < 15; tries += 1) {
      const before = await read();
      if ((direction > 0 ? before.left : before.top) <= 2) return null;
      await means(before, direction);
      await settle(page, 250);
      const after = await read();
      // A list's scroll arrow goes away at its end and its room goes to the options: the end is reached, the offset unchanged.
      if ((direction > 0 ? after.left : after.top) <= 2) return null;
      if (Math.abs(after.top - before.top) < 2) return `a ${name} does not scroll it (${Math.round(before.top)} of ${hidden} px)`;
      if (name === 'finger' && hidden > SWIPES) return null;
    }
    const end = await read();
    return (direction > 0 ? end.left : end.top) <= 2 ? null : `a ${name} leaves it at ${Math.round(end.top)} of ${hidden} px`;
  };
  const finger = (at, direction) => swipe(page, at, direction);
  const [means, name] = touch ? [finger, 'finger'] : [wheel, 'wheel'];
  // A list that opens at its end (its last option is chosen) goes to its start first.
  let problem = first.left <= 2 ? await go(-1, means, name) : null;
  problem ??= await go(1, means, name);
  if (!problem && touch && hidden > SWIPES) problem = await go(1, wheel, 'wheel');
  return { hidden, problem };
}

const measured = ({ hidden, problem }, touch) => (hidden ? `${hidden} px did not fit, ${problem ?? `scrolled to the end by ${touch ? (hidden > SWIPES ? 'finger, then wheel' : 'finger') : 'wheel'}`}` : 'fits, nothing to scroll');

/**
 * One list of options, opened by a real press and left unchanged: it stands inside the screen, a wheel or a finger takes
 * it to its last option, which answers at its centre, and Escape closes the list and nothing else. `trigger`: an element
 * handle (the window's own lists would shift a locator).
 */
export async function listProblems(page, label, trigger, { touch, note }) {
  const out = [];
  const name = await trigger.evaluate((element) => element.id || element.getAttribute('aria-label') || element.textContent.trim().slice(0, 30));
  const tag = `${label}, list "${name}"`;
  const before = await windows(page).count();
  await trigger.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await pressAtCentre(page, trigger, `${tag}: open`);
  const list = page.locator('[role="listbox"]').filter({ visible: true }).last();
  await list.waitFor({ timeout: 5_000 }).catch(() => assert.fail(`${tag}: a press opens no list`));
  await settle(page, 200);
  const scroller = (await list.locator('[data-radix-select-viewport]').count()) ? list.locator('[data-radix-select-viewport]') : list;
  const ends = () => list.evaluate((root) => {
    const shell = (root.closest('[data-radix-popper-content-wrapper]')?.firstElementChild ?? root).getBoundingClientRect();
    const options = [...root.querySelectorAll('[role="option"]')];
    const answers = (option) => {
      const r = option.getBoundingClientRect();
      const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
      if (x < shell.left || x > shell.right || y < shell.top || y > shell.bottom) return false;
      // A disabled option lets presses through by design: it only has to be in view.
      if (option.matches('[aria-disabled="true"], [data-disabled]:not([data-disabled="false"])')) return true;
      const hit = document.elementFromPoint(x, y);
      return Boolean(hit && (hit === option || option.contains(hit)));
    };
    return { count: options.length, first: options.length > 0 && answers(options[0]), last: options.length > 0 && answers(options.at(-1)), lastName: options.at(-1)?.textContent.trim().slice(0, 30), outside: shell.left < -1 || shell.top < -1 || shell.right > innerWidth + 1 || shell.bottom > innerHeight + 1, box: [shell.left, shell.top, shell.right, shell.bottom].map(Math.round).join(',') };
  });
  const open = await ends();
  if (!open.count) out.push(`${tag}: no option`);
  if (open.outside) out.push(`${tag}: leaves the screen (${open.box})`);
  const moved = await scrollToEnd(page, scroller, touch);
  note(`${tag}: ${open.count} option(s), ${measured(moved, touch)}`);
  if (moved.problem) out.push(`${tag}: ${moved.problem}`);
  if (!moved.hidden && open.count && !open.first) out.push(`${tag}: its first option does not answer at its centre`);
  if (!(await list.isVisible())) return [...out, `${tag}: scrolling closed the list`];
  const end = await ends();
  if (end.count && !end.last) out.push(`${tag}: its last option "${end.lastName}" does not answer at its centre`);
  await page.keyboard.press('Escape');
  await list.waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => out.push(`${tag}: Escape does not close the list`));
  await settle(page, 150);
  if ((await windows(page).count()) !== before) out.push(`${tag}: Escape closed more than the list`);
  return out;
}

/** Every list of options under `root` that can be used, at most `limit`; fewer than `expected` is a fault. */
export async function windowLists(page, label, expected, root, options, limit = 8) {
  const triggers = root.locator('button[role="combobox"]:not([disabled])').filter({ visible: true });
  await until(async () => (await triggers.count()) >= expected, `${label}: ${expected} list(s) of options expected`, 10_000);
  const out = [];
  for (const trigger of (await triggers.elementHandles()).slice(0, Math.max(limit, expected))) out.push(...(await listProblems(page, label, trigger, options)));
  return out;
}

/** The window height at which the calendar, about 450 px high, never fits beside its field. */
const SHORT = 460;

/**
 * Bug 4: the date picker of the field `id`, in an open window. Always: it takes the focus; its arrows stand on the row of
 * its lists; a wheel or a finger takes it to its foot, where the typed date, "Use date" and "Clear date" stand in view
 * without any help of a script; every control answers at its centre; Escape closes the picker alone. With `full` also by
 * real presses: both arrows, the month and year lists, a day, a typed date and "Clear date"; and where everything fitted,
 * the same in a window too short for it, so that every place is proven to scroll.
 */
export async function pickerProblems(page, label, id, locale, { touch, note, full = false }) {
  const t = words('common', locale).controls;
  const out = [];
  assert.ok(id, `${label}: the date field has no id`);
  const field = byId(page, id);
  const picker = page.locator('[data-date-picker]');
  const grid = picker.locator('[role="grid"]');
  const month = () => grid.getAttribute('aria-label');
  const named = (name) => picker.getByRole('button', { name, exact: true });
  const open = async () => {
    await field.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    await pressAtCentre(page, field, `${label}: open the picker`);
    await picker.waitFor();
    await settle(page, 300);
  };
  /** Escape closes the picker and leaves the window it belongs to. */
  const escape = async () => {
    const behind = await windows(page).count();
    assert.ok(behind >= 2, `${label}: the picker stands in no window`);
    await page.keyboard.press('Escape');
    await picker.waitFor({ state: 'hidden' });
    await settle(page, 150);
    if ((await windows(page).count()) !== behind - 1) out.push(`${label}: Escape closed more than the picker`);
  };
  const toFoot = async (where) => {
    const moved = await scrollToEnd(page, picker, touch);
    note(`${label}${where}: ${measured(moved, touch)}`);
    if (moved.problem) out.push(`${label}${where}: ${moved.problem}`);
    const foot = await picker.evaluate((root) => {
      const box = root.getBoundingClientRect();
      const input = root.querySelector('input');
      const controls = input ? [input, ...[...root.querySelectorAll('button')].filter((button) => input.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING)] : [];
      const away = controls.filter((control) => {
        const r = control.getBoundingClientRect();
        if (r.top < Math.max(0, box.top) - 1 || r.bottom > Math.min(innerHeight, box.bottom) + 1) return true;
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !control.matches(':disabled') && !(hit && (hit === control || control.contains(hit)));
      });
      return { count: controls.length, away: away.map((control) => control.textContent.trim() || control.tagName.toLowerCase()) };
    });
    if (foot.count !== 3) out.push(`${label}${where}: the foot holds ${foot.count} controls, not the typed date, "Use date" and "Clear date"`);
    if (foot.away.length) out.push(`${label}${where}: out of reach at the end: ${foot.away.join(', ')}`);
    return moved.hidden;
  };
  const type = async (value) => {
    const input = picker.locator('input');
    await pressAtCentre(page, input, `${label}: typed date`);
    await input.fill(value);
    await pressAtCentre(page, named(t.useDate), `${label}: Use date`);
  };
  /** The days of the month in view that can be chosen, as YYYY-MM-DD. */
  const days = () => picker.evaluate((root) => [...root.querySelectorAll('[data-day]:not([data-outside]):not([data-selected])')].filter((cell) => cell.querySelector('button:not(:disabled)')).map((cell) => cell.getAttribute('data-day')));
  const closedWith = async (what, before) => {
    await picker.waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => assert.fail(`${label}: ${what} does not close the picker`));
    const text = (await field.innerText()).trim();
    assert.notEqual(text, before, `${label}: ${what} does not change the field`);
    return text;
  };

  await open();
  if (!(await picker.evaluate((root) => root.contains(document.activeElement)))) out.push(`${label}: the focus is not in the picker`);
  const row = await picker.evaluate((root) => {
    const list = root.querySelector('[role="combobox"]').getBoundingClientRect();
    return [...root.querySelectorAll('nav button')].map((button) => { const r = button.getBoundingClientRect(); return Math.round(Math.abs(r.top + r.height / 2 - (list.top + list.height / 2))); });
  });
  if (row.length !== 2 || row.some((gap) => gap > 6)) out.push(`${label}: the arrows are not on the row of the lists (${row})`);
  let hidden = await toFoot('');
  if (!(await picker.isVisible())) return [...out, `${label}: scrolling closed the picker`];
  out.push(...(await windowProblems(page, `${label} picker`, '[data-date-picker]')));
  await type('not a date');
  await picker.getByText(t.typedDateFormat, { exact: true }).waitFor();
  if (full) {
    for (const name of [t.month, t.year]) {
      const trigger = picker.getByRole('combobox', { name, exact: true });
      out.push(...(await listProblems(page, label, await trigger.elementHandle(), { touch, note })));
      const was = await month();
      await pressAtCentre(page, trigger, `${label}: ${name}`);
      const list = page.locator('[role="listbox"]').filter({ visible: true }).last();
      await list.waitFor();
      await settle(page, 200);
      // Another value the person sees without scrolling. A rule's window may lie in one year: then there is none.
      const options = list.locator('[role="option"]:not([data-disabled]):not([data-state="checked"])');
      const at = await options.evaluateAll((all) => all.findIndex((option) => { const r = option.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return Boolean(hit && option.contains(hit)); }));
      if (at < 0) {
        assert.equal(await options.count(), 0, `${label}: no other ${name} is in view`);
        note(`${label}, list "${name}": one value only, nothing else to choose`);
        await page.keyboard.press('Escape');
      } else {
        await pressAtCentre(page, options.nth(at), `${label}: another ${name}`);
        await until(async () => (await month()) !== was, `${label}: choosing another ${name} changes the calendar`, 5_000);
      }
      await list.waitFor({ state: 'hidden' });
      await settle(page, 150);
    }
  }
  await escape();
  if (full && !hidden) {
    const size = page.viewportSize();
    await page.setViewportSize({ width: size.width, height: SHORT });
    try {
      await settle(page, 300);
      await open();
      hidden = await toFoot(` in a ${SHORT} px window`);
      if (!hidden) out.push(`${label}: the picker had nothing to scroll, not even in a ${SHORT} px window`);
      await escape();
    } finally {
      await page.setViewportSize(size);
      await settle(page, 300);
    }
  }
  if (!full) return out;

  // Both arrows, then a day of a month seen through them.
  await open();
  const empty = (await field.innerText()).trim();
  const start = await month();
  const arrows = [named(t.previousMonth), named(t.nextMonth)];
  const usable = [];
  for (const arrow of arrows) usable.push((await arrow.getAttribute('aria-disabled')) !== 'true');
  const there = usable.indexOf(true);
  assert.ok(there >= 0, `${label}: neither arrow can be pressed`);
  await pressAtCentre(page, arrows[there], `${label}: the first arrow`);
  await until(async () => (await month()) !== start, `${label}: an arrow changes the month`, 5_000);
  await pressAtCentre(page, arrows[1 - there], `${label}: the other arrow`);
  await until(async () => (await month()) === start, `${label}: the other arrow goes back`, 5_000);
  await pressAtCentre(page, arrows[there], `${label}: the first arrow again`);
  await until(async () => (await month()) !== start, `${label}: an arrow changes the month`, 5_000);
  const offered = await days();
  assert.ok(offered.length >= 2 && offered.every((day) => /^\d{4}-\d{2}-\d{2}$/.test(day)), `${label}: the days that can be chosen: ${offered.join(', ') || 'none'}`);
  await pressAtCentre(page, picker.locator(`[data-day="${offered[Math.floor(offered.length / 2)]}"] button`), `${label}: a day`);
  const chosen = await closedWith('a day', empty);
  // A typed day that can be chosen too.
  await open();
  const others = await days();
  assert.ok(others.length, `${label}: the picker does not open on the chosen month`);
  await type(others[0]);
  const typed = await closedWith('a typed date', chosen);
  await open();
  await pressAtCentre(page, named(t.clearDate), `${label}: Clear date`);
  const cleared = await closedWith('Clear date', typed);
  if (cleared !== t.chooseDate) out.push(`${label}: after "Clear date" the field says "${cleared}"`);
  return out;
}

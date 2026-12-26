// Live guide acceptance matrix on the disposable `sdkdue-qa-guide` project (`make qa-guide`): every live guide of the
// build, started from its deep link, driven step by step through the card the way a person would (Do it for me, Next,
// Skip, or the lit control itself), in English and Arabic at 1440 × 900, 1094 × 807 and 390 × 844 and in French, German
// and Spanish at 1440 × 900. Every press is a real `page.mouse` press at the control's centre. The eight failure rules
// (docs/frontend.md, each problem carries its tag):
//   [R1 forward]  the step offers no way forward;
//   [R2 loop]     the same step shown more than twice, or more presses than four per step;
//   [R3 press]    `elementFromPoint` at a card button's centre is not that button;
//   [R4 place]    the card overlaps the target's box grown by 8 px, leaves the viewport or stands less than 8 px from its edge;
//   [R5 dim]      the dim rule (lit centre reaches the page, a dim band reaches the dim);
//   [R6 dialog]   a guide node takes room in a dialog's flow, or the dialog's accessible name holds the card's words;
//   [R7 idle]     the guide goes silently idle (no card, no done card, no move);
//   [R8 beside]   a floating card whose target is on screen stands more than 96 px from it (the
//                 card opened in the middle of the screen instead of beside its target);
//   [R9 count]    "Step N of M" is missing or changes its M during the run (away card included), differs from the
//                 picker's "M steps", or a full run's last card is not "M of M" (1 of 10 → 2 of 9 → ended at 5).
// It also proves:
//   - the counter moved by exactly one (or past steps the page passed by design);
//   - focus is in the card (or in a keyboard step's field);
//   - the buttons match the step: a commit step has neither Next nor "Do it for me", only a `nav`/`tab`/`open`
//     target may offer "Do it for me".
// A second run of every guide with a commit step answers "I'll do it later" there and proves no write left the page.
// Each run signs in to an account of its own with the demo portfolio (`tests/qa/seed.ts`), so the listings, keys and
// channels one run writes never change what the next run finds. Fixture data only; nothing here touches production.
import { signIn } from './guide-session.mjs';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const RUNS = [
  { lng: 'en', width: 1440, height: 900 },
  { lng: 'en', width: 1094, height: 807 },
  { lng: 'en', width: 390, height: 844 },
  { lng: 'ar', width: 1440, height: 900 },
  { lng: 'ar', width: 1094, height: 807 },
  { lng: 'ar', width: 390, height: 844 },
  { lng: 'fr', width: 1440, height: 900 },
  { lng: 'de', width: 1440, height: 900 },
  { lng: 'es', width: 1440, height: 900 },
];
/** The run where the "I'll do it later" pass happens. */
const LATER_RUN = (run) => run.lng === 'en' && run.width === 1440;
/** One guide run's hard deadline: a run past it fails as [R7 idle] and the matrix goes on. */
const RUN_DEADLINE_MS = 5 * 60_000;
/** The fixture account of a run (`tests/qa/seed.ts`: `guide-m-<lng>-<width>`, and one for the later run). */
const runAccount = (run, mode) => (mode === 'later' ? 'guide-m-later@example.test' : `guide-m-${run.lng}-${run.width}@example.test`);
// Commits the full run does not perform, with the reason (none today: every run has an account of its own).
const NO_COMMIT = {};
const WRITE = /\/api\/(trpc|v1)\//;
/** Select fields whose guide names the choice: the option to pick, by its index in the list (the words are translated). */
const OPTION_INDEX = {
  // Email: the one type that needs no outside address (the fixture stack reaches no vendor).
  'channel-form.type': 0,
  // Requested: an approved extension also asks for its end date, which the guide points at only when it is shown.
  'extension-form.state': 0,
  // Full access: the key the build-pipeline step needs.
  'api-key-dialog.scope': 1,
};
// POSTs that store nothing: the app storing a new account's language on its first dashboard visit (with or without a
// guide), and the CSV preview (a mutation because the file can be large; `previewImport` writes nothing).
const READ_ONLY_POSTS = ['engagement.syncLocale', 'import.preview'];
// Fields left as they are.
const KEEP = new Set([]);
// What a step asks of the person beyond its own control.
const STEP_ACTIONS = {
  // "Enter a number ... and select Add reminder, or remove a stage with its cross": the person changes the plan here,
  // in the lit stages (the Save of the next step is offered only once something changed), then Next.
  'set-reminder-stages-and-a-channel:stages': async (page) => {
    const days = page.locator('[data-guide="reminders.stages"] input[inputmode="numeric"]').filter({ visible: true }).first();
    if (await days.isDisabled().catch(() => true)) await press(page.locator('[data-guide="reminders.stages"] button[aria-label]').filter({ visible: true }).first());
    else {
      // On a phone the field may stand under the docked card: the person scrolls it to the middle first.
      await days.evaluate((node) => node.scrollIntoView({ block: 'center', inline: 'nearest' }));
      await page.waitForTimeout(150);
      await press(days);
      await days.fill('45');
      await days.press('Enter');
    }
    await page.waitForTimeout(300);
    await press(page.locator('[data-guide-card] [data-guide-next]'));
  },
  // "Select Copy and store the key somewhere safe, then select Done."
  'push-from-ci-with-an-api-key:copy': async (page) => {
    await press(page.locator('[data-guide="api-key-dialog.secret"] button').last());
    const window = page.locator('[role="dialog"][data-state="open"]').last();
    await press(window.locator('button:not([data-overlay-close]):not([data-guide-layer] button)').last());
  },
};

/** Scrolls a control the step does not point at to the middle of its scroll box, as a person brings it into reach. */
async function centre(page, selector) {
  await page.locator(selector).filter({ visible: true }).first().evaluate((node) => node.scrollIntoView({ block: 'center', inline: 'nearest' })).catch(() => {});
  await page.waitForTimeout(100);
}

/** A commit step whose form holds a field the guide does not walk (the email channel's recipients). */
const COMMIT_FORMS = {
  'set-reminder-stages-and-a-channel:create': async (page) => {
    const recipients = page.locator('#channel-recipients, [role="dialog"][data-state="open"] textarea').filter({ visible: true }).first();
    if (!(await recipients.count()) || await recipients.isDisabled().catch(() => true) || (await recipients.inputValue())) return;
    await centre(page, '[role="dialog"][data-state="open"] textarea');
    await press(recipients);
    await recipients.fill('release-team@example.com');
    await page.waitForTimeout(300);
  },
};

/**
 * A commit that stays disabled until the form changed (an edit form's Save): the person changes what they came to
 * change first.
 */
async function editBeforeCommit(page, target) {
  const button = page.locator(`[data-guide="${target}"]`).filter({ visible: true }).first();
  if (!(await button.isDisabled().catch(() => false))) return;
  const scope = button.locator('xpath=ancestor::form[1]');
  const root = (await scope.count()) ? scope : page.locator('[role="tabpanel"][data-state="active"], [role="dialog"][data-state="open"]').last();
  const input = root.locator('input[type="text"]:not([readonly]):not([disabled]), input:not([type]):not([readonly]):not([disabled])').filter({ visible: true }).first();
  if (!(await input.count())) return;
  const value = await input.inputValue();
  await input.fill(value.endsWith(' 2') ? value.slice(0, -2) : `${value} 2`);
  await page.waitForTimeout(300);
}

export { signIn };

/** A package-name segment from the run's tag: lower-case letters and digits, starting with a letter. */
const segment = (tag) => `g${tag.toLowerCase().replace(/[^a-z0-9]/g, '')}`;

/** What a field step needs typed, chosen or ticked to hold a value: unique per run, fixture data only. */
function fieldValue(target, tag) {
  switch (target) {
    case 'listing-form.package': return `com.example.${segment(tag)}`;
    case 'listing-form.target-sdk': return '35';
    case 'evidence-form.url': return 'https://example.com/guide/pull/1';
    case 'evidence-form.target-sdk': return '36';
    case 'register.prepared-for': return 'Harbor Group';
    case 'import.csv': return [
      'package_name,title,client,owner,owner_email,form_factor,target_sdk,version_code,version_name,bundle_date',
      `com.example.${segment(tag)}.csv,Guide import ${tag},Harbor Group,Sam Example,sam@example.com,phone_tablet,35,210,2.1.0,2026-09-01`,
    ].join('\n');
    default: return `Guide ${tag}`;
  }
}

/** The card as the person sees it. */
/** The step a step card shows: by its id, else (an older card) by its number. */
function stepOf(guide, state) {
  return (state.stepId && guide.steps.find((one) => one.id === state.stepId)) || guide.steps[state.n - 1];
}

export function cardState(page) {
  return page.evaluate(() => {
    const card = document.querySelector('[data-guide-card]');
    if (!card) return null;
    const count = card.querySelector('[data-guide-count]')?.textContent ?? '';
    const numbers = (count.match(/\d+/g) ?? []).map(Number);
    const has = (attribute) => Boolean(card.querySelector(`[${attribute}]`));
    return {
      kind: card.getAttribute('data-guide-card'),
      // The step's id (the counter leaves steps the page passed out of N and M, so N is not the step's index).
      stepId: card.getAttribute('data-guide-step'),
      mode: card.getAttribute('data-mode'),
      n: numbers[0] ?? null,
      total: numbers[1] ?? null,
      commit: card.hasAttribute('data-commit'),
      title: card.querySelector('h2')?.textContent ?? '',
      later: card.hasAttribute('data-later') || card.hasAttribute('data-guide-paused') || has('data-guide-done-later'),
      alreadyDone: has('data-guide-already-done'),
      buttons: { do: has('data-guide-do'), next: has('data-guide-next'), skip: has('data-guide-skip'), later: has('data-guide-later'), take: has('data-guide-take-me'), back: has('data-guide-back-to-step') },
      focusIn: card.contains(document.activeElement),
      active: (() => { const element = document.activeElement; return element ? `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''}${element.getAttribute('data-guide') ? `[${element.getAttribute('data-guide')}]` : ''} "${(element.getAttribute('aria-label') ?? element.textContent ?? '').trim().slice(0, 30)}"` : 'none'; })(),
      ring: document.querySelector('[data-guide-ring]')?.getAttribute('data-target') ?? null,
    };
  });
}

/**
 * Presses a page control as a person does: brought into view, then one press at its centre (no retry that would
 * scroll it back into view after the guide moved on). What the press hit is in the press log.
 */
async function personPress(page, selector) {
  return press(page.locator(selector).filter({ visible: true }).first(), selector);
}

/**
 * One real press (`page.mouse`) at a control's centre, after it is visible and scrolled into view; no retry. The press
 * must land on the control, or the run fails ([R3 press]).
 */
export async function press(control, name = 'a control') {
  const page = control.page();
  const selector = name;
  page.__presses = (page.__presses ?? 0) + 1;
  await control.waitFor({ state: 'visible', timeout: 10_000 });
  await control.scrollIntoViewIfNeeded().catch(() => {});
  // A person presses a control once it stands still (a dialog sliding in moves it for a few frames). The box, its
  // centre and the hit test are read in one page turn: measured from the test and hit-tested in a later round trip,
  // a layout change in between was reported as a cover over a stale centre.
  const point = await control.evaluate(async (element) => {
    const read = () => element.getBoundingClientRect();
    let box = read();
    for (let tries = 0; tries < 10; tries += 1) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      const again = read();
      const still = Math.abs(again.x - box.x) < 0.5 && Math.abs(again.y - box.y) < 0.5 && Math.abs(again.width - box.width) < 0.5;
      box = again;
      if (still) break;
    }
    if (!box.width || !box.height) return null;
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    // The press must land on the control: a dim, the card or anything else over its centre fails the run.
    const hit = document.elementFromPoint(x, y);
    const lands = hit && (hit === element || element.contains(hit) || (hit.tagName === 'LABEL' && hit.contains(element))) ? '' : (hit ? `${hit.tagName.toLowerCase()}${[...hit.attributes].filter((a) => a.name.startsWith('data-')).map((a) => `[${a.name}]`).join('')}${element.matches(':disabled') ? ' (the control is disabled)' : ''}` : 'nothing');
    return { x, y, lands, at: `${Math.round(box.left)},${Math.round(box.top)} ${Math.round(box.width)}×${Math.round(box.height)}` };
  });
  if (!point) throw new Error(`${selector} has no box`);
  if (point.lands) throw new Error(`[R3 press] ${selector} is covered at its centre by ${point.lands} (control at ${point.at})`);
  await page.mouse.click(point.x, point.y);
}

/**
 * Presses a button of the card of step `n` only: when the step moved on by itself between reading the card and the
 * press, nothing is pressed (a press landing on the next step's card would do that step instead).
 */
async function pressOn(page, n, button) {
  page.__mark?.(`press ${button} on step ${n}`);
  return cardPress(page, `[data-guide-card][data-step="${n}"] [${button}]`);
}

/**
 * One real press at the centre of a card button. [R3]: what `elementFromPoint` finds there must be that button (or
 * inside it); otherwise the press is not made and the problem is kept for the step.
 */
/** Waits until no notification is on screen (their timers are finite; at most 10 s). */
async function waitForToasts(page) {
  await page.waitForFunction(() => !document.querySelector('[data-sonner-toast]'), null, { timeout: 10_000 }).catch(() => {});
  await page.waitForTimeout(300);
}

async function cardPress(page, selector, retried = false) {
  const control = page.locator(selector).first();
  if (!(await control.count())) return false;
  const point = await control.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const hit = document.elementFromPoint(x, y);
    const name = (node) => (node instanceof Element ? `${node.tagName.toLowerCase()}${[...node.attributes].filter((a) => a.name.startsWith('data-guide')).map((a) => `[${a.name}]`).join('')}` : 'nothing');
    return { x, y, ok: Boolean(hit && (hit === element || element.contains(hit))), hit: name(hit), toast: Boolean(hit?.closest('[data-sonner-toast]')), inView: x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight };
  }).catch(() => null);
  if (!point) return false;
  // A notification that came after the card was placed stands above it by design and leaves within seconds: the
  // person waits for it (noted, never silently), then presses.
  if (point.toast && !retried) {
    page.__notes = [...(page.__notes ?? []), `a notification stood on the card's ${selector.replace(/^.*\[/, '[')} until it left`];
    await waitForToasts(page);
    return cardPress(page, selector, true);
  }
  if (!point.inView || !point.ok) {
    (page.__pressProblems ??= []).push(`[R3 press] ${selector.replace(/^.*\[/, '[')} at its centre hits ${point.inView ? point.hit : 'outside the viewport'}`);
    return false;
  }
  page.__presses = (page.__presses ?? 0) + 1;
  await page.mouse.click(point.x, point.y);
  return true;
}

/** Records every change of the card's counter and of the focus, for a step that would not move on. */
const startTrace = (page) => page.evaluate(() => {
  window.__guideTrace?.();
  const log = [];
  const t0 = performance.now();
  const at = () => Math.round(performance.now() - t0);
  const describe = (element) => (element instanceof Element ? `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''}${element.getAttribute('data-guide') ? `[${element.getAttribute('data-guide')}]` : ''}${[...element.attributes].filter((a) => a.name.startsWith('data-guide-')).map((a) => `[${a.name}]`).join('')}` : String(element));
  let last = '';
  const look = () => {
    const now = document.querySelector('[data-guide-count]')?.textContent ?? 'none';
    if (now !== last) { log.push(`${at()} card ${now}`); last = now; }
  };
  const observer = new MutationObserver(look);
  observer.observe(document.body, { subtree: true, childList: true, characterData: true });
  look();
  const events = ['pointerdown', 'click', 'focusin', 'focusout', 'change'];
  const record = (event) => log.push(`${at()} ${event.type} ${describe(event.target)}${event.relatedTarget ? ` -> ${describe(event.relatedTarget)}` : ''}`);
  for (const type of events) document.addEventListener(type, record, true);
  window.__guideTrace = () => { observer.disconnect(); for (const type of events) document.removeEventListener(type, record, true); return log.slice(0, 60); };
}).catch(() => {});
const stopTrace = (page) => page.evaluate(() => window.__guideTrace?.() ?? []).catch(() => []);

async function settledGeometry(page) {
  const rects = () => page.evaluate(() => ['[data-guide-card]', '[data-guide-ring]'].map((selector) => {
    const box = document.querySelector(selector)?.getBoundingClientRect();
    return box ? [Math.round(box.x), Math.round(box.y), Math.round(box.width), Math.round(box.height)].join() : '';
  }).join('|')).catch(() => '');
  let last = await rects();
  for (let tries = 0; tries < 20; tries += 1) {
    await page.waitForTimeout(150);
    const now = await rects();
    if (now === last) break;
    last = now;
  }
  return geometry(page);
}

/** The geometry rules of one step: lit centre to the page, dim to the dim, the card clear of the lit area and row. */
function geometry(page) {
  return page.evaluate(() => {
    const rect = (element) => element?.getBoundingClientRect();
    const overlap = (a, b) => a && b && a.width > 0 && b.width > 0 && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    const card = document.querySelector('[data-guide-card]');
    const ring = document.querySelector('[data-guide-ring]');
    const problems = [];
    if (ring) {
      const box = rect(ring);
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      if (x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight) {
        const hit = document.elementFromPoint(x, y);
        if (hit?.closest('[data-guide-dim], [data-guide-card]')) problems.push('[R5 dim] the lit area\'s centre is covered by the guide');
      }
      const show = (r) => r ? `[${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}×${Math.round(r.height)}]` : '-';
      // The shown element of that name, as the runtime finds it (a hidden copy, the sidebar's on a phone, has no box).
      const target0 = [...document.querySelectorAll(`[data-guide="${ring.getAttribute('data-target')}"]`)].find((node) => { const r = node.getBoundingClientRect(); return r.width > 0 && r.height > 0; }) ?? null;
      // A target that cannot fit beside the card (taller or wider than the viewport less the card) is measured by its
      // lit part, the ring: by design its top stays lit and the card stands in the band left free.
      const whole = target0 ? rect(target0) : box;
      const cardBox = rect(card);
      // The room under the app's sticky header (`--header-height`, as the runtime reads it).
      // Measured where it is drawn (the custom property is in rem).
      const header = Math.max(0, document.querySelector('[data-app-header]')?.getBoundingClientRect().bottom ?? 0);
      // Beside it means beside where it stands (a page never scrolls sideways): room at its start or end edge.
      const besideRoom = cardBox ? Math.max(whole.left - 8, innerWidth - whole.right - 8) : 0;
      const fits = !cardBox || (whole.height + 16 <= innerHeight - header - cardBox.height || besideRoom >= cardBox.width);
      // A ring shorter than the target is the runtime's lit part of a target too tall for it and the card (`fitCutout`):
      // measured by that part, as designed (the walk's own arithmetic left out the card's gap and margin).
      const trimmed = Boolean(box && whole && box.height + 1 < whole.height + 8);
      const own = fits && !trimmed ? whole : box;
      const ownGrown = { left: own.left - 8, top: own.top - 8, right: own.right + 8, bottom: own.bottom + 8, width: own.width + 16, height: own.height + 16 };
      // The rule is the target's own box grown by 8 px (the ring stands 4 px outside the target, so ring + 8 would ask 12).
      if (overlap(rect(card), ownGrown)) {
        // What the guide placed against: its ring (the lit target), the open lists and windows, the pointer's hold.
        const ring = document.querySelector('[data-guide-ring]');
        const lists = [...document.querySelectorAll('[role="listbox"], [role="menu"], [role="dialog"][data-state="open"]:not([data-guide-card])')].map((one) => `${one.getAttribute('role')} ${show(rect(one))}`).join(', ');
        problems.push(`[R4 place] the card ${show(rect(card))} overlaps the target ${show(own)} + 8 px in a ${innerWidth}×${innerHeight} view (ring ${ring ? show(rect(ring)) : 'none'}; open: ${lists || 'none'}; card hovered ${card.matches(':hover')}; focus in target ${own && document.activeElement ? Boolean(document.activeElement.closest('[data-guide]')) : false})`);
      }
      // [R8 beside]: a floating card stands beside its lit target (its gap and the clearances it keeps), never
      // somewhere in the middle of the screen. A target out of view, or too large for the card beside it, is exempt.
      const cardRect = rect(card);
      const ringOnScreen = box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth;
      if (cardRect && card.getAttribute('data-mode') === 'floating' && ringOnScreen && fits && !trimmed) {
        const gap = Math.max(0, own.left - cardRect.right, cardRect.left - own.right, own.top - cardRect.bottom, cardRect.top - own.bottom);
        if (gap > 96) problems.push(`[R8 beside] the card ${show(cardRect)} stands ${Math.round(gap)} px from its target ${show(own)} in a ${innerWidth}×${innerHeight} view`);
      }
      const target = document.querySelector(`[data-guide="${ring.getAttribute('data-target')}"]`);
      // The runtime's own notion of a row (`ROW_SELECTOR` in lib/guide/dom.ts).
      const row = target?.parentElement?.closest('[role="tablist"], [role="toolbar"], tr, [role="row"], li');
      if (row && overlap(rect(card), rect(row))) problems.push('[R4 place] the card overlaps the target\'s row');
    }
    if (card) {
      // [R3 press]: every button of the card answers a press at its centre.
      // A disabled button takes no press (no pointer events): nothing to hit.
      for (const button of card.querySelectorAll('button:not(:disabled)')) {
        const own = rect(button);
        if (!own || own.width === 0) continue;
        const hit = document.elementFromPoint(own.left + own.width / 2, own.top + own.height / 2);
        if (!hit || !(hit === button || button.contains(hit))) problems.push(`[R3 press] the card's "${(button.textContent ?? '').trim().slice(0, 30)}" is covered at its centre by ${hit?.closest('[data-sonner-toast]') ? 'a notification ' : ''}${hit ? `${hit.tagName.toLowerCase()}${[...hit.attributes].filter((a) => a.name.startsWith('data-guide')).map((a) => `[${a.name}]`).join('')}` : 'nothing (outside the view)'}`);
      }
      const box = rect(card);
      if (box.left < -1 || box.top < -1 || box.right > innerWidth + 1 || box.bottom > innerHeight + 1) problems.push(`[R4 place] the card [${Math.round(box.left)},${Math.round(box.top)} ${Math.round(box.width)}×${Math.round(box.height)}] leaves the ${innerWidth}×${innerHeight} viewport`);
      // No card touches an edge — 8 px clear on every side (a docked phone sheet too), in both directions.
      else if (box.left < 7.5 || box.top < 7.5 || box.right > innerWidth - 7.5 || box.bottom > innerHeight - 7.5) problems.push(`[R4 place] the card [${Math.round(box.left)},${Math.round(box.top)} ${Math.round(box.width)}×${Math.round(box.height)}] stands less than 8 px from an edge of the ${innerWidth}×${innerHeight} viewport`);
    }
    // [R6 dialog]: in every open dialog, a guide node is out of its flow, and its accessible name holds none of the card.
    const words = (card?.textContent ?? '').trim();
    for (const dialog of document.querySelectorAll('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')) {
      for (const node of dialog.querySelectorAll('[data-guide-layer], [data-guide-card], [data-guide-live]')) {
        if (node.parentElement?.closest('[data-guide-layer]') && node.parentElement.closest('[data-guide-layer]') !== node) continue;
        const position = getComputedStyle(node).position;
        if (position !== 'absolute' && position !== 'fixed' && getComputedStyle(node).display !== 'none') problems.push(`[R6 dialog] a guide node (${node.tagName.toLowerCase()}) is in the dialog's flow (position ${position})`);
      }
      const ids = (dialog.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean);
      const name = dialog.getAttribute('aria-label') ?? ids.map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
      if (ids.some((id) => document.getElementById(id)?.closest('[data-guide-layer]'))) problems.push('[R6 dialog] the dialog is named by a guide node');
      else if (words && name.includes(words.slice(0, 40))) problems.push('[R6 dialog] the dialog\'s accessible name holds the card\'s words');
    }
    const dim = [...document.querySelectorAll('[data-guide-dim]')].map(rect).find((box) => box.width > 8 && box.height > 8);
    if (dim) {
      const hit = document.elementFromPoint(dim.left + dim.width / 2, dim.top + dim.height / 2);
      // A notification stands above the dim by design (it is never covered by the guide): a point under it is not one.
      if (!hit?.closest('[data-guide-dim], [data-guide-card], [data-sonner-toaster]')) problems.push('[R5 dim] a point in the dim does not reach the dim');
    }
    return problems;
  });
}

export async function changed(page, before, timeout = 20_000) {
  // The ring's target counts: through an opener (a menu, the phone drawer) the step stays while the ring moves on.
  const key = (state) => (state ? `${state.kind}|${state.n}|${state.stepId}|${state.title}|${state.buttons.next}|${state.buttons.do}|${state.buttons.skip}|${state.ring}` : 'none');
  const start = Date.now();
  // No card while a link loads the next page (the guide comes back with the page): a change only once it stays away.
  let goneSince = 0;
  while (Date.now() - start < timeout) {
    const now = await cardState(page).catch(() => null);
    if (now === null && before !== null) {
      goneSince ||= Date.now();
      // A full page load on a loaded host (the app shell, the session, the guide's own chunk) can take longer than 5 s.
      if (Date.now() - goneSince >= 12_000) return null;
    } else {
      goneSince = 0;
      if (key(now) !== key(before)) return now;
    }
    await page.waitForTimeout(150);
  }
  return null;
}

/**
 * Chooses an option of an open list. On a phone the docked card can stand on part of a tall list (it cannot also clear
 * the lit control under it): an option under the card is chosen as a person reaches it there, by typing its first
 * letters and Enter (the list's own type-ahead).
 */
async function chooseOption(option) {
  const page = option.page();
  await option.scrollIntoViewIfNeeded().catch(() => {});
  const underCard = await option.evaluate((element) => {
    const r = element.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return Boolean(hit?.closest('[data-guide-layer], [data-guide-card]'));
  }).catch(() => false);
  if (!underCard) return press(option);
  const label = ((await option.textContent()) ?? '').trim();
  await page.keyboard.type(label.slice(0, 4));
  await page.keyboard.press('Enter');
  page.__notes = [...(page.__notes ?? []), `an option under the phone card ("${label.slice(0, 30)}") was chosen by typing`];
}

/** Brings a field step's target to a value: types, picks the first other option, or ticks. */
export async function fill(page, target, tag, guideId = '') {
  const root = page.locator(`[data-guide="${target}"]`).filter({ visible: true }).first();
  await root.scrollIntoViewIfNeeded().catch(() => {});
  const tagName = await root.evaluate((element) => element.tagName.toLowerCase());
  const role = await root.getAttribute('role');
  // Radix's switch, checkbox and select keep a hidden native input beside the control (aria-hidden, no pointer events).
  const input = ['input', 'textarea'].includes(tagName) ? root : root.locator('input:not([type="hidden"]):not([aria-hidden="true"]), textarea').first();
  // A group of choices (the register's format): the first one not chosen.
  const radios = root.locator('[role="radio"], input[type="radio"]:not([aria-hidden="true"])').filter({ visible: true });
  if (await radios.count()) {
    const free = await radios.evaluateAll((items) => items.findIndex((item) => item.getAttribute('aria-checked') !== 'true' && !(item instanceof HTMLInputElement && item.checked)));
    if (free >= 0) await press(radios.nth(free));
    return;
  }
  const nativeToggle = tagName === 'input' && ['checkbox', 'radio'].includes(await root.getAttribute('type') ?? '');
  // A wrapper whose only field is a native check box (a label around it) is ticked too, never typed into.
  const innerToggle = !nativeToggle && (await input.count()) > 0 && ['checkbox', 'radio'].includes(await input.getAttribute('type').catch(() => '') ?? '');
  if (nativeToggle || innerToggle || role === 'switch' || role === 'checkbox' || (await root.locator('[role="switch"], [role="checkbox"], input[type="checkbox"]').count()) > 0 && (await input.count()) === 0) {
    const toggle = nativeToggle || role === 'switch' || role === 'checkbox' ? root : innerToggle ? input : root.locator('[role="switch"], [role="checkbox"], input[type="checkbox"]').first();
    // Every switch step asks for "on" (`valid: "checked"`): one already on is left as it is (a later run of the same
    // account finds it on), and the card offers Next.
    const on = await toggle.evaluate((element) => element.getAttribute('aria-checked') === 'true' || element.getAttribute('data-state') === 'checked' || (element instanceof HTMLInputElement && element.checked));
    if (!on) await press(toggle);
    return;
  }
  if (role === 'combobox' || (await root.locator('[role="combobox"]').count()) > 0 && (await input.count()) === 0) {
    const box = role === 'combobox' ? root : root.locator('[role="combobox"]').first();
    await press(box);
    const options = page.getByRole('option');
    await options.first().waitFor();
    const count = await options.count();
    const index = OPTION_INDEX[`${guideId}:${target}`] ?? OPTION_INDEX[target];
    if (index !== undefined && index < count) {
      const match = options.nth(index);
      if ((await match.getAttribute('aria-selected')) === 'true' || (await match.getAttribute('data-state')) === 'checked') await page.keyboard.press('Escape');
      else await chooseOption(match);
      await page.waitForTimeout(300);
      return;
    }
    // The first option a person can choose other than the one already chosen (a disabled one, an unverified
    // provider, takes no press).
    const pick = await options.evaluateAll((items) => {
      const usable = items.map((item, index) => ({ item, index })).filter(({ item }) => item.getAttribute('aria-disabled') !== 'true' && !['', 'true'].includes(item.getAttribute('data-disabled') ?? 'absent'));
      const free = usable.filter(({ item }) => item.getAttribute('aria-selected') !== 'true' && item.getAttribute('data-state') !== 'checked');
      // A list's first item is often its "none" choice ("Choose a provider"): a real one after it comes first.
      const other = free.find(({ index }) => index > 0);
      // A real choice is already made and the only other one is the list's "none": it is kept (-1: leave it).
      const chosen = usable.find(({ item }) => !free.some((entry) => entry.item === item));
      if (!other && chosen && chosen.index > 0) return -1;
      return (other ?? free[0] ?? usable[0])?.index ?? 0;
    });
    const labels = await options.evaluateAll((items) => items.map((item) => `${(item.textContent ?? '').trim().slice(0, 24)}${item.getAttribute('aria-disabled') === 'true' || ['', 'true'].includes(item.getAttribute('data-disabled') ?? 'absent') ? ' (disabled)' : ''}${item.getAttribute('data-state') === 'checked' ? ' (chosen)' : ''}`));
    if (pick === -1) {
      await page.keyboard.press('Escape');
      page.__notes = [...(page.__notes ?? []), `${target}: kept the real choice already made [${labels.slice(0, 6).join(' | ')}${labels.length > 6 ? ' | …' : ''}]`];
      return;
    }
    await chooseOption(options.nth(count > 1 ? pick : 0));
    await page.waitForTimeout(300);
    const shows = ((await box.textContent().catch(() => '')) ?? '').trim().slice(0, 40);
    page.__notes = [...(page.__notes ?? []), `${target}: options [${labels.slice(0, 6).join(' | ')}${labels.length > 6 ? ' | …' : ''}], chose #${count > 1 ? pick : 0}, the control shows "${shows}"`];
    return;
  }
  if ((await input.count()) > 0) {
    // A person presses the field before typing (a scripted focus alone is taken back by the card in its first second).
    await press(input);
    await input.fill(fieldValue(target, tag));
    return;
  }
  await press(root);
}

export async function runGuide(options) {
  const { page, guide, run, mode, problems } = options;
  try {
    await walkGuide(options);
    for (const problem of page.__pressProblems?.splice(0) ?? []) problems.push({ guide: guide.id, lng: run.lng, width: run.width, mode, step: null, problem });
  } catch (error) {
    problems.push({ guide: guide.id, lng: run.lng, width: run.width, mode, step: null, problem: `stopped: ${String(error?.message ?? error).split('\n')[0]}` });
    await page.screenshot({ path: `/evidence/guide/matrix-failures/${guide.id}-${run.lng}-${run.width}-${mode}-error.png` }).catch(() => {});
  }
}

async function walkGuide({ page, origin, guide, run, mode, tag, problems, onStarted, report = {} }) {
  const where = `${guide.id} ${run.lng}@${run.width} ${mode}`;
  const fail = (step, problem) => problems.push({ guide: guide.id, lng: run.lng, width: run.width, mode, step, problem });
  // [R9 count]: the picker's "M steps" for this guide, read before the run.
  let pickerTotal = null;
  if (mode !== 'later') {
    await page.goto(`${origin}/dashboard`);
    const launcher = page.locator('[data-guide-launcher]').first();
    await launcher.waitFor({ state: 'visible', timeout: 20_000 }).catch(() => {});
    // With the keyboard: the button may stand aside over the page's text, and stays reachable that way.
    await launcher.focus({ timeout: 8000 }).catch(() => {});
    await page.keyboard.press('Enter').catch(() => {});
    const row = page.locator(`[data-guide-row="${guide.id}"] [data-guide-row-state]`).first();
    pickerTotal = Number(((await row.textContent({ timeout: 8000 }).catch(() => '')) ?? '').match(/\d+/)?.[0] ?? NaN);
    if (!Number.isFinite(pickerTotal)) { fail(null, '[R9 count] the picker shows no step count for the guide'); pickerTotal = null; }
    await page.keyboard.press('Escape').catch(() => {});
  }
  await page.goto(`${origin}/dashboard?guide=${guide.id}`);
  let state = await changed(page, null, 25_000);
  if (!state) { fail(null, 'the guide did not start from its deep link'); return; }
  let runTotal = null;
  let lastN = null;
  onStarted?.();
  let previous = 0;
  let previousIndex = 0;
  let postponed = false;
  // Steps the walk left without doing them (Skip, "I'll do it later", Next on a step that ends on a press).
  const notDone = [];
  // Commit steps whose control the walk pressed: a person who saved does not save again while the card moves on.
  const committed = new Set();
  // [R2 loop]: how many times each step was shown (coming back to it counts again), and the presses made.
  const shown = new Map();
  let shownLast = 0;
  let inRow = 0;
  page.__presses = 0;
  const pressBudget = guide.steps.length * 4 + 8;
  for (let guard = 0; guard < 80; guard += 1) {
    for (const problem of page.__pressProblems?.splice(0) ?? []) fail(previous || null, problem);
    if (page.__presses > pressBudget) { fail(previous || null, `[R2 loop] ${page.__presses} presses for ${guide.steps.length} steps`); return; }
    if (state.kind === 'done') {
      // A guide that ends without one counted card proved nothing about its count.
      if (runTotal === null) fail(null, '[R9 count] the guide ended without showing a step count');
      if (postponed && !state.later) fail(null, 'the done card after "I\'ll do it later" does not say the step is still to do');
      if (mode !== 'later' && !postponed && runTotal !== null && lastN !== runTotal) fail(null, `[R9 count] the last card said ${lastN} of ${runTotal}`);
      return;
    }
    // [R9 count]: one total for the whole run, the picker's, on the away card too.
    const counted = state.kind === 'away' ? previous || null : stepOf(guide, state)?.id ?? `#${state.n}`;
    if (!state.total) fail(counted, '[R9 count] the card shows no step count');
    else if (runTotal === null) {
      runTotal = state.total;
      if (pickerTotal !== null && pickerTotal !== runTotal) fail(counted, `[R9 count] the card says ${runTotal} steps, the picker ${pickerTotal}`);
    } else if (state.total !== runTotal) fail(counted, `[R9 count] the total moved from ${runTotal} to ${state.total}`);
    if (state.kind === 'away') {
      if (!state.focusIn) fail(previous, 'focus is not in the away card');
      const take = state.buttons.take ? '[data-guide-take-me]' : state.buttons.back ? '[data-guide-back-to-step]' : null;
      if (!take) { fail(previous, 'the away card offers no way back'); return; }
      if (!(await cardPress(page, `[data-guide-card] ${take}`))) { for (const problem of page.__pressProblems?.splice(0) ?? []) fail(previous, problem); return; }
      const next = await changed(page, state);
      if (!next) { fail(previous, 'the away card\'s way back did nothing'); return; }
      state = next;
      continue;
    }
    const step = stepOf(guide, state);
    const label = step?.id ?? `#${state.n}`;
    lastN = state.n;
    // "Step N of M" is fixed per account before the start: never more steps than the guide holds.
    if (state.total > guide.steps.length || state.total < 1) fail(label, `the counter says ${state.total} steps, the guide has ${guide.steps.length}`);
    // The same step again (its ring moved to the control inside an opener) is not a move of the counter.
    // The same number on the same control is the same step drawn again (its buttons changed once the page answered).
    // A guide may open past the steps the account has already done; the card then says how many it skipped.
    const skippedAtStart = previous === 0 && state.n > 1 && state.alreadyDone;
    // A step the page had already ended (its success target already shown: a setting saved before) is passed.
    // Or, by design, a step passed because the account does not have its target (`passWhenAbsent`) or because a step it
    // needs was passed: each skipped step must be one of these.
    const passedShown = state.n > previous + 1 && previous > 0 && await page.evaluate(([between, left]) => between.every((other) => (other.doneWhen && document.querySelector(`[data-guide="${other.doneWhen}"]`)) || (other.advance === 'appear' && other.appear && document.querySelector(`[data-guide="${other.appear}"]`)) || (other.passWhenAbsent && !document.querySelector(`[data-guide="${other.target}"]`)) || other.optional || (other.needs ?? []).some((id) => left.includes(id))), [guide.steps.slice(previousIndex, guide.steps.indexOf(step) < 0 ? state.n - 1 : guide.steps.indexOf(step)), notDone]).catch(() => false);
    if (passedShown) problems.push({ guide: guide.id, lng: run.lng, width: run.width, mode, step: label, note: `passed step ${previous + 1}: the page already showed its end` });
    if (state.n !== previous + 1 && state.n !== previous && !skippedAtStart && !passedShown) await page.screenshot({ path: `/evidence/guide/matrix-failures/${where.replaceAll(/[ @]/g, '-')}-${label}-counter.png` }).catch(() => {});
    if (state.n !== previous + 1 && state.n !== previous && !skippedAtStart && !passedShown) fail(label, `the counter moved from ${previous} to ${state.n} — toasts: ${await page.evaluate(() => [...document.querySelectorAll('[data-sonner-toast]')].map((toast) => toast.textContent?.trim().slice(0, 80)).join(' / ') || 'none').catch(() => '?')} — presses: ${(await page.evaluate(() => (window.__pressLog ?? []).slice(-12)).catch(() => [])).join(' | ')} — page errors: ${(await page.evaluate(() => (window.__errors ?? []).slice(-4)).catch(() => [])).join(' | ') || 'none'} @ ${new URL(page.url()).pathname}`);
    if (skippedAtStart) problems.push({ guide: guide.id, lng: run.lng, width: run.width, mode, step: label, note: `opened at step ${state.n}: the account had done the steps before` });
    previous = state.n;
    previousIndex = guide.steps.indexOf(step) + 1 || state.n;
    if (!step) { fail(label, 'no such step'); return; }
    // [R2 loop]: the same step shown more than twice in a row (each turn of this loop is one showing after a press).
    const shownKey = state.stepId ?? state.n;
    if (shownKey === shownLast) inRow += 1;
    else { inRow = 1; shownLast = shownKey; }
    shown.set(state.n, (shown.get(state.n) ?? 0) + 1);
    if (inRow > 2) { fail(label, `[R2 loop] step ${state.n} shown ${inRow} times in a row`); return; }
    await page.waitForTimeout(250);
    // The state may be a passing one: a commit's control loses its ring while its write is pending, and the card then
    // moves on. A person reads the card as it stands now: a step that moved meanwhile is taken from here.
    const fresh = await cardState(page).catch(() => null);
    if (fresh && (fresh.kind !== state.kind || fresh.n !== state.n || fresh.stepId !== state.stepId)) { state = fresh; continue; }
    // Measured once the card and the ring stand still: while the page is still laying out (a banner appearing above
    // the target) the card follows a frame later, which is not a placement fault. A fault seen once is measured again.
    let shape = await settledGeometry(page);
    if (shape.length) { await page.waitForTimeout(600); shape = await settledGeometry(page); }
    // A notification on the card (it came after the card was placed): measured again once it left, and noted.
    if (shape.some((problem) => problem.includes('covered at its centre by a notification'))) {
      problems.push({ guide: guide.id, lng: run.lng, width: run.width, mode, step: label, note: `a notification stood on the card: ${shape.find((problem) => problem.includes('by a notification'))}` });
      await waitForToasts(page);
      shape = await settledGeometry(page);
    }
    const scrolls = shape.some((problem) => problem.startsWith('[R5')) ? ` — scrolls: ${(await page.evaluate(() => (window.__scrollLog ?? []).slice(-10)).catch(() => [])).join(' | ')}` : '';
    for (const problem of shape) fail(label, `${problem}${problem.startsWith('[R5') ? scrolls : ''}`);
    if (shape.length) await page.screenshot({ path: `/evidence/guide/matrix-failures/${where.replaceAll(/[ @]/g, '-')}-${label}-geometry.png` }).catch(() => {});
    let focus = await cardState(page);
    // A fault seen once is measured again (as the geometry above): the card may be moving to the next step, mounted
    // again in its window, and the runtime takes the focus back within a few frames. A step that moved meanwhile is
    // taken from there.
    if (!focus?.focusIn) {
      await page.waitForTimeout(500);
      const again = await cardState(page).catch(() => null);
      if (again && (again.kind !== state.kind || again.n !== state.n || again.stepId !== state.stepId)) { state = again; continue; }
      focus = again ?? focus;
    }
    // The step's control in an open menu: the focus stays in that menu (Radix closes a menu the focus leaves, and the
    // guide never patches Radix); the card still says what to choose. Anything else is a failure.
    const inMenu = !focus?.focusIn && await page.evaluate(() => {
      const target = document.querySelector(`[data-guide="${document.querySelector('[data-guide-ring]')?.getAttribute('data-target')}"]`);
      const menu = target?.closest('[role="menu"][data-state="open"]');
      if (menu && menu.contains(document.activeElement)) return true;
      // The pop-over the step's control opened (Radix closes a pop-over the focus leaves, like a menu).
      const opened = target?.getAttribute('aria-expanded') === 'true' ? document.getElementById(target.getAttribute('aria-controls') ?? '') : null;
      return Boolean(opened && opened.contains(document.activeElement));
    }).catch(() => false);
    // On a keyboard (field) step the focus is in the step's control, or stays in the field the person is in.
    // On any step the runtime leaves the focus in a text field the person was typing in (it never pulls it out).
    const keyboardFocus = !focus?.focusIn && await page.evaluate((name) => {
      const active = document.activeElement;
      if (!(active instanceof Element)) return false;
      if (active.closest(`[data-guide="${name}"]`)) return true;
      // The control the ring lights for the step (the opener of a menu that holds it): the focus is on the step's way in.
      const lit = document.querySelector('[data-guide-ring]')?.getAttribute('data-target');
      if (lit && active.closest(`[data-guide="${lit}"]`)) return true;
      return active.matches('input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]), textarea, select, [contenteditable="true"], [role="combobox"], [role="textbox"]');
    }, step.target).catch(() => false);
    if (inMenu) problems.push({ guide: guide.id, lng: run.lng, width: run.width, mode, step: label, note: 'focus stays in the open menu or pop-over that holds or is the step\'s control' });
    else if (keyboardFocus) { /* the focus moved with the keyboard */ }
    else if (!focus?.focusIn) fail(label, `focus is not in the card but on ${focus?.active} (inside ${await page.evaluate(() => { const names = []; for (let node = document.activeElement; node; node = node.parentElement) if (node.getAttribute?.('data-guide')) names.push(node.getAttribute('data-guide')); return names.join(' < ') || 'no target'; }).catch(() => '?')}; ring on ${await page.evaluate(() => document.querySelector('[data-guide-ring]')?.getAttribute('data-target') ?? 'none').catch(() => '?')}; ${await page.evaluate(([target, opener]) => { const seen = (name) => { if (!name) return '-'; const all = [...document.querySelectorAll(`[data-guide="${name}"]`)]; return `${name}×${all.length}${all.map((element) => { const box = element.getBoundingClientRect(); return `[${Math.round(box.x)},${Math.round(box.y)} ${Math.round(box.width)}×${Math.round(box.height)}${element.closest('[hidden], [aria-hidden="true"]') ? ' hidden' : ''}]`; }).join('')}`; }; const card = document.querySelector('[data-guide-card]'); return `card ${card ? `${card.getAttribute('data-mode')} step=${card.getAttribute('data-guide-step') ?? '-'} buttons=[${[...card.querySelectorAll('button')].map((button) => [...button.attributes].map((attribute) => attribute.name).filter((name) => name.startsWith('data-guide')).join('+') || 'button').join(',')}]` : 'none'}; target ${seen(target)}; opener ${seen(opener)}; at ${location.pathname}${location.search}`; }, [(focus && stepOf(guide, focus))?.target, (focus && stepOf(guide, focus))?.opener]).catch(() => '?')}) — focus moves: ${(await page.evaluate(() => (window.__focusLog ?? []).slice(-16).map((line) => line.split(' < ')[0])).catch(() => [])).join(' | ')}`);
    if (state.commit !== step.commit) fail(label, `the card's commit mark (${state.commit}) differs from the step (${step.commit})`);
    if (step.commit && (state.buttons.next || state.buttons.do)) fail(label, 'a commit step offers Next or "Do it for me"');
    if (step.commit && !state.buttons.later) fail(label, 'a commit step offers no "I\'ll do it later"');
    if (state.buttons.do && !['nav', 'tab', 'open'].includes(step.kind ?? 'nav')) fail(label, `"Do it for me" on a ${step.kind} target`);

    let action;
    const doAction = async () => { if (!(await pressOn(page, state.n, 'data-guide-do'))) throw new Error('"Do it for me" could not be pressed'); };
    if (step.commit) {
      if (mode === 'later' || NO_COMMIT[step.target]) {
        if (mode !== 'later') { problems.push({ guide: guide.id, lng: run.lng, width: run.width, mode, step: label, note: `commit not performed: ${NO_COMMIT[step.target]}` }); return; }
        action = async () => {
          if (step.advance === 'appear' && step.appear && await page.locator(`[data-guide="${step.appear}"]`).count()) {
            problems.push({ guide: guide.id, lng: run.lng, width: run.width, mode, step: label, note: 'the step\'s result already shows (an earlier run did it): "I\'ll do it later" ends the guide in full' });
          } else { postponed = true; report.postponed = true; notDone.push(step.id); }
          if (!(await cardPress(page, '[data-guide-card] [data-guide-later]'))) throw new Error('"I\'ll do it later" could not be pressed'); };
      } else {
        if (committed.has(step.id)) action = async () => {};
        else action = async () => {
          committed.add(step.id);
          await COMMIT_FORMS[`${guide.id}:${step.id}`]?.(page, tag);
          await editBeforeCommit(page, step.target);
          // A control in a closed menu: the person opens the menu first, as the card says ("Open More, then Pause").
          if (step.opener && !(await page.locator(`[data-guide="${step.target}"]`).filter({ visible: true }).count())) {
            await personPress(page, `[data-guide="${step.opener}"]`);
            await page.waitForTimeout(300);
          }
          await personPress(page, `[data-guide="${step.target}"]`);
        };
      }
    } else if (STEP_ACTIONS[`${guide.id}:${step.id}`]) {
      action = () => STEP_ACTIONS[`${guide.id}:${step.id}`](page, tag);
    } else if (step.kind === 'field' && step.target && KEEP.has(step.target) && state.buttons.next) {
      action = () => pressOn(page, state.n, 'data-guide-next');
    } else if (step.kind === 'field' && step.target) {
      // A field holds what the guide asks for before the step ends, even when it already holds a value (a select's
      // default): fill it, then Next if the card offers it.
      action = async () => {
        await fill(page, step.target, tag, guide.id);
        await page.waitForTimeout(400);
        const now = await cardState(page);
        if (now?.kind === 'step' && now.n === state.n && (now.stepId ?? '') === (state.stepId ?? '') && now.buttons.next) await pressOn(page, state.n, 'data-guide-next');
      };
    } else if (state.buttons.do) action = doAction;
    else if (state.buttons.next) action = () => { if (step.advance === 'click') notDone.push(step.id); return pressOn(page, state.n, 'data-guide-next'); };
    // A step that ends when its own control is pressed (Preview, Export): the person presses it rather than skipping it.
    else if (step.target && ['click', 'appear'].includes(step.advance) && await page.locator(`[data-guide="${step.target}"]`).filter({ visible: true }).count()) action = () => personPress(page, `[data-guide="${step.target}"]`);
    else if (state.buttons.skip) action = () => { notDone.push(step.id); return pressOn(page, state.n, 'data-guide-skip'); };
    else if (step.target) action = () => personPress(page, `[data-guide="${step.target}"]`);
    else { fail(label, '[R1 forward] no way forward'); return; }
    if (!state.buttons.next && !state.buttons.do && !state.buttons.skip && !state.buttons.later) fail(label, '[R1 forward] the card shows none of Next, Finish, "Do it for me", Skip, "I\'ll do it later"');
    // Read the card once more just before acting: a step that moved since it was measured is taken from there.
    const latest = await cardState(page).catch(() => null);
    if (latest && (latest.kind !== state.kind || latest.n !== state.n || latest.stepId !== state.stepId)) { state = latest; continue; }
    const usedDo = action === doAction;
    const openedBefore = /\/dashboard\/listings\/[^/?]+/.test(new URL(page.url()).pathname);
    await startTrace(page);
    let acted = true;
    try {
      await action();
    } catch (error) {
      acted = false;
      // The press landed and the guide moved on at once (a commit step's write ends it): the dim drawn for the next
      // step then covers the control, and Playwright's retry reports a timeout although the press was made.
      const now = await cardState(page);
      if (now && (now.kind !== state.kind || now.n !== state.n || now.stepId !== state.stepId)) acted = true;
      else {
      // Playwright's call log says what the control was waiting for (hidden, disabled, covered by another element).
      const log = String(error?.message ?? error).split('\n').map((line) => line.trim()).filter(Boolean);
      const waits = [...new Set(log.slice(1).filter((line) => /^-\s/.test(line)))].slice(-6).join(' ; ');
      fail(label, `could not act: ${log[0]} ${waits} — trace: ${(await stopTrace(page)).join(' | ')} — presses: ${(await page.evaluate(() => (window.__pressLog ?? []).slice(-12)).catch(() => [])).join(' | ')} — page errors: ${(await page.evaluate(() => (window.__errors ?? []).slice(-4)).catch(() => [])).join(' | ') || 'none'} @ ${new URL(page.url()).pathname}`);
      await page.screenshot({ path: `/evidence/guide/matrix-failures/${where.replaceAll(/[ @]/g, '-')}-${label}.png` }).catch(() => {});
      return;
      }
    }
    let next = acted ? await changed(page, state) : null;
    // "I'll do it later" in a form the guide opened: the guide closes that window as the person would; a
    // changed form then asks its own "Discard changes?" and the guide pauses under that window. The person
    // answers it (Discard: they postponed the form), and the guide comes back.
    // The question may open just after the next card was drawn: the card then pauses under it.
    // Or later, when "Do it for me" closes the form left open behind the next step.
    const askedLater = acted && mode === 'later' && (step.commit || postponed);
    if (askedLater && next?.kind !== 'done') await page.waitForTimeout(400);
    if (askedLater && await page.locator('[role="alertdialog"][data-state="open"]').count().catch(() => 0)) {
      problems.push({ guide: guide.id, lng: run.lng, width: run.width, mode, step: label, note: 'closing the form the guide opened asked "Discard changes?"; the guide paused under it and came back once answered' });
      await personPress(page, '[role="alertdialog"][data-state="open"] button:last-of-type');
      next = (await changed(page, state)) ?? next;
    }
    // "Do it for me" that opened a listing's page names it on the next card, in <bdi>.
    if (next?.kind === 'step' && usedDo && !openedBefore && /\/dashboard\/listings\/[^/?]+/.test(new URL(page.url()).pathname)) {
      // The page loads after the press: its name comes once its header is on the page.
      const named = await page.locator('[data-guide-card] [data-guide-opened] bdi').first().waitFor({ timeout: 3_000 }).then(() => 1, () => 0);
      if (!named) fail(label, '"Do it for me" opened a listing and the next card does not name it');
    }
    // A field may hold its value and offer Next only after the page validated it.
    // The same step (by its id: the counter drops when a step the account lacks leaves the count, so a new step may
    // show the same number).
    if (next && next.kind === 'step' && next.n === state.n && (next.stepId ?? '') === (state.stepId ?? '') && next.buttons.next) {
      const moved = await pressOn(page, next.n, 'data-guide-next');
      if (moved) next = await changed(page, next);
      else next = await cardState(page);
    }
    if (!next) {
      const left = await cardState(page).catch(() => null);
      fail(label, `${left ? '' : '[R7 idle] the card went away with no done card; '}the step did not move on — trace: ${(await stopTrace(page)).join(' | ')} — presses: ${(await page.evaluate(() => (window.__pressLog ?? []).slice(-12)).catch(() => [])).join(' | ')} — page errors: ${(await page.evaluate(() => (window.__errors ?? []).slice(-4)).catch(() => [])).join(' | ') || 'none'} — page state: ${await page.evaluate(async () => {
        const api = performance.getEntriesByType('resource').filter((entry) => entry.name.includes('/api/')).map((entry) => `${new URL(entry.name).pathname.replace('/api/trpc/', '').slice(0, 40)}@${Math.round(entry.startTime)}`).slice(-6);
        return `visibility=${document.visibilityState} focus=${document.hasFocus()} uptime=${Math.round(performance.now())} api=[${api.join(' ')}]`;
      }).catch((error) => `evaluate failed ${error.message.slice(0, 80)}`)} timer=${await Promise.race([page.evaluate(() => new Promise((resolve) => setTimeout(() => resolve('fired'), 50))).catch(() => 'error'), new Promise((resolve) => setTimeout(() => resolve('not within 3 s'), 3000))])} — open requests: ${page.__openRequests?.().join(' | ') || 'none'} — last requests: ${page.__doneRequests?.().join(' | ') || 'none'} @ ${new URL(page.url()).pathname}`);
      await page.screenshot({ path: `/evidence/guide/matrix-failures/${where.replaceAll(/[ @]/g, '-')}-${label}.png` }).catch(() => {});
      return;
    }
    state = next;
  }
  fail(null, `[R2 loop] the guide did not end within 80 actions — card: ${JSON.stringify(await cardState(page))} — presses: ${(await page.evaluate(() => (window.__pressLog ?? []).slice(-16)).catch(() => [])).join(' | ')} @ ${new URL(page.url()).pathname}`);
}

export async function guideMatrix({ browser, origin, dir }) {
  const plan = JSON.parse(readFileSync('/evidence/guide-shots/plan.json', 'utf8'));
  mkdirSync(`${dir}/matrix-failures`, { recursive: true });
  const only = process.env.QA_GUIDE_TOPICS ? new Set(process.env.QA_GUIDE_TOPICS.split(',')) : null;
  const languages = process.env.QA_GUIDE_LANGUAGES ? new Set(process.env.QA_GUIDE_LANGUAGES.split(',')) : null;
  const guides = plan.guides.filter((guide) => !only || only.has(guide.id));
  const problems = [];
  const runs = [];
  for (const run of RUNS.filter((entry) => !languages || languages.has(entry.lng))) {
    for (const mode of ['full', 'later']) {
      // The later run once per guide with a commit step: English at 1440 px.
      if (mode === 'later' && !LATER_RUN(run)) continue;
      // The runs follow each other without a gap, so the window of the session limit (helpers.mjs) would never close and
      // a page would open without its session. One pause per round of guides closes it.
      if (runs.length) await new Promise((resolve) => setTimeout(resolve, 11_000));
      for (const guide of guides) {
        if (mode === 'later' && !guide.steps.some((step) => step.commit)) continue;
        const context = await browser.newContext({ viewport: { width: run.width, height: run.height }, reducedMotion: 'reduce', locale: run.lng, permissions: ['clipboard-read', 'clipboard-write'] });
        // Every focus move from page load, for a step whose focus is not in the card.
        await context.addInitScript(() => {
          const t0 = performance.now();
          window.__focusLog = [];
          document.addEventListener('focusin', (event) => {
            const element = event.target;
            const name = element instanceof Element ? `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''}${element.hasAttribute('data-guide-card') ? '[card]' : ''}` : String(element);
            const stack = (new Error().stack ?? '').split('\n').slice(2, 6).map((line) => line.trim().replace(/https?:\/\/[^/]+\/assets\//, '')).join(' < ');
            window.__focusLog.push(`${Math.round(performance.now() - t0)} ${name} card=${document.querySelector('[data-guide-card]') ? 1 : 0} ${stack}`);
            if (window.__focusLog.length > 40) window.__focusLog.shift();
          }, true);
          // In the same log: the card's step and the open windows as they change, and every real press and key.
          const note = (line) => { window.__focusLog.push(`${Math.round(performance.now() - t0)} ${line}`); if (window.__focusLog.length > 40) window.__focusLog.shift(); };
          let lastShape = '';
          const watchShape = () => {
            const card = document.querySelector('[data-guide-card]');
            const windows = [...document.querySelectorAll('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')].map((pane) => pane.getAttribute('role') === 'alertdialog' ? 'alert' : 'dialog').join('+');
            const shape = `card ${card ? `${card.getAttribute('data-guide-step') ?? card.getAttribute('data-mode') ?? '?'}${card.closest('[role="dialog"]') ? '(in window)' : ''}` : 'none'} windows ${windows || '-'}`;
            if (shape !== lastShape) { lastShape = shape; note(`~ ${shape}`); }
            requestAnimationFrame(watchShape);
          };
          requestAnimationFrame(watchShape);
          for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, (event) => {
            if (!event.isTrusted) return;
            const element = event.target;
            const name = element instanceof Element ? `${element.tagName.toLowerCase()}${element.getAttribute('data-guide') ? `<${element.getAttribute('data-guide')}>` : ''}${element.closest('[data-guide-card]') ? '(card)' : ''}` : '?';
            note(`! ${type}${type === 'keydown' ? ` ${event.key}` : ''} ${name}`);
          }, true);
          // Every page scroll (window or a scrolling box), throttled per frame, with the step shown: for a lit part
          // that ends out of view.
          window.__scrollLog = [];
          let lastScroll = '';
          document.addEventListener('scroll', (event) => {
            const box = event.target === document ? 'window' : event.target instanceof Element ? `${event.target.tagName.toLowerCase()}${event.target.id ? `#${event.target.id}` : ''}` : '?';
            const y = event.target === document ? Math.round(scrollY) : Math.round(event.target.scrollTop ?? 0);
            const line = `${box}=${y} @${document.querySelector('[data-guide-card]')?.getAttribute('data-step') ?? '-'}`;
            if (line === lastScroll) return;
            lastScroll = line;
            window.__scrollLog.push(`${Math.round(performance.now() - t0)} ${line}`);
            if (window.__scrollLog.length > 20) window.__scrollLog.shift();
          }, true);
          // Errors of the page, for a step that did not move on.
          window.__errors = [];
          addEventListener('error', (event) => window.__errors.push(`error ${String(event.message).slice(0, 160)}`));
          addEventListener('unhandledrejection', (event) => window.__errors.push(`rejection ${String(event.reason?.message ?? event.reason).slice(0, 160)}`));
          // Every press and key from page load: who pressed what (a script's click is not trusted) and on which step.
          window.__pressLog = [];
          for (const type of ['pointerdown', 'click', 'keydown']) document.addEventListener(type, (event) => {
            const element = event.target;
            const name = element instanceof Element ? `${element.tagName.toLowerCase()}${element.getAttribute('data-guide') ? `[${element.getAttribute('data-guide')}]` : ''}${element.closest('[data-guide-card]') ? '(card)' : ''}${element.closest('[data-guide]') && !element.getAttribute('data-guide') ? `<${element.closest('[data-guide]').getAttribute('data-guide')}>` : ''}` : String(element);
            window.__pressLog.push(`${Math.round(performance.now() - t0)} ${type}${event.isTrusted ? '' : '(script)'}${type === 'keydown' ? `:${event.key}` : ''} ${name} @${document.querySelector('[data-guide-card]')?.getAttribute('data-step') ?? '-'}`);
            if (window.__pressLog.length > 30) window.__pressLog.shift();
          }, true);
        });
        await context.addInitScript(([language]) => { try { localStorage.setItem('i18nextLng', language); } catch { /* storage off */ } }, [run.lng]);
        await signIn(context, origin, runAccount(run, mode));
        const page = await context.newPage();
        page.setDefaultTimeout(15_000);
        // Requests still open, for a step that did not move on (a page that never stops loading).
        const open = new Map();
        page.on('request', (request) => open.set(request, Date.now()));
        const done = [];
        const born = Date.now();
        const keep = (line) => { done.push(`${((Date.now() - born) / 1000).toFixed(1)}s ${line}`); if (done.length > 18) done.shift(); };
        page.on('framenavigated', (frame) => { if (frame === page.mainFrame()) keep(`NAVIGATED ${new URL(frame.url()).pathname}`); });
        page.__mark = keep;
        page.on('requestfinished', async (request) => {
          open.delete(request);
          if (request.url().includes('/assets/') || request.url().includes('/locales/')) return;
          const response = await request.response().catch(() => null);
          const url = new URL(request.url());
          keep(`${request.method()} ${url.pathname.replace('/api/trpc/', '').slice(0, 120)} ${response?.status() ?? '?'}`);
        });
        page.on('requestfailed', (request) => { open.delete(request); keep(`FAILED ${new URL(request.url()).pathname.slice(0, 120)} ${request.failure()?.errorText ?? ''}`); });
        page.on('console', (message) => { if (message.type() === 'error' || message.type() === 'warning') keep(`console.${message.type()} ${message.text().slice(0, 160)}`); });
        page.__doneRequests = () => done.slice();
        page.__openRequests = () => [...open].filter(([request]) => !request.url().includes('/assets/')).map(([request, at]) => `${request.method()} ${new URL(request.url()).pathname.slice(0, 160)} ${Math.round((Date.now() - at) / 1000)}s`).slice(-8);
        const writes = [];
        // Writes are counted from the moment the card is up. `engagement.syncLocale` is the app storing a new account's
        // language on its first dashboard visit (with or without a guide), so it is not the guide's write.
        let guiding = false;
        if (mode === 'later') page.on('request', (request) => {
          const path = new URL(request.url()).pathname;
          if (guiding && request.method() !== 'GET' && WRITE.test(request.url()) && !READ_ONLY_POSTS.some((name) => path.endsWith(`/${name}`))) writes.push(`${request.method()} ${path}`);
        });
        const markGuiding = () => { guiding = true; };
        const tag = `${run.lng}${run.width}${guide.id.slice(0, 12)}`;
        const started = Date.now();
        const report = {};
        console.log(`  matrix ${guide.id} ${run.lng}@${run.width} ${mode}`);
        // A run that hangs (a promise of the page that never settles) is a failure of its own, never a stuck suite.
        let deadline;
        const hung = new Promise((resolve) => { deadline = setTimeout(() => resolve('hung'), RUN_DEADLINE_MS); });
        const outcome = await Promise.race([runGuide({ page, origin, guide, run, mode, tag, problems, onStarted: markGuiding, report }), hung]);
        clearTimeout(deadline);
        if (outcome === 'hung') {
          problems.push({ guide: guide.id, lng: run.lng, width: run.width, mode, step: null, problem: `[R7 idle] the run did not end within ${RUN_DEADLINE_MS / 60_000} minutes — card: ${JSON.stringify(await Promise.race([cardState(page).catch(() => null), new Promise((resolve) => setTimeout(() => resolve('no answer'), 5_000))]))} — last requests: ${page.__doneRequests?.().join(' | ') || 'none'}` });
          await Promise.race([page.screenshot({ path: `/evidence/guide/matrix-failures/${guide.id}-${run.lng}-${run.width}-${mode}-hung.png` }).catch(() => {}), new Promise((resolve) => setTimeout(resolve, 10_000))]);
        }
        for (const note of page.__notes ?? []) problems.push({ guide: guide.id, lng: run.lng, width: run.width, mode, step: null, note });
        // A run that never reached a write step (the account had done them, so the guide passed them) ends the guide
        // in full: its completion is recorded, as it should be.
        if (mode === 'later' && !report.postponed && writes.length && writes.every((write) => write.endsWith('/engagement.completeGuide'))) {
          problems.push({ guide: guide.id, lng: run.lng, width: run.width, mode, step: null, note: 'the later run reached no write step (already done): the guide ended in full' });
          writes.length = 0;
        }
        if (mode === 'later' && writes.length) problems.push({ guide: guide.id, lng: run.lng, width: run.width, mode, step: null, problem: `writes during the "I'll do it later" run: ${writes.join(', ')}` });
        runs.push({ guide: guide.id, lng: run.lng, width: run.width, mode, ms: Date.now() - started });
        await Promise.race([context.close().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 30_000))]);
      }
    }
  }
  const failures = problems.filter((entry) => entry.problem);
  // The per-guide result table: one column per run, ✓ or the number of failures and their rule tags.
  const columns = [...new Set(runs.map((entry) => `${entry.lng}@${entry.width}${entry.mode === 'later' ? ' later' : ''}`))];
  const lines = [`| Guide | ${columns.join(' | ')} |`, `|---|${columns.map(() => '---').join('|')}|`];
  for (const guide of guides) {
    const cells = columns.map((column) => {
      const ran = runs.some((entry) => `${entry.lng}@${entry.width}${entry.mode === 'later' ? ' later' : ''}` === column && entry.guide === guide.id);
      if (!ran) return '–';
      const own = failures.filter((entry) => entry.guide === guide.id && `${entry.lng}@${entry.width}${entry.mode === 'later' ? ' later' : ''}` === column);
      if (!own.length) return '✓';
      const rules = [...new Set(own.map((entry) => entry.problem.match(/\[(R\d) /)?.[1] ?? 'other'))];
      return `✗ ${own.length} (${rules.join(', ')})`;
    });
    lines.push(`| ${guide.id} | ${cells.join(' | ')} |`);
  }
  writeFileSync(`${dir}/matrix-results.md`, `# Live guide matrix\n\n${runs.length} runs, ${failures.length} failures. ✓ passed, ✗ failed (rule tags), – not run.\n\n${lines.join('\n')}\n`);
  writeFileSync(`${dir}/matrix-report.json`, `${JSON.stringify({ runs: runs.length, guides: guides.map((guide) => guide.id), notes: problems.filter((entry) => entry.note), failures }, null, 2)}\n`);
  assert.equal(failures.length, 0, `guide matrix: ${failures.length} failures (see guide/matrix-report.json)`);
}

/** Starts a guide from its deep link and moves it, the way the matrix does, until the card shows step `stepId`. */
export async function driveTo({ page, origin, guide, stepId, tag }) {
  let lastTrace = [];
  await page.goto(`${origin}/dashboard?guide=${guide.id}`);
  let state = await changed(page, null, 25_000);
  for (let guard = 0; guard < 40 && state; guard += 1) {
    await startTrace(page);
    if (state.kind === 'away') {
      await press(page.locator('[data-guide-card] [data-guide-take-me], [data-guide-card] [data-guide-back-to-step]').first());
    } else {
      const step = stepOf(guide, state);
      if (step?.id === stepId) return state;
      // A field is filled first, as in the walk: a required field skipped brings the guide back to it.
      if (step?.kind === 'field' && step.target) {
        if (!KEEP.has(step.target)) await fill(page, step.target, tag, guide.id);
        // A manual step already offered Next, so the card does not change: Next is pressed once the field holds a value.
        const now = await cardState(page);
        if (now?.kind === 'step' && now.n === state.n && now.buttons.next) await pressOn(page, state.n, 'data-guide-next');
      } else if (state.buttons.do) await pressOn(page, state.n, 'data-guide-do');
      else if (state.buttons.next) await pressOn(page, state.n, 'data-guide-next');
      else if (state.buttons.skip) await press(page.locator('[data-guide-card] [data-guide-skip]'));
      else if (step?.target) await press(page.locator(`[data-guide="${step.target}"]`).filter({ visible: true }).first());
    }
    const next = await changed(page, state);
    if (!next) lastTrace = await stopTrace(page);
    if (next?.kind === 'step' && next.n === state.n && next.buttons.next) {
      await pressOn(page, next.n, 'data-guide-next');
      state = await changed(page, next);
    } else state = next;
  }
  await page.screenshot({ path: `/evidence/guide/matrix-failures/drive-${guide.id}-${stepId}.png` }).catch(() => {});
  throw new Error(`${guide.id}: did not reach step ${stepId} (stopped at ${state ? `${state.kind} ${state.n}` : 'no card'}; trace: ${lastTrace.join(' | ')})`);
}

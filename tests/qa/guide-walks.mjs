// The how-to guide's screenshot walks on the disposable `sdkdue-qa-guide` project. One walk per topic
// (`guide/walks/<slug>.mjs`) brings each step's state on screen; this runner follows the plan written by
// `shots-plan.test.ts`, proves every control a step's text names is on screen at that step (in every language), and,
// for `guide-shots`, captures the marked steps at 1280 × 800 in the public site's default (dark) theme with the step's
// target ringed and no guide card or dim. Fixture accounts only; nothing here touches production. A build whose guide
// registry is empty has nothing to walk and reports no problems.
//
// A walk module exports:
//   account?: 'owner' | 'empty' | 'none' | (lng) => email
//                                         the seeded account with the demo portfolio (default), the empty
//                                         account, signed out, or a fixture account of its own per language (a walk that
//                                         writes, so every language pictures the same state: `tests/qa/seed.ts`)
//   steps: { [stepId]: async (ctx) => { ring?: string, unavailable?: { [key]: reason } } | void }
// where ctx = { page, origin, lng, topic, step, label(key), check(keys) } and `ring` is a CSS selector for the step's
// target. `check(keys)` verifies controls while the step runs (a sentence naming controls that are never on screen
// together, e.g. Slack's field and Telegram's); those are not checked again at the step's end. `unavailable` names a
// control the sentence presents as conditional and that this fixture deployment cannot show, with the reason: it is
// listed in the report's `unavailable`, never dropped silently, and a key the step's sentence does not name fails.
import { signIn } from './guide-session.mjs';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const VIEWPORT = { width: 1280, height: 800 };
const HEADER_HEIGHT = 56;
// Secrets that may never be in a picture: API keys (the list shows only a short prefix), webhook signing secrets.
const SECRETS = [/\b(pul|sdk)_[A-Za-z0-9_-]{24,}/, /\b[0-9a-f]{64}\b/];

/** The fixture account a walk signs in as (`account` of the walk module). */
function walkAccount(account, lng) {
  if (typeof account === 'function') return account(lng);
  if (typeof account === 'string' && account.includes('@')) return account;
  return account === 'empty' ? 'other@example.test' : 'viewer@example.test';
}

/** Whether a label is shown: as text, or as a control's accessible name (icon buttons). */
async function onScreen(page, label) {
  return page.evaluate((text) => {
    const norm = (value) => (value ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
    const want = norm(text);
    if (!want) return true;
    // `{*}` stands for an interpolated value (a count, a name): any text may stand there.
    const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = want.includes('{*}') ? new RegExp(want.split('{*}').map((part) => escape(part)).join('.*?')) : null;
    const has = (value) => (pattern ? pattern.test(value) : value.includes(want));
    const visible = (element) => {
      const box = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return box.width > 0 && box.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
    };
    for (const element of document.querySelectorAll('body *')) {
      if (!visible(element)) continue;
      const named = [element.getAttribute('aria-label'), element.getAttribute('title'), element.getAttribute('placeholder')];
      if (named.some((value) => has(norm(value)))) return true;
      // Text the element itself holds (not only through its children), so a hidden ancestor never counts.
      const own = [...element.childNodes].filter((node) => node.nodeType === 3).map((node) => node.textContent).join(' ');
      if (has(norm(own)) || (element.children.length === 0 && has(norm(element.textContent)))) return true;
      if (element.matches('button, a, [role="tab"], [role="menuitem"], [role="menuitemradio"], label, h1, h2, h3, legend') && has(norm(element.textContent))) return true;
    }
    return false;
  }, label);
}

async function ring(page, selector) {
  // The shown element of that name (a target may also stand, hidden, in a second rendering of the same list).
  const target = page.locator(selector).filter({ visible: true }).first();
  await target.waitFor({ state: 'visible', timeout: 15_000 });
  await target.scrollIntoViewIfNeeded();
  // The whole ring in the picture: a target that still touches the screen's edge or the header is centred, one taller
  // than the room starts right below the header.
  await target.evaluate((element, header) => {
    element.setAttribute('data-guide-shot-ring', '');
    const edge = 8;
    const box = element.getBoundingClientRect();
    if (box.top >= header + edge && box.bottom <= innerHeight - edge) return;
    const fits = box.height <= innerHeight - header - 4 * edge;
    element.style.scrollMarginTop = `${header + 2 * edge}px`;
    element.scrollIntoView({ block: fits ? 'center' : 'start', behavior: 'instant' });
  }, HEADER_HEIGHT);
}

const SHOT_STYLE = `
  [data-guide-launcher], [data-guide-card], [data-guide-dim], [data-guide-ring], [data-sonner-toaster] { display: none !important; }
  [data-guide-shot-ring] { outline: 3px solid hsl(var(--primary)) !important; outline-offset: 3px !important; border-radius: 6px; }
  *, *::before, *::after { caret-color: transparent !important; transition: none !important; animation: none !important; }
`;

async function walkTopic({ browser, origin, raw, plan, topic, lng, capture, failures, unavailable, notes }) {
  const file = `/e2e/qa/guide/walks/${topic.id}.mjs`;
  if (!existsSync(file)) { failures.push({ topic: topic.id, lng, problem: 'no walk' }); return; }
  const walk = await import(file);
  const context = await browser.newContext({ viewport: VIEWPORT, colorScheme: 'dark', reducedMotion: 'reduce', locale: lng });
  await context.addInitScript(([language]) => {
    try { localStorage.setItem('i18nextLng', language); localStorage.setItem('sdkdue-theme', 'dark'); } catch { /* storage off */ }
  }, [lng]);
  if (walk.account !== 'none') await signIn(context, origin, walkAccount(walk.account, lng));
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  await page.addStyleTag({ content: SHOT_STYLE }).catch(() => {});
  page.on('load', () => { page.addStyleTag({ content: SHOT_STYLE }).catch(() => {}); });
  // Failed session requests, with their status: the app then shows "Unable to verify your session" with Retry.
  const sessionFailures = [];
  page.on('response', (response) => {
    if (response.url().includes('/api/auth/get-session') && response.status() >= 400) sessionFailures.push(`${response.status()}${response.headers()['retry-after'] ? ` retry-after=${response.headers()['retry-after']}` : ''}`);
  });
  page.on('requestfailed', (request) => {
    if (request.url().includes('/api/auth/get-session')) sessionFailures.push(`failed: ${request.failure()?.errorText ?? '?'}`);
  });
  const sessionRetry = page.locator('main:has(> p[role="alert"]) > button');
  const labels = plan.labels?.[lng] ?? {};
  const label = (key) => labels[key] ?? key;
  try {
    await page.goto(`${origin}${topic.start}`);
    await page.waitForLoadState('networkidle').catch(() => {});
    for (const step of topic.steps) {
      const act = walk.steps?.[step.id];
      if (!act) { failures.push({ topic: topic.id, lng, step: step.id, problem: 'no walk step' }); continue; }
      let result;
      const seen = new Set();
      const check = async (keys) => {
        for (const key of keys) {
          const text = label(key);
          if (await onScreen(page, text)) seen.add(text);
          else failures.push({ topic: topic.id, lng, step: step.id, problem: `control not on screen: ${text}` });
          seen.add(text);
        }
      };
      try {
        result = await act({ page, origin, lng, topic: topic.id, step: step.id, label, check });
      } catch (error) {
        // The session request failed (the page says so and offers Retry): the person presses Retry, as the page asks, and
        // the step is walked again once; it is reported with the failed responses either way.
        if (await sessionRetry.count().catch(() => 0)) {
          const statuses = sessionFailures.splice(0).join(', ') || 'no response recorded';
          await sessionRetry.first().click();
          await page.waitForLoadState('networkidle').catch(() => {});
          try {
            result = await act({ page, origin, lng, topic: topic.id, step: step.id, label, check });
            notes.push({ topic: topic.id, lng, step: step.id, note: `the session request failed (${statuses}); Retry on the page's own notice brought the page back` });
          } catch (again) {
            failures.push({ topic: topic.id, lng, step: step.id, problem: `walk failed after the session request failed (${statuses}) and Retry: ${String(again?.message ?? again).split('\n')[0]}` });
            await page.screenshot({ path: `${raw}/../failures/${lng}-${topic.id}-${step.id}.png` }).catch(() => {});
            break;
          }
        } else {
        failures.push({ topic: topic.id, lng, step: step.id, problem: `walk failed: ${String(error?.message ?? error).split('\n')[0]}${sessionFailures.length ? ` (session requests failed: ${sessionFailures.join(', ')})` : ''}` });
        await page.screenshot({ path: `${raw}/../failures/${lng}-${topic.id}-${step.id}.png` }).catch(() => {});
        break;
        }
      }
      await page.waitForTimeout(150);
      const named = step.controls[lng] ?? [];
      for (const [key, reason] of Object.entries(result?.unavailable ?? {})) {
        const text = label(key);
        if (!named.includes(text) || typeof reason !== 'string' || !reason.trim()) failures.push({ topic: topic.id, lng, step: step.id, problem: `unavailable control not named by the step, or no reason: ${key}` });
        else { seen.add(text); unavailable.push({ topic: topic.id, lng, step: step.id, control: key, reason }); }
      }
      for (const text of named) {
        if (seen.has(text)) continue;
        if (!(await onScreen(page, text))) failures.push({ topic: topic.id, lng, step: step.id, problem: `control not on screen: ${text}` });
      }
      if (!step.shot || !capture) continue;
      if (!result?.ring) { failures.push({ topic: topic.id, lng, step: step.id, problem: 'pictured step names no ring target' }); continue; }
      await ring(page, result.ring);
      await page.addStyleTag({ content: SHOT_STYLE });
      const text = await page.evaluate(() => document.body.innerText + ' ' + [...document.querySelectorAll('input, textarea')].map((field) => field.value).join(' '));
      const leak = SECRETS.find((pattern) => pattern.test(text));
      if (leak) { failures.push({ topic: topic.id, lng, step: step.id, problem: `secret on screen (${leak.source.slice(0, 16)}…)` }); continue; }
      if (text.includes(`${origin}/`)) { failures.push({ topic: topic.id, lng, step: step.id, problem: `the test address ${origin} is on screen` }); continue; }
      mkdirSync(`${raw}/${lng}/${topic.id}`, { recursive: true });
      await page.screenshot({ path: `${raw}/${lng}/${topic.id}/${step.id}.png`, animations: 'disabled' });
      await page.evaluate(() => document.querySelectorAll('[data-guide-shot-ring]').forEach((element) => element.removeAttribute('data-guide-shot-ring')));
    }
  } finally {
    await context.close();
  }
}

export async function guideWalks({ browser, origin, dir, capture }) {
  const plan = JSON.parse(readFileSync(`${dir}/plan.json`, 'utf8'));
  const raw = `${dir}/raw`;
  // A fresh run: the previous run's pictures, failure shots and report never mix with this one's.
  for (const stale of ['raw', 'failures', 'report.json']) rmSync(`${dir}/${stale}`, { recursive: true, force: true });
  mkdirSync(`${dir}/failures`, { recursive: true });
  const only = process.env.QA_GUIDE_TOPICS ? new Set(process.env.QA_GUIDE_TOPICS.split(',')) : null;
  const languages = process.env.QA_GUIDE_LANGUAGES ? process.env.QA_GUIDE_LANGUAGES.split(',') : plan.languages;
  const failures = [];
  const unavailable = [];
  const notes = [];
  for (const lng of languages) {
    for (const topic of plan.topics) {
      if (only && !only.has(topic.id)) continue;
      await walkTopic({ browser, origin, raw, plan, topic, lng, capture, failures, unavailable, notes });
    }
  }
  writeFileSync(`${dir}/report.json`, `${JSON.stringify({ capture, languages, topics: only ? [...only] : plan.topics.map((topic) => topic.id), unavailable, notes, failures }, null, 2)}\n`);
  console.log(`Guide walks: ${failures.length} problem(s), ${notes.length} note(s)`);
  for (const note of notes) console.log(`  note ${note.lng} ${note.topic}/${note.step}: ${note.note}`);
  for (const failure of failures.slice(0, 40)) console.log(`  ${failure.lng} ${failure.topic}${failure.step ? `/${failure.step}` : ''}: ${failure.problem}`);
  assert.equal(failures.length, 0, `${failures.length} walk problem(s); see report.json`);
}

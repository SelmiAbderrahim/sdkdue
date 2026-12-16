// Shared by the journey suites (tests/qa/journey-<n>.mjs, `make qa-journeys`): the language/theme/width variants every
// journey runs in, a signed-in or anonymous context per variant, the provider doubles of the journeys stack, and
// evidence screenshots. A journey module exports `async function journey({ browser, errors, dir, variant })`.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { ORIGIN, open, words } from './helpers.mjs';

/**
 * Each journey runs twice: English, light, desktop; and Arabic (right to left), dark, 390 px. The other two crossings
 * (English dark at 390 px, Arabic light at desktop width) are covered by `crossShots`, a screenshot of the journey's key
 * screens with the layout checks, so every journey is seen in both languages, both themes and both widths.
 */
export const VARIANTS = [
  { name: 'en', locale: 'en', theme: 'light', width: 1280, height: 800 },
  { name: 'ar', locale: 'ar', theme: 'dark', width: 390, height: 844 },
];
export const CROSS = [
  { name: 'en-dark-390', locale: 'en', theme: 'dark', width: 390, height: 844 },
  { name: 'ar-light-1280', locale: 'ar', theme: 'light', width: 1280, height: 800 },
];

export const DOUBLES = process.env.QA_DOUBLES_URL ?? 'http://server:4790';

const PLURAL = /_(zero|one|two|few|many|other)$/;
/**
 * A dictionary whose missing keys throw. Read as plain JSON, a key deleted from the locale files is `undefined`, and
 * `getByRole('option', { name: undefined })` then matches every option instead of naming the stale key. Plural forms
 * may be missing (a language has only its own categories), and so may the base key of a plural (`usage`, `usage_other`).
 */
function strict(node, path) {
  if (node === null || typeof node !== 'object') return node;
  return new Proxy(node, {
    get(target, key) {
      if (typeof key === 'symbol' || key in target) return strict(Reflect.get(target, key), `${path}.${String(key)}`);
      if (key === 'then' || key === 'toJSON' || PLURAL.test(key) || `${key}_other` in target) return undefined;
      throw new Error(`no such locale key: ${path}.${key}`);
    },
  });
}

/** The app's own words in the variant's language; reading a key the locale file does not have throws. */
export const say = (variant, namespace) => strict(words(namespace, variant.locale), `${variant.locale}/${namespace}`);

/** A context for the variant: signed in as `email` (fixture password) or anonymous. The language is stored up front. */
export async function openAs(browser, variant, { email, errors } = {}) {
  const session = await open(browser, { email, width: variant.width, height: variant.height, theme: variant.theme, errors });
  await session.context.addInitScript(lng => { try { localStorage.setItem('i18nextLng', lng); } catch { /* storage off */ } }, variant.locale);
  return session;
}

/** `path` with the variant's language (`?lng=` is how public pages pick it; app pages accept it too). */
export function at(variant, path) {
  const url = new URL(path, ORIGIN);
  url.searchParams.set('lng', variant.locale);
  return `${url.pathname}${url.search}${url.hash}`;
}
export const go = (page, variant, path) => page.goto(`${ORIGIN}${at(variant, path)}`);

/** The document is in the variant's language and direction, without sideways page scroll. */
export async function layoutHolds(page, variant, label) {
  const { lang, dir, overflow } = await page.evaluate(() => ({ lang: document.documentElement.lang, dir: document.documentElement.dir, overflow: document.documentElement.scrollWidth - window.innerWidth }));
  assert.equal(lang, variant.locale, `${label}: lang`);
  assert.equal(dir, variant.locale === 'ar' ? 'rtl' : 'ltr', `${label}: dir`);
  assert.ok(overflow <= 0, `${label}: horizontal page scroll (${overflow}px)`);
}

export async function shot(page, dir, journey, variant, step) {
  mkdirSync(`${dir}/journeys`, { recursive: true });
  await page.screenshot({ path: `${dir}/journeys/j${journey}-${variant.name}-${step}.jpg`, type: 'jpeg', quality: 60, fullPage: false });
}

/** The doubles' control port (tests/qa/doubles.ts). */
export async function doubles(path, init) {
  const response = await fetch(`${DOUBLES}${path}`, init);
  if (!response.ok) assert.fail(`doubles ${path}: ${response.status} ${(await response.text()).slice(0, 300)}`);
  return response.status === 204 ? null : response.json();
}
export const mailTo = async address => (await doubles('/mail')).filter(mail => mail.to.includes(address));
/** The first link in the newest mail to `address` whose href contains `fragment`. */
export async function linkIn(address, fragment) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const mail = (await mailTo(address)).reverse().find(item => (item.html ?? item.text ?? '').includes(fragment));
    const body = mail ? (mail.html ?? mail.text) : null;
    const match = body && new RegExp(`https?://[^"'\\s<>]*${fragment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^"'\\s<>]*`).exec(body);
    if (match) return match[0].replaceAll('&amp;', '&');
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error(`no mail to ${address} with a link containing ${fragment}`);
}
/** A link from a mail, re-pointed at the stack's web origin (PUBLIC_WEB_URL is http://web there already). */
export const local = href => { const url = new URL(href); return `${ORIGIN}${url.pathname}${url.search}`; };

// Browser check: every signed-in route in light and dark, English and Arabic, at 390 px and desktop, on the
// seeded demo portfolio (viewer account, seed data only). Each view must render one h1, keep the language's direction
// and not scroll sideways; a screenshot of each lands in /evidence/screens.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { ACCOUNTS, open, overflow, visit } from './helpers.mjs';

const ROUTES = [
  '/dashboard',
  'LISTING',
  '/dashboard/import',
  '/dashboard/developer-accounts',
  '/dashboard/settings/reminders',
  '/dashboard/settings/channels',
  '/dashboard/api-keys',
  '/dashboard/api-docs',
  '/dashboard/help',
  '/dashboard/help/statuses',
];
/** Views of a route that differ only by a tab or topic: light English desktop and dark Arabic phone. */
const EXTRA = [
  'LISTING?tab=evidence', 'LISTING?tab=extensions', 'LISTING?tab=history', 'LISTING?tab=reminders',
  '/dashboard?status=overdue', '/dashboard/help/rules', '/dashboard/help/csv', '/dashboard/help/ci', '/dashboard/help/reminders',
];
const VARIANTS = [];
for (const theme of ['light', 'dark']) for (const locale of ['en', 'ar']) for (const width of [390, 1440]) VARIANTS.push({ theme, locale, width });

const name = value => value.replace(/^\/dashboard\/?/, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'portfolio';

async function listingPath(page) {
  await visit(page, '/dashboard?lng=en');
  const link = page.locator('main a[href^="/dashboard/listings/"]').first();
  await link.waitFor();
  return new URL(await link.getAttribute('href'), 'http://web').pathname;
}

export async function screens({ browser, errors, dir }) {
  const out = `${dir}/screens`;
  mkdirSync(out, { recursive: true });
  const findings = [];
  const shots = [];
  for (const variant of VARIANTS) {
    const session = await open(browser, { email: ACCOUNTS.viewer, width: variant.width, height: 860, theme: variant.theme, errors });
    try {
      const listing = await listingPath(session.page);
      const extra = (variant.theme === 'light' && variant.locale === 'en' && variant.width === 1440) || (variant.theme === 'dark' && variant.locale === 'ar' && variant.width === 390) ? EXTRA : [];
      for (const route of [...ROUTES, ...extra]) {
        const path = route.replace('LISTING', listing);
        const label = `${route} ${variant.theme}/${variant.locale}@${variant.width}`;
        await visit(session.page, `${path}${path.includes('?') ? '&' : '?'}lng=${variant.locale}`);
        await session.page.locator('main h1').first().waitFor();
        await session.page.waitForLoadState('networkidle').catch(() => {});
        await session.page.locator('main [aria-busy="true"], main .animate-pulse').first().waitFor({ state: 'detached', timeout: 10_000 }).catch(() => {});
        if (await session.page.locator('main h1').count() !== 1) findings.push(`${label}: h1 count`);
        if (await session.page.evaluate(() => document.documentElement.dir || 'ltr') !== (variant.locale === 'ar' ? 'rtl' : 'ltr')) findings.push(`${label}: direction`);
        const scroll = await overflow(session.page);
        if (scroll > 0) findings.push(`${label}: horizontal page scroll of ${scroll}px`);
        // Titles name the page, and the tab or view where there is one: "Page — View | SDKDue".
        const title = await session.page.title();
        if (!title.endsWith(' | SDKDue')) findings.push(`${label}: title "${title}"`);
        if (route.startsWith('LISTING?tab=') && !title.includes(' — ')) findings.push(`${label}: the title "${title}" does not name the tab`);
        const dark = await session.page.evaluate(() => document.documentElement.classList.contains('dark'));
        if (dark !== (variant.theme === 'dark')) findings.push(`${label}: theme`);
        const file = `${variant.theme}-${variant.locale}-${variant.width}-${name(route.replace('LISTING', '/dashboard/listing'))}.jpg`;
        await session.page.screenshot({ path: `${out}/${file}`, fullPage: true, type: 'jpeg', quality: 70 });
        shots.push(file);
      }
    } finally { await session.close(); }
  }
  writeFileSync(`${out}/screens.json`, JSON.stringify({ shots, findings }, null, 2));
  assert.deepEqual(findings, [], 'screen findings');
}

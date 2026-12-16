// WCAG 2.1 AA (axe) on every public, sign-in and signed-in route (each in both themes), one dialog, and the token contrast pairs, in
// light left-to-right at desktop width and dark right-to-left at phone width.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { accessibility, contrast } from './accessibility.mjs';
import { ACCOUNTS, open, visit, words } from './helpers.mjs';

const GUEST = ['/', '/deadline-check', '/requirements', '/requirements/phone-tablet', '/guide', '/guide/add-your-first-listing', '/privacy', '/cookies', '/terms', '/login', '/signup', '/forgot-password', '/reset-password'];
const APP = ['/dashboard', '/dashboard/import', '/dashboard/developer-accounts', '/dashboard/settings/reminders', '/dashboard/settings/channels', '/dashboard/api-keys', '/dashboard/api-docs', '/dashboard/help', ...['statuses', 'rules', 'csv', 'ci', 'reminders', 'extensions', 'evidence', 'exemptions'].map(topic => `/dashboard/help/${topic}`)];
// The same pages without any data.
const EMPTY = ['/dashboard', '/dashboard/developer-accounts', '/dashboard/settings/reminders', '/dashboard/settings/channels', '/dashboard/api-keys'];

export async function accessibilitySuite({ browser, errors, dir }) {
  const checks = [];
  const contrasts = [];
  for (const variant of [{ locale: 'en', theme: 'light', width: 1280 }, { locale: 'ar', theme: 'dark', width: 375 }]) {
    for (const [email, paths] of [[undefined, GUEST], [ACCOUNTS.viewer, APP], [ACCOUNTS.empty, EMPTY]]) {
      const session = await open(browser, { email, width: variant.width, theme: variant.theme, errors });
      const { page } = session;
      try {
        let routes = paths;
        if (paths === APP) {
          // The seeded demo portfolio's first listing, with every tab.
          await visit(page, '/dashboard?lng=en');
          const first = page.locator('main a[href^="/dashboard/listings/"]').first();
          await first.waitFor();
          const listing = new URL(await first.getAttribute('href'), 'http://web').pathname;
          routes = [...APP, listing, ...['evidence', 'extensions', 'history', 'reminders'].map(tab => `${listing}?tab=${tab}`)];
        }
        for (const path of routes) {
          await visit(page, `${path}${path.includes('?') ? '&' : '?'}lng=${variant.locale}`);
          await page.locator('h1').first().waitFor();
          await page.waitForLoadState('networkidle').catch(() => {});
          const label = `${variant.locale}/${variant.theme}/${variant.width} ${path}`;
          checks.push(await accessibility(page, label));
          if (path === '/dashboard') contrasts.push({ label, measurements: await contrast(page) });
          if (paths === APP && path === '/dashboard/settings/channels') {
            const channels = words('channels', variant.locale);
            await page.getByRole('button', { name: channels.add, exact: true }).first().click();
            await page.getByRole('dialog').waitFor();
            checks.push(await accessibility(page, `${label} dialog`));
          }
        }
      } finally { await session.close(); }
    }
  }
  writeFileSync(`${dir}/accessibility.json`, JSON.stringify({ checks, contrasts }, null, 2));
  assert.deepEqual(checks.filter(check => check.violations.length), [], 'WCAG 2.1 AA violations');
}

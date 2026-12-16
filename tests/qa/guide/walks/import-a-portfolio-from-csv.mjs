// import-a-portfolio-from-csv: an empty portfolio of its own per language, so the preview and the result read the
// same in every language. The import is applied (the result step pictures what it wrote). Fixture rows only.
import { press, ring, shown, type } from '../walk-helpers.mjs';

export const account = (lng) => `guide-import-${lng}@example.test`;

const CSV = [
  'package_name,title,client,owner,owner_email,form_factor,target_sdk,version_code,version_name,bundle_date',
  'com.example.tidewatch,Tide Watch,Harbor Group,Sam Example,sam@example.com,phone_tablet,35,210,2.1.0,2026-09-01',
  'com.example.tidewatch,Tide Watch,Harbor Group,Sam Example,sam@example.com,wear_os,34,211,2.1.0,2026-09-01',
  'com.example.metrotickets,Metro Tickets,City Services,Alex Example,alex@example.com,phone_tablet,34,77,1.4.2,2025-11-20',
].join('\n');

export const steps = {
  // The step names the portfolio's own Import CSV button too: seen there first, then the page is opened from the
  // navigation.
  open: async ({ page, origin, check }) => {
    await page.goto(`${origin}/dashboard`);
    await shown(page, 'portfolio.add', 20_000);
    await check(['portfolio:actions.import']);
    await press(page, 'nav.import');
    await shown(page, 'import.template', 20_000);
  },
  template: async ({ page }) => ring(page, 'import.template'),
  file: async ({ page }) => {
    await type(page, 'import.csv', CSV);
    return ring(page, 'import.csv');
  },
  preview: async ({ page }) => {
    await press(page, 'import.preview');
    return ring(page, 'import.review');
  },
  apply: async ({ page }) => { await shown(page, 'import.apply'); },
  result: async ({ page }) => {
    await press(page, 'import.apply');
    return ring(page, 'import.result');
  },
};

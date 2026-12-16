// add-your-first-listing: an empty portfolio of its own per language (`tests/qa/seed.ts`), so every language pictures
// the same first listing. The listing is written without a target API (the result step pictures its status).
import { dialog, press, ring, shown, type } from '../walk-helpers.mjs';

export const account = (lng) => `guide-first-${lng}@example.test`;

export const steps = {
  open: async ({ page }) => ring(page, 'portfolio.add'),
  details: async ({ page }) => {
    await press(page, 'portfolio.add');
    await shown(page, 'listing-form.title');
    await type(page, 'listing-form.title', 'Tide Watch');
    await type(page, 'listing-form.package', 'com.example.tidewatch');
    return ring(page, 'listing-form.title');
  },
  // No target API typed: the result then shows the status the step's sentence names for a listing without one.
  'form-factors': async ({ page }) => ring(page, 'listing-form.target-sdk'),
  add: async ({ page }) => { await shown(page, 'listing-form.submit'); },
  result: async ({ page }) => {
    await press(page, 'listing-form.submit');
    await dialog(page).waitFor({ state: 'detached', timeout: 20_000 }).catch(() => {});
    await page.getByText('Tide Watch', { exact: true }).first().waitFor();
    return ring(page, 'portfolio.row-status');
  },
};

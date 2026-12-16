// record-an-extension: on the seeded demo portfolio; the form is filled and pictured but never saved, so every language
// pictures the same listing.
import { choose, openFirstListing, press, ring, shown, target } from '../walk-helpers.mjs';

export const steps = {
  open: async ({ page }) => { await openFirstListing(page); },
  tab: async ({ page }) => {
    await press(page, 'listing.tab.extensions');
    await shown(page, 'extensions.add');
    return ring(page, 'listing.tab.extensions');
  },
  add: async ({ page }) => {
    await press(page, 'extensions.add');
    await shown(page, 'extension-form.state');
  },
  // Approved, so the end date the sentence names is shown too (nothing is saved).
  details: async ({ page }) => {
    await choose(page, 'extension-form.state', 1);
    await shown(page, 'extension-form.until');
    return ring(page, 'extension-form.state');
  },
  confirm: async ({ page }) => {
    const box = target(page, 'extension-form.confirmed').locator('button[role="checkbox"], input[type="checkbox"]').first();
    if ((await box.count()) && (await box.getAttribute('aria-checked')) !== 'true') await box.click();
    return ring(page, 'extension-form.confirmed');
  },
  save: async ({ page }) => { await shown(page, 'extension-form.submit'); },
};

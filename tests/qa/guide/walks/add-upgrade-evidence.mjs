// add-upgrade-evidence: on the seeded demo portfolio; the form is filled and pictured but never saved.
import { openFirstListing, press, ring, shown, type } from '../walk-helpers.mjs';

export const steps = {
  open: async ({ page }) => { await openFirstListing(page); },
  tab: async ({ page }) => {
    await press(page, 'listing.tab.evidence');
    await shown(page, 'evidence.add');
    return ring(page, 'listing.tab.evidence');
  },
  add: async ({ page }) => {
    await press(page, 'evidence.add');
    await shown(page, 'evidence-form.kind');
  },
  details: async ({ page }) => {
    await type(page, 'evidence-form.url', 'https://example.com/release/pull/58');
    await type(page, 'evidence-form.target-sdk', '36');
    return ring(page, 'evidence-form.url');
  },
  save: async ({ page }) => ring(page, 'evidence-form.submit'),
};

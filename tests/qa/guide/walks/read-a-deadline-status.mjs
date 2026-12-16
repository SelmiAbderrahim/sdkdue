// read-a-deadline-status: read only, on the seeded demo portfolio (every status the rules give today).
import { openFirstListing, ring, shown } from '../walk-helpers.mjs';

export const steps = {
  counts: async ({ page }) => ring(page, 'portfolio.summary'),
  column: async ({ page }) => ring(page, 'portfolio.row-status'),
  open: async ({ page }) => { await openFirstListing(page); },
  header: async ({ page }) => ring(page, 'listing.header'),
  targets: async ({ page }) => ring(page, 'listing.targets'),
  help: async ({ page }) => { await shown(page, 'listing.status-help'); },
};

// export-the-exception-register: read only on the seeded demo portfolio; the export dialog is filled and pictured, and
// nothing is downloaded.
import { press, ring, shown, type } from '../walk-helpers.mjs';

export const steps = {
  filter: async ({ page }) => ring(page, 'portfolio.filters'),
  open: async ({ page }) => {
    await press(page, 'portfolio.export');
    await shown(page, 'register.format');
  },
  format: async ({ page }) => ring(page, 'register.format'),
  'prepared-for': async ({ page }) => {
    await type(page, 'register.prepared-for', 'Harbor Group');
    return ring(page, 'register.prepared-for');
  },
  // The button names the chosen format: CSV first, then PDF chosen (nothing is downloaded).
  download: async ({ page, check }) => {
    await shown(page, 'register.submit');
    await check(['portfolio:register.export.csv']);
    await (await shown(page, 'register.format')).locator('[role="radio"], input[type="radio"]').filter({ visible: true }).last().click();
    await check(['portfolio:register.export.pdf']);
  },
};

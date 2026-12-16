// push-from-ci-with-an-api-key: an account of its own per language (the key list then reads the same in every
// language). The key is created, but no step that shows its secret is pictured: the dialog is closed before the
// pipeline step, and the walk runner refuses a picture with a key on screen.
import { choose, dialog, press, publicAddress, ring, shown, type } from '../walk-helpers.mjs';

export const account = (lng) => `guide-first-${lng}@example.test`;

export const steps = {
  open: async ({ page }) => ring(page, 'api-keys.create'),
  create: async ({ page }) => {
    await press(page, 'api-keys.create');
    await shown(page, 'api-key-dialog.name');
    await type(page, 'api-key-dialog.name', 'Release pipeline');
    // Full access, as the step asks (the second scope).
    await choose(page, 'api-key-dialog.scope', 1);
    return ring(page, 'api-key-dialog.name');
  },
  copy: async ({ page }) => {
    await press(page, 'api-key-dialog.submit');
    await shown(page, 'api-key-dialog.secret', 20_000);
  },
  pipeline: async ({ page, origin, check }) => {
    // Done closes the one-time reveal; a dialog that asks before it forgets the key is answered.
    const window = dialog(page);
    await window.locator('button:not([data-overlay-close])').last().click();
    const confirm = page.locator('[role="alertdialog"][data-state="open"]');
    if (await confirm.count()) await confirm.locator('button').last().click();
    await window.waitFor({ state: 'detached' }).catch(() => {});
    await shown(page, 'api-keys.list');
    await check(['apiKeys:docsLink']);
    await press(page, 'api-keys.docs');
    await shown(page, 'api-docs.ci-push');
    await publicAddress(page, origin);
    return ring(page, 'api-docs.ci-push');
  },
};

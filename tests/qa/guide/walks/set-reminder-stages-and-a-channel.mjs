// set-reminder-stages-and-a-channel: on the seeded Portfolio account; the plan and the channel form are pictured but
// never saved, so every language pictures the same settings.
import { discardIfAsked, press, ring, shown, type } from '../walk-helpers.mjs';

export const steps = {
  open: async ({ page }) => { await shown(page, 'reminders.stages'); },
  switch: async ({ page }) => ring(page, 'reminders.enabled'),
  // A stage added (45 days) or removed, so the plan differs from the defaults: Save and "Use the default stages" are offered.
  stages: async ({ page }) => {
    const stages = await shown(page, 'reminders.stages');
    const days = stages.locator('input[inputmode="numeric"]').first();
    // A full plan takes no new stage: the walk removes the first one (its cross) instead.
    if (await days.isDisabled()) await stages.locator('button[aria-label]').first().click();
    else { await days.fill('45'); await days.press('Enter'); }
    await shown(page, 'reminders.save');
    return ring(page, 'reminders.stages');
  },
  save: async ({ page }) => { await shown(page, 'reminders.save'); },
  // Both ways in are on the reminder page; the walk takes the navigation's (the change above is discarded).
  channels: async ({ page, check }) => {
    await check(['settings:reminders.channels', 'common:nav.channels']);
    await press(page, 'nav.channels');
    await discardIfAsked(page);
    await shown(page, 'channels.add', 20_000);
  },
  add: async ({ page }) => ring(page, 'channels.add'),
  details: async ({ page }) => {
    await press(page, 'channels.add');
    await shown(page, 'channel-form.type');
    await type(page, 'channel-form.name', 'Release team');
    return ring(page, 'channel-form.type');
  },
  create: async ({ page }) => { await shown(page, 'channel-form.submit'); },
};

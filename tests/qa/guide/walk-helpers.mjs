// Shared by the screenshot walks (`walks/<slug>.mjs`): a step's target by its `data-guide` name (the first one shown:
// the portfolio draws its first row as a table at `lg`+ and as a card below), the open dialog, and pressing a target.
export const sel = (name) => `[data-guide="${name}"]`;

/** The first shown element carrying the target. */
export const target = (page, name) => page.locator(sel(name)).filter({ visible: true }).first();

export async function shown(page, name, timeout = 15_000) {
  await target(page, name).waitFor({ state: 'visible', timeout });
  return target(page, name);
}

export async function press(page, name) {
  const control = await shown(page, name);
  await control.scrollIntoViewIfNeeded().catch(() => {});
  await control.click();
}

/** Types into the field a target wraps (the target itself when it is the field). */
export async function type(page, name, value) {
  const root = await shown(page, name);
  const own = await root.evaluate((element) => ['INPUT', 'TEXTAREA'].includes(element.tagName));
  const field = own ? root : root.locator('input:not([type="hidden"]):not([aria-hidden="true"]), textarea').first();
  await field.fill(value);
}

export const dialog = (page) => page.locator('[role="dialog"][data-state="open"]').last();

/** Ring the target once it is shown: what a pictured step returns. */
export async function ring(page, name) {
  await shown(page, name);
  return { ring: sel(name) };
}

/** Opens the first listing of the portfolio (its row link) and waits for its page. */
export async function openFirstListing(page) {
  await press(page, 'portfolio.row-link');
  await shown(page, 'listing.header', 20_000);
}

/** A route change a changed form asks about ("Discard changes?"): the walk discards, as a person leaving the page does. */
export async function discardIfAsked(page) {
  const ask = page.locator('[role="alertdialog"][data-state="open"]');
  await ask.waitFor({ state: 'visible', timeout: 1_500 }).catch(() => {});
  if (await ask.count()) {
    await ask.locator('button').last().click();
    await ask.waitFor({ state: 'detached' }).catch(() => {});
  }
}

/** Chooses the option at `index` of the select a target wraps. */
export async function choose(page, name, index) {
  const trigger = (await shown(page, name)).locator('[role="combobox"]').first();
  await trigger.click();
  const option = page.getByRole('option').nth(index);
  await option.waitFor();
  await option.click();
  await page.getByRole('listbox').waitFor({ state: 'detached' }).catch(() => {});
}

/** Shows an example address where the page prints the test stack's own (`http://web/…`): a picture is read by
 * people with their own address. Text only, for the picture. */
export async function publicAddress(page, origin) {
  const changed = await page.evaluate((from) => {
    let count = 0;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.nodeValue.includes(`${from}/`)) continue;
      node.nodeValue = node.nodeValue.replaceAll(`${from}/`, 'https://sdkdue.example.org/');
      count += 1;
    }
    return count;
  }, origin);
  if (changed === 0) throw new Error('no test address on the page to replace');
}

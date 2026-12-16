// Two parts of `make qa-dashboard`:
//
// `bugs`: the browser check of each fixed bug that only a browser can judge: the CSV
//   preview that shows old → new (5), "Clear filters" (9), the stored invalid developer ID (10), the sidebar and status
//   chips in the longer languages (18), developer accounts on phones (20), package names that break after dots only (21),
//   empty deadlines last, no menu with one lone action, the exemption block, "Keep
//   editing", editing evidence. The step total of the guides (11) is judged by guide-matrix.mjs, the launcher
//   over text by the matrix of dashboard-qa.mjs, the public pages by translations.mjs.
// `dialogs`: the windows, menus, lists of options and date pickers of the dashboard at
//   1280 × 720 with a mouse and at 375 × 667 with a touch screen, in en, de and ar (dashboard-windows.mjs has the rules).
// No step reads, logs or pictures the value of an API key or of a signing secret.
import assert from 'node:assert/strict';
import { fill, goTo, pressAtCentre, settle, stepper, until, variantOf } from './dashboard-kit.mjs';
import { choose, closeAll, pickerProblems, shown, touchable, windowLists, windowProblems, windows } from './dashboard-windows.mjs';
import { words } from './helpers.mjs';
import { openAs } from './journey-kit.mjs';
import { layoutProblems } from './layout-rules.mjs';

const listingPath = async (page, locale, title) => {
  await goTo(page, locale, '/dashboard');
  const link = page.locator('[data-guide="portfolio.row-link"], [data-listing] a[href^="/dashboard/listings/"]').filter(title ? { hasText: title } : {}).first();
  return (await link.getAttribute('href')).split('?')[0];
};

/**
 * Bug 21: the package names in `names` read exactly as they are and break after a dot only, judged character by
 * character. `narrow`: also in a box too short for the name, where it must break (else the rule was never tried).
 */
async function packageNames(page, label, names, { narrow = false } = {}) {
  await names.first().waitFor();
  const found = await names.filter({ visible: true }).evaluateAll((all, narrow) => {
    const read = (element) => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      let text = '';
      let top = null;
      const breaks = [];
      for (let node = walker.nextNode(); node; node = walker.nextNode()) for (let at = 0; at < node.nodeValue.length; at += 1) {
        range.setStart(node, at);
        range.setEnd(node, at + 1);
        const line = range.getClientRects()[0];
        if (top !== null && line && Math.abs(line.top - top) > 3) breaks.push(text.slice(-1));
        if (line) top = line.top;
        text += node.nodeValue[at];
      }
      return { text, breaks };
    };
    return all.map((element) => {
      const wide = read(element);
      if (!narrow) return { ...wide, narrow: null };
      const style = element.getAttribute('style');
      element.style.cssText += ';display:inline-block;width:14.5ch';
      const small = read(element);
      if (style === null) element.removeAttribute('style'); else element.setAttribute('style', style);
      return { ...wide, narrow: small };
    });
  }, narrow);
  assert.ok(found.length, `${label}: no package name is in sight`);
  for (const one of found) {
    assert.match(one.text, /^com\.example\.[a-z]+$/, `${label}: the package name reads "${one.text}"`);
    for (const way of [one, one.narrow].filter(Boolean)) assert.ok(way.breaks.every((before) => before === '.'), `${label}: ${one.text} breaks after "${way.breaks.join('", "')}"`);
    if (narrow) assert.ok(one.narrow.breaks.length, `${label}: ${one.text} does not break in a narrow box`);
  }
}

export async function dashboardBugs({ browser, errors, problems, log }) {
  const step = stepper(problems, log);
  for (const locale of ['en', 'ar']) {
    const common = words('common', locale);
    const portfolio = words('portfolio', locale);
    const listing = words('listing', locale);
    const settings = words('settings', locale);
    const session = await openAs(browser, variantOf(locale, 'light', { width: 1280, height: 800 }), { email: `dash-bugs-${locale}@example.test`, errors });
    const { page } = session;
    const size = (width, height = 800) => page.setViewportSize({ width, height });
    try {
      await step(`${locale}: the preview of a changed title shows both titles`, async () => {
        await goTo(page, locale, '/dashboard/import');
        await page.locator('[data-guide="import.csv"] textarea').fill('package_name,title,form_factor\ncom.example.cityparking,City Parking Pro,phone_tablet\n');
        await page.locator('[data-guide="import.preview"]').click();
        const row = page.locator('[data-row-action="update"]');
        await row.waitFor({ timeout: 20_000 });
        const title = row.locator('[data-field="title"]');
        assert.equal((await title.locator('[data-before]').innerText()).trim(), 'City Parking');
        assert.equal((await title.locator('[data-after]').innerText()).trim(), 'City Parking Pro');
        // Bug 21: the package name breaks after dots only, at every width.
        for (const width of [320, 1024, 1094, 1440]) {
          await size(width);
          await settle(page);
          await packageNames(page, `the preview at ${width} px`, row.locator('[data-package-name]'), { narrow: width === 1440 });
        }
        await size(1280);
      });
      await step(`${locale}: package names in the portfolio and on a listing`, async () => {
        for (const [width, names] of [[1280, 'tr[data-listing] [data-package-name]'], [375, 'li[data-listing] [data-package-name]']]) {
          await size(width);
          await goTo(page, locale, '/dashboard');
          await packageNames(page, `the portfolio at ${width} px`, page.locator(names), { narrow: true });
        }
        await goTo(page, locale, await listingPath(page, locale, 'Harbor Fitness'));
        await packageNames(page, 'the listing header at 375 px', page.locator('[data-guide="listing.header"] [data-package-name]'), { narrow: true });
        await page.getByRole('button', { name: listing.actions.remove, exact: true }).click();
        await packageNames(page, 'the remove window at 375 px', page.locator('[data-remove-listing] [data-package-name]'), { narrow: true });
        await closeAll(page, locale);
        await size(1280);
      });
      await step(`${locale}: Clear filters clears every filter, keeps the sort and the place`, async () => {
        await goTo(page, locale, '/dashboard?q=example&sort=title&dir=desc');
        await page.locator('[data-summary="overdue"]').click();
        await page.locator('[data-summary="unverified"]').click();
        await page.waitForURL((url) => url.search.includes('unverified'));
        await page.locator('[aria-controls="portfolio-filters"]').click();
        const clear = page.locator('#portfolio-filters').getByRole('button', { name: portfolio.actions.clearFilters, exact: true });
        assert.ok(await clear.isEnabled(), 'the button is disabled with two status filters on');
        await page.evaluate(() => { document.querySelector('#app-main').style.paddingBottom = '1600px'; });
        const place = () => clear.evaluate((element) => ({ top: Math.round(element.getBoundingClientRect().top), y: Math.round(scrollY) }));
        await clear.evaluate((element) => element.scrollIntoView({ block: 'center' }));
        await settle(page);
        const before = await place();
        assert.ok(before.y > 0, 'the page could not be scrolled before the press');
        await pressAtCentre(page, clear, 'Clear filters');
        await page.waitForURL((url) => !url.searchParams.has('status'));
        await settle(page, 300);
        const left = new URL(page.url()).searchParams;
        assert.deepEqual([...left.keys()].filter((key) => key !== 'lng').sort(), ['dir', 'sort'], 'the address keeps the sort and no filter');
        assert.deepEqual([left.get('sort'), left.get('dir')], ['title', 'desc'], 'the sort is unchanged');
        assert.equal(await page.locator('[data-guide="portfolio.filters"] input[type="search"]').first().inputValue(), '', 'the search box is empty');
        assert.equal(await page.locator('[data-summary][aria-pressed="true"]').count(), 0, 'a chip is still pressed');
        const after = await place();
        assert.ok(after.y > 0, 'the page went back to the top');
        assert.ok(Math.abs(after.top - before.top) <= 2, `the button moved on screen from ${before.top} to ${after.top} (scroll ${before.y} → ${after.y})`);
      });
      await step(`${locale}: developer accounts`, async () => {
        for (const width of [320, 375, 768]) {
          await size(width);
          await goTo(page, locale, '/dashboard/developer-accounts');
          const card = page.locator('[data-account-cards] [data-account]').first();
          await card.waitFor();
          const boxes = await page.locator('[data-account-cards] button').evaluateAll((buttons) => buttons.map((button) => { const r = button.getBoundingClientRect(); return { inside: r.left >= 0 && r.right <= innerWidth, width: r.width, height: r.height, name: button.getAttribute('aria-label') }; }));
          assert.ok(boxes.length >= 4 && boxes.every((box) => box.inside && box.width >= 43.5 && box.height >= 43.5 && box.name), `Edit and Remove at ${width} px: ${JSON.stringify(boxes)}`);
        }
        await size(1280);
        await goTo(page, locale, '/dashboard/developer-accounts');
        await page.locator('[data-invalid-play-id]').waitFor();
        assert.equal(await page.locator('[data-invalid-play-id]').count(), 1, 'one account is flagged');
        await page.getByRole('button', { name: fill(settings.developerAccounts.editFor, { name: 'Old studio' }), exact: true }).click();
        const dialog = windows(page).last();
        await dialog.getByRole('heading', { name: settings.developerAccounts.form.editTitle, exact: true }).waitFor();
        const message = dialog.locator('#developer-account-play-id-validation-message');
        await message.waitFor();
        await dialog.locator('#developer-account-label').fill('Renamed studio');
        await page.locator('button[type="submit"][form="developer-account-form"]').click();
        await settle(page, 600);
        assert.ok(await dialog.isVisible() && await message.isVisible(), 'a rename saved an invalid ID');
        // The button that stays says "Keep editing".
        await page.keyboard.press('Escape');
        const question = page.getByRole('alertdialog');
        const keep = question.getByRole('button', { name: common.actions.keepEditing, exact: true });
        await keep.waitFor();
        assert.equal(await question.getByRole('button', { name: common.actions.cancel, exact: true }).count(), 0, 'the discard question has no "Cancel"');
        await keep.click();
        await question.waitFor({ state: 'hidden' });
        assert.equal(await dialog.locator('#developer-account-label').inputValue(), 'Renamed studio', 'the draft is kept');
        await closeAll(page, locale);
        await goTo(page, locale, '/dashboard/developer-accounts');
        await page.locator('#app-main').getByText('Old studio', { exact: true }).filter({ visible: true }).first().waitFor();
        assert.equal(await page.getByText('Renamed studio').count(), 0, 'the refused rename was stored');
      });
      await step(`${locale}: listings without a deadline come last in both directions`, async () => {
        const orders = [];
        for (const dir of ['', '&dir=desc']) {
          await goTo(page, locale, `/dashboard?sort=date${dir}`);
          const column = await page.locator('thead th').evaluateAll((heads) => heads.findIndex((head) => head.dataset.sortColumn === 'date'));
          assert.ok(column > 0, 'the deadline column');
          const rows = await page.locator('tr[data-listing]').evaluateAll((all, { at, none }) => all.map((row) => ({ id: row.dataset.listing, dated: !row.children[at].textContent.includes(none) })), { at: column, none: portfolio.table.noDate });
          const dated = rows.map((one) => one.dated);
          assert.ok(dated.includes(true) && dated.includes(false), 'the portfolio holds both kinds');
          assert.ok(dated.indexOf(false) > dated.lastIndexOf(true), `an empty deadline stands before a date (${dir || 'ascending'}): ${dated}`);
          orders.push(rows.filter((one) => one.dated).map((one) => one.id));
        }
        // The direction itself still works: the dated listings turn round (equal dates turn with their titles).
        assert.ok(orders[0].length >= 2, 'two listings with a deadline');
        assert.deepEqual(orders[1], [...orders[0]].reverse(), 'descending turns the dated listings round');
      });
      await step(`${locale}: no menu with one lone action`, async () => {
        for (const width of [375, 768, 1024, 1094, 1280]) {
          await size(width);
          await goTo(page, locale, '/dashboard');
          const header = page.locator('[data-header-actions]');
          await header.waitFor();
          const visible = await header.locator('[data-header-action]').filter({ visible: true }).count();
          const more = header.locator('[data-guide="portfolio.more"]').filter({ visible: true });
          let items = 0;
          if (await more.count()) {
            await more.click();
            await page.getByRole('menu').waitFor();
            items = await page.getByRole('menuitem').count();
            await page.keyboard.press('Escape');
            assert.ok(items >= 2, `the menu holds ${items} action at ${width} px`);
          }
          // Add, import and export: each is in the header or in its menu.
          assert.equal(visible + items, 3, `${visible} action(s) in the header and ${items} in its menu at ${width} px`);
          if (width === 1094) assert.equal(items, 0, '"More actions" at 1094 px, where every button fits');
        }
        await size(1280);
      });
      await step(`${locale}: the exemption block has one start edge and one gap`, async () => {
        // Nothing claimed: the sentence and the help link. Claimed and confirmed: also the mark and the reason.
        for (const [title, parts] of [['Harbor Fitness', 2], ['Field Ops', 4]]) {
          await goTo(page, locale, await listingPath(page, locale, title));
          const block = page.locator('[data-exemption]');
          await block.waitFor();
          for (const width of [1280, 375]) {
            await size(width);
            await settle(page);
            const boxes = await block.evaluate((element) => [...element.children].map((child) => { const r = child.getBoundingClientRect(); return { start: getComputedStyle(element).direction === 'rtl' ? r.right : r.left, top: r.top, bottom: r.bottom }; }));
            const tag = `${title} at ${width} px`;
            assert.equal(boxes.length, parts, `${tag}: the parts of the block`);
            assert.ok(boxes.every((box) => Math.abs(box.start - boxes[0].start) <= 1), `${tag}: the start edges are ${boxes.map((box) => Math.round(box.start))}`);
            const gaps = boxes.slice(1).map((box, index) => box.top - boxes[index].bottom);
            assert.ok(gaps.every((gap) => gap > 0 && Math.abs(gap - gaps[0]) <= 1), `${tag}: the gaps are ${gaps.map((gap) => Math.round(gap * 10) / 10)}`);
          }
          await size(1280);
        }
      });
      await step(`${locale}: evidence can be edited and keeps its recorded date`, async () => {
        // The page shows the date to the minute: the stored one is read from the answers the page itself gets.
        const answers = [];
        const collect = (response) => { if (/\/api\/trpc\/[^?]*listing\.one/.test(response.url())) answers.push(response.json().catch(() => null)); };
        const recorded = async () => {
          const dates = [];
          const walk = (value) => { if (value && typeof value === 'object') { if (value.evidenceId && value.recordedAt) dates.push(value.recordedAt); Object.values(value).forEach(walk); } };
          walk(await Promise.all(answers));
          return dates;
        };
        const line = async () => (await page.locator('[data-evidence] p').filter({ has: page.locator('[data-evidence-scope]') }).innerText()).trim();
        page.on('response', collect);
        try {
          const path = await listingPath(page, locale, 'Harbor Fitness');
          await goTo(page, locale, `${path}?tab=evidence`);
          await page.locator('[data-edit-evidence]').first().click();
          const form = page.locator('#evidence-form');
          await form.waitFor();
          const before = await recorded();
          const shownBefore = await line();
          assert.equal(new Set(before).size, 1, `one recorded date before the edit: ${before.join(', ') || 'none was read'}`);
          assert.match(await form.locator('[data-guide="evidence-form.url"] input').inputValue(), /harbor-fitness/, 'the form is prefilled');
          const save = page.locator('button[type="submit"][form="evidence-form"]');
          assert.ok(await save.isDisabled(), 'Save waits for a change');
          await form.locator('textarea').fill('Edited in the browser check.');
          await pressAtCentre(page, save, 'save the evidence');
          await form.waitFor({ state: 'hidden' });
          await page.getByText('Edited in the browser check.').first().waitFor();
          answers.length = 0;
          await goTo(page, locale, `${path}?tab=evidence`);
          await page.getByText('Edited in the browser check.').first().waitFor();
          assert.equal(await page.locator('[data-evidence]').count(), 1, 'an edit adds no entry');
          assert.deepEqual([...new Set(await recorded())], [before[0]], 'the edit changed the recorded date');
          assert.equal(await line(), shownBefore, 'the line with the recorded date');
          await goTo(page, locale, `${path}?tab=history`);
          await page.getByText(listing.history.types.evidence_removed, { exact: true }).first().waitFor();
        } finally { page.off('response', collect); }
      });
      if (locale === 'en') await step('sidebar and status chips in the longer languages', async () => {
        for (const language of ['es', 'fr', 'de']) for (const path of ['/dashboard', '/dashboard/help/statuses']) {
          await size(1280);
          await goTo(page, language, path);
          for (const width of [768, 1024, 1280]) {
            await size(width);
            await settle(page, 300);
            const found = await page.evaluate(({ rail, statuses }) => {
              const out = [];
              const scroll = document.querySelector('aside.app-sidebar [data-sidebar-scroll]');
              if (rail && !scroll) return ['there is no sidebar'];
              if (rail && scroll.scrollHeight > scroll.clientHeight + 1 && !scroll.hasAttribute('data-more-above') && !scroll.hasAttribute('data-more-below')) out.push('the sidebar is cut without its scroll marks');
              const labels = [...document.querySelectorAll('aside.app-sidebar [data-sidebar-label]')].filter((label) => label.checkVisibility());
              if (rail && labels.length < 8) out.push(`the sidebar shows ${labels.length} label(s)`);
              for (const label of labels) {
                const item = label.closest('a, button').getBoundingClientRect();
                const range = document.createRange();
                range.selectNodeContents(label);
                if ([...range.getClientRects()].some((line) => line.left < item.left || line.right > item.right || line.bottom > item.bottom + 1)) out.push(`"${label.textContent}" leaves its item`);
                if (label.scrollWidth > label.clientWidth + 1) out.push(`"${label.textContent}" is cut off`);
              }
              const chips = [...document.querySelectorAll('#app-main [data-status]')].filter((chip) => chip.checkVisibility());
              const kinds = new Set(chips.map((chip) => chip.dataset.status)).size;
              if (kinds < statuses) out.push(`${kinds} of ${statuses} statuses are in sight`);
              for (const chip of chips) for (const part of [chip, ...chip.querySelectorAll('*')]) {
                if (getComputedStyle(part).overflow !== 'visible' && part.scrollWidth > part.clientWidth + 1) out.push(`status "${chip.textContent}" is cut off`);
              }
              return out;
            }, { rail: width >= 1024, statuses: path.endsWith('/statuses') ? 7 : 1 });
            found.push(...(await layoutProblems(page, `${language} ${width} px ${path}`, '#app-main')));
            assert.deepEqual(found, [], `${language} ${width} px ${path}: ${found.join('; ')}`);
          }
        }
      });
    } finally {
      await session.close();
    }
  }
}

/** The windows in which a person confirms or cancels: "Cancel" is the way back, never "Keep editing". */
async function cancelsWith(page, common) {
  const question = page.getByRole('alertdialog');
  const cancel = question.getByRole('button', { name: common.actions.cancel, exact: true });
  await cancel.waitFor();
  assert.equal(await question.getByRole('button', { name: common.actions.keepEditing, exact: true }).count(), 0, 'a question that throws no draft away says "Keep editing"');
  await pressAtCentre(page, cancel, 'Cancel');
  await question.waitFor({ state: 'hidden' });
}

/** The questions before a draft is thrown away: "Keep editing" is the way back, never "Cancel". */
async function keepsEditing(page, common) {
  const question = page.getByRole('alertdialog');
  const keep = question.getByRole('button', { name: common.actions.keepEditing, exact: true });
  await keep.waitFor();
  assert.equal(await question.getByRole('button', { name: common.actions.cancel, exact: true }).count(), 0, 'the discard question says "Cancel"');
  await pressAtCentre(page, keep, 'Keep editing');
  await question.waitFor({ state: 'hidden' });
}

const MENU = '[role="menu"][data-state="open"]';

export async function dashboardDialogs({ browser, errors, problems, log }) {
  const step = stepper(problems, log);
  const note = (text) => log.push(`  ${text}`);
  const sizes = [{ width: 1280, height: 720 }, { width: 375, height: 667 }];
  for (const locale of ['en', 'de', 'ar']) for (const size of sizes) {
    const phone = size.width < 1024;
    // A phone has a touch screen and no wheel, a desktop the other way round; both are fixed when the session opens.
    const device = phone ? touchable(browser) : browser;
    const as = (email) => openAs(device, variantOf(locale, 'light', size), { email, errors });
    const common = words('common', locale);
    const portfolio = words('portfolio', locale);
    const listing = words('listing', locale);
    const settings = words('settings', locale);
    const channels = words('channels', locale);
    const keys = words('apiKeys', locale);
    const button = (scope, name) => scope.getByRole('button', { name, exact: true }).filter({ visible: true }).first();
    const touch = { touch: phone, note };
    const picker = { ...touch, full: true };
    const at = `${locale} ${size.width} × ${size.height}`;
    /**
     * Opens one window of a page, checks it and closes it. `open` answers further problems, or null when it has judged the
     * window itself. `lists`: how many lists of options the window must offer, each opened and scrolled (`root`: where they
     * are, default the topmost window). `after`: what is pressed once the window was judged.
     */
    const checks = (page) => (name, from, open, { lists = 0, root, after } = {}) => step(`${name} ${at}`, async () => {
      const label = `${name} ${locale} ${size.width}`;
      await goTo(page, locale, from);
      const extra = await open(label);
      const found = [...(extra ?? []), ...(extra === null ? [] : await windowProblems(page, label))];
      if (lists) found.push(...(await windowLists(page, label, lists, root ? page.locator(root) : windows(page).last(), touch)));
      if (after) await after(label);
      await closeAll(page, locale);
      assert.deepEqual(found, [], found.join(' | '));
    });
    /** The lists that stand on a page itself: `count` of them must be there, and at most `limit` are opened. */
    const pageLists = (page, path, count, limit = count) => step(`lists of ${path} ${at}`, async () => {
      await goTo(page, locale, path);
      const found = await windowLists(page, `${path} ${locale} ${size.width}`, count, page.locator('#app-main'), touch, limit);
      assert.deepEqual(found, [], found.join(' | '));
    });
    const exportWindow = async (page) => {
      const direct = shown(page, '[data-guide="portfolio.export"]');
      if (!(await direct.count())) await shown(page, '[data-guide="portfolio.more"]').click();
      await shown(page, '[data-guide="portfolio.export"]').click();
      const dialog = page.getByRole('dialog', { name: portfolio.register.title, exact: true });
      await dialog.waitFor();
      return dialog;
    };
    const pdf = (dialog) => dialog.locator('label').filter({ has: dialog.page().locator('input[name="register-format"][value="pdf"]') });

    const session = await as('dash-dialogs@example.test');
    try {
      const { page } = session;
      const check = checks(page);
      const cancels = () => cancelsWith(page, common);
      const path = await listingPath(page, locale, 'Harbor Fitness');
      const parking = await listingPath(page, locale, 'City Parking');
      const menu = async () => {
        if (phone) {
          await button(page, common.nav.openMenu).click();
          await page.getByRole('dialog').locator('[data-account-menu-trigger]').click();
        } else await page.locator('aside [data-account-menu-trigger]').click();
        await page.getByRole('menu').waitFor();
      };
      const preferences = async () => {
        await page.getByRole('menuitem', { name: common.nav.preferences, exact: true }).click();
        const dialog = page.getByRole('dialog', { name: common.nav.preferences, exact: true });
        await dialog.waitFor();
        return dialog;
      };
      if (phone) {
        await check('navigation drawer', '/dashboard', async () => { await button(page, common.nav.openMenu).click(); await windows(page).first().waitFor(); });
        await check('More actions menu', '/dashboard', async (label) => {
          await pressAtCentre(page, shown(page, '[data-guide="portfolio.more"]'), 'More actions');
          await page.getByRole('menu').waitFor();
          assert.ok(await page.getByRole('menuitem').count() >= 2, 'the menu holds two actions or more');
          const found = await windowProblems(page, label, MENU);
          assert.deepEqual(found, [], found.join(' | '));
          return null;
        });
      }
      await check('account menu and Preferences', '/dashboard', async (label) => {
        await menu();
        const found = await windowProblems(page, `${label} menu`, MENU);
        await preferences();
        return found;
      });
      await check('Preferences language and time zone lists', '/dashboard', async () => {
        await menu();
        const dialog = await preferences();
        // The time zone list waits until the browser no longer decides.
        const browserZone = dialog.getByRole('checkbox', { name: common.preferences.useBrowserTimezone, exact: true });
        await until(() => browserZone.isEnabled(), 'the preferences are loaded');
        if (await browserZone.isChecked()) await browserZone.click();
        const zone = dialog.locator('#preferences-timezone');
        await until(() => zone.isEnabled(), 'the time zone list can be used', 5_000);
      }, { lists: 2 });
      await check('delete account', '/dashboard', async () => {
        await menu();
        const dialog = await preferences();
        await dialog.locator('section[aria-labelledby="preferences-danger"]').getByRole('button').last().click();
        await page.getByRole('dialog', { name: common.preferences.deleteAccount.title, exact: true }).waitFor();
      });
      await check('contact support', '/dashboard/help', async () => {
        await page.locator('section[aria-labelledby="help-support-heading"] button').click();
        await windows(page).first().waitFor();
      }, { lists: 1 });
      await check('portfolio filters', '/dashboard', async (label) => {
        await page.locator('[aria-controls="portfolio-filters"]').click();
        if (phone) return undefined;
        const found = await windowProblems(page, label, '#portfolio-filters', true);
        assert.deepEqual(found, [], found.join(' | '));
        return null;
      }, { lists: 4, root: phone ? undefined : '#portfolio-filters' });
      await check('add listing', '/dashboard', async (label) => {
        await shown(page, '[data-guide="portfolio.add"]').click();
        const form = windows(page).last();
        await form.waitFor();
        return pickerProblems(page, `${label} bundle date`, await form.locator('button[id$="-bundleDate"]').first().getAttribute('id'), locale, picker);
      }, { lists: 2 });
      await check('export register', '/dashboard', async () => { await exportWindow(page); });
      for (const action of ['archive', 'remove']) await check(`bulk ${action}`, '/dashboard', async () => {
        await shown(page, '[data-listing] [role="checkbox"]').click();
        await button(page.locator('[data-bulk-toolbar]'), portfolio.bulk[action]).click();
        await page.getByRole('alertdialog').waitFor();
      }, { after: cancels });
      await check('edit listing', path, async () => { await button(page, listing.actions.edit).click(); await windows(page).last().waitFor(); }, { lists: 2 });
      await check('remove listing', path, async () => { await button(page, listing.actions.remove).click(); await page.locator('[data-remove-listing]').waitFor(); });
      await check('add evidence', `${path}?tab=evidence`, async () => { await page.locator('[data-guide="evidence.add"]').click(); await page.locator('#evidence-form').waitFor(); }, { lists: 2 });
      await check('edit evidence', `${path}?tab=evidence`, async () => { await page.locator('[data-edit-evidence]').first().click(); await page.locator('#evidence-form').waitFor(); });
      await check('remove evidence', `${path}?tab=evidence`, async () => { await page.locator('[data-evidence] button').last().click(); await page.getByRole('alertdialog').waitFor(); }, { after: cancels });
      const untilField = (form) => form.locator('[data-guide="extension-form.until"] button').first().getAttribute('id');
      await check('record an extension', `${path}?tab=extensions`, async (label) => {
        await page.locator('[data-guide="extensions.add"]').first().click();
        const form = windows(page).last();
        await form.waitFor();
        await choose(page, form.locator('[data-guide="extension-form.state"] [role="combobox"]'), listing.extensions.states.approved);
        return pickerProblems(page, `${label} approved until`, await untilField(form), locale, picker);
      }, { lists: 2 });
      await check('edit an extension', `${parking}?tab=extensions`, async (label) => {
        await page.locator('[data-extension] button').first().click();
        const form = windows(page).last();
        await form.waitFor();
        return pickerProblems(page, `${label} approved until`, await untilField(form), locale, touch);
      }, { lists: 1 });
      await check('remove an extension', `${parking}?tab=extensions`, async () => { await page.locator('[data-extension] button').last().click(); await page.getByRole('alertdialog').waitFor(); }, { after: cancels });
      await check('discard question', path, async () => {
        await button(page, listing.actions.edit).click();
        await windows(page).last().locator('input').first().fill('Changed in the sweep');
        await page.keyboard.press('Escape');
        await page.getByRole('alertdialog').waitFor();
      }, { after: async () => {
        await keepsEditing(page, common);
        assert.equal(await windows(page).last().locator('input').first().inputValue(), 'Changed in the sweep', 'the draft is kept');
      } });
      await check('leave-page question', '/dashboard/settings/reminders', async () => {
        await page.locator('#app-main [role="switch"]').first().click();
        await page.locator('[data-reminder-save-bar]').waitFor();
        await page.locator('#app-main a[href^="/dashboard/help"]').first().click();
        await page.getByRole('alertdialog').waitFor();
      }, { after: async () => {
        await keepsEditing(page, common);
        assert.equal(new URL(page.url()).pathname, '/dashboard/settings/reminders', 'the page stays');
        assert.ok(await page.locator('[data-reminder-save-bar]').isVisible(), 'the draft is kept');
        // The other answer leaves, and nothing is saved.
        await page.locator('#app-main a[href^="/dashboard/help"]').first().click();
        await button(page.getByRole('alertdialog'), common.actions.discard).click();
        await page.waitForURL((url) => url.pathname.startsWith('/dashboard/help'));
      } });
      await check('add developer account', '/dashboard/developer-accounts', async () => { await button(page, settings.developerAccounts.add).click(); await windows(page).last().waitFor(); });
      await check('edit developer account', '/dashboard/developer-accounts', async () => { await button(page, fill(settings.developerAccounts.editFor, { name: 'Old studio' })).click(); await windows(page).last().waitFor(); });
      await check('remove developer account', '/dashboard/developer-accounts', async () => { await button(page, fill(settings.developerAccounts.remove.actionFor, { name: 'Old studio' })).click(); await page.getByRole('alertdialog').waitFor(); }, { after: cancels });
      await check('add channel', '/dashboard/channels', async () => { await page.locator('[data-guide="channels.add"]').click(); await windows(page).last().waitFor(); }, { lists: 1 });
      await check('edit channel', '/dashboard/channels', async () => { await button(page, `${common.actions.edit}: QA sweep channel`).click(); await windows(page).last().waitFor(); });
      await check('remove channel', '/dashboard/channels', async () => { await button(page, `${channels.remove.action}: QA sweep channel`).click(); await page.getByRole('alertdialog').waitFor(); }, { after: cancels });
      const keyForm = async () => {
        await page.locator('[data-guide="api-keys.create"]').filter({ visible: true }).first().click();
        const form = windows(page).last();
        await form.waitFor();
        return form;
      };
      await check('create API key', '/dashboard/api-keys', async (label) => {
        await keyForm();
        return pickerProblems(page, `${label} expiry`, 'api-key-expiry', locale, picker);
      }, { lists: 1 });
      await check('revoke API key', '/dashboard/api-keys', async () => { await button(page, `${keys.revoke.button} QA sweep key`).click(); await windows(page).last().waitFor(); });
      await check('guide picker', '/dashboard/developer-accounts', async () => {
        const launcher = page.locator('[data-guide-launcher]');
        await launcher.focus();
        await page.keyboard.press('Enter');
        await page.locator('[data-guide-picker]').waitFor();
        await settle(page, 600);
      });
      // The two windows that show a secret once. It stays masked, and no step reads it: only that its field is there.
      await check('API key secret', '/dashboard/api-keys', async () => {
        await keyForm();
        await page.locator('#api-key-name').fill(`QA sweep ${locale} ${size.width}`);
        await page.locator('[data-guide="api-key-dialog.submit"]').click();
        await page.locator('#api-key-secret[type="password"]').waitFor();
      }, { after: async (label) => {
        const question = page.getByRole('alertdialog', { name: keys.create.closeTitle, exact: true });
        await page.keyboard.press('Escape');
        await question.waitFor();
        const found = await windowProblems(page, `${label}, not copied`);
        await cancelsWith(page, common);
        assert.ok(await page.locator('#api-key-secret').isVisible(), 'after "Cancel" the key is still there to copy');
        await button(windows(page).last(), keys.create.done).click();
        await question.waitFor();
        await button(question, common.actions.close).click();
        await page.locator('#api-key-secret').waitFor({ state: 'detached' });
        assert.deepEqual(found, [], found.join(' | '));
      } });
      await check('channel signing secret', '/dashboard/channels', async () => {
        await page.locator('[data-guide="channels.add"]').click();
        await choose(page, page.locator('#channel-type'), channels.types.webhook);
        await page.locator('#channel-name').fill(`QA sweep ${locale} ${size.width}`);
        await page.locator('#channel-url').fill('https://93.184.216.34/sdkdue-qa');
        await page.locator('[data-guide="channel-form.submit"]').click();
        const dialog = page.getByRole('dialog', { name: channels.secret.title, exact: true });
        await dialog.locator('input[type="password"]').waitFor();
      }, { after: async () => {
        await button(windows(page).last(), channels.secret.done).click();
        await windows(page).first().waitFor({ state: 'detached' });
      } });
      await check('remove owner address', '/dashboard/settings/reminders', async () => {
        const owner = page.locator('[data-owner-addresses] [data-owner-state]').first();
        await owner.waitFor();
        const { send, remove, removeTitle } = settings.reminders.owners;
        // Only an address that was asked to confirm can be removed. The first run asks once; the stack sends no mail out.
        if ((await owner.getAttribute('data-owner-state')) === 'unconfirmed') await button(owner, send).click();
        const asked = page.locator('[data-owner-addresses] [data-owner-state]:not([data-owner-state="unconfirmed"])').first();
        await button(asked, remove).click();
        await page.getByRole('alertdialog', { name: removeTitle, exact: true }).waitFor();
      }, { after: cancels });
      // On a phone in every language; with a mouse, where the same lists only have more room, in English.
      if (phone || locale === 'en') await pageLists(page, '/dashboard', 1);
      if (phone) await pageLists(page, '/dashboard/api-docs', 1);
    } finally {
      await session.close();
    }
  }
}

// Sign-up, sign-out, sign-in and password reset. No mail leaves the stack: the reset link's token is seeded.
import assert from 'node:assert/strict';
import { ACCOUNTS, RESET_TOKEN, authPost, heading, open, pathIs, shows, visit, words } from './helpers.mjs';

export async function auth({ browser, errors }) {
  const t = words('auth');
  const common = words('common');
  const guest = await open(browser, { errors });
  const { page, context } = guest;
  const submit = name => page.getByRole('button', { name, exact: true }).click();
  try {
    await visit(page, '/dashboard?lng=en');
    await pathIs(page, '/login');

    await visit(page, '/signup?lng=en');
    await heading(page, t.signup.title);
    const email = `signup-${Date.now()}@example.test`;
    const password = 'disposable-signup-only-123456';
    await page.locator('#name').fill('QA sign up');
    await page.locator('#email').fill(email);
    await page.locator('#password').fill(password);
    await submit(t.signup.submit);
    await pathIs(page, '/dashboard');
    await heading(page, words('portfolio').title);

    // Sign out lives in the account menu.
    await page.locator('aside').getByRole('button', { name: common.preferences.accountMenu, exact: true }).click();
    await page.getByRole('menuitem', { name: common.nav.signOut, exact: true }).click();
    await pathIs(page, '/login');
    await visit(page, '/dashboard?lng=en');
    await pathIs(page, '/login');

    // Past the sign-in limit's window, so both attempts below are answered for their credentials.
    await page.waitForTimeout(11_000);
    await page.locator('#email').fill(email);
    await page.locator('#password').fill('not-the-password-123');
    await submit(t.login.submit);
    await shows(page, t.login.error);
    await page.locator('#password').fill(password);
    await submit(t.login.submit);
    await pathIs(page, '/dashboard');
    await heading(page, words('portfolio').title);
    await context.clearCookies();

    await visit(page, '/forgot-password?lng=en');
    await heading(page, t.forgot.title);
    await page.locator('#email').fill(ACCOUNTS.empty);
    await submit(t.forgot.submit);
    await shows(page, t.forgot.success);

    await visit(page, '/reset-password?lng=en');
    await shows(page, t.reset.invalidLink);

    const replacement = 'disposable-replaced-only-123456';
    const fill = async (first, second) => {
      await visit(page, `/reset-password?token=${RESET_TOKEN}&lng=en`);
      await heading(page, t.reset.title);
      await page.locator('#password').fill(first);
      await page.locator('#confirm').fill(second);
      await submit(t.reset.submit);
    };
    await fill(replacement, `${replacement}x`);
    await shows(page, t.reset.mismatch);
    await page.locator('#confirm').fill(replacement);
    await submit(t.reset.submit);
    await pathIs(page, '/login');
    const signedIn = await authPost(context, 'sign-in/email', { email: ACCOUNTS.reset, password: replacement });
    assert.equal(signedIn.status(), 200, 'the new password signs in');
    await context.clearCookies();
    // The link works once.
    await fill(replacement, replacement);
    await shows(page, t.reset.error);
  } finally { await guest.close(); }
}

// One sign-in per fixture account for the guide runs: better-auth limits sign-ins per client, and the walks and the
// matrix open hundreds of browser contexts. The session cookie of the first sign-in is reused by every later context
// of the same account (the contexts' request clients share their cookies). Fixture accounts only.
import assert from 'node:assert/strict';

const sessions = new Map();

export async function signIn(context, origin, email) {
  const cookies = sessions.get(email);
  if (cookies) {
    await context.addCookies(cookies);
    return;
  }
  for (let attempt = 0; ; attempt += 1) {
    const response = await context.request.post(`${origin}/api/auth/sign-in/email`, { headers: { Origin: origin }, data: { email, password: process.env.QA_PASSWORD } });
    if (response.status() === 429 && attempt < 8) {
      await new Promise((resolve) => setTimeout(resolve, 10_000));
      continue;
    }
    assert.equal(response.status(), 200, `fixture login ${email}`);
    break;
  }
  sessions.set(email, (await context.storageState()).cookies);
}

/** The account's sessions were ended (a ban): the next context signs in again. */
export const forgetSession = (email) => sessions.delete(email);

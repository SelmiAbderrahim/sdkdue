// Runner of the browser QA on the disposable stack. QA_SCOPE picks the suite; without one, the acceptance run goes
// through sign-in, the shell, responsive + keyboard and accessibility.
import { chromium } from 'playwright';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { accessibilitySuite } from './a11y.mjs';
import { auth } from './auth.mjs';
import { dashboardQa } from './dashboard-qa.mjs';
import { guideLauncher } from './guide.mjs';
import { guideMatrix } from './guide-matrix.mjs';
import { guideWalks } from './guide-walks.mjs';
import { journeys } from './journeys.mjs';
import { keyboardSuite } from './keyboard.mjs';
import { ACCOUNTS, ORIGIN, open, watch } from './helpers.mjs';
import { publicPages } from './public-pages.mjs';
import { publicShots } from './public-shots.mjs';
import { redact } from './redaction.mjs';
import { responsive } from './responsive.mjs';
import { screens } from './screens.mjs';
import { shell } from './shell.mjs';
import { translations } from './translations.mjs';

const ACCEPTANCE = { auth, shell, responsive, accessibility: accessibilitySuite, keyboard: keyboardSuite };
const scope = process.env.QA_SCOPE || 'all';
const guide = scope === 'guide-shots' || scope === 'guide-check';
const dir = guide ? '/evidence/guide-shots' : scope === 'guide' ? '/evidence/guide' : scope === 'journeys' ? '/evidence/journeys' : scope === 'dashboard' ? '/evidence/dashboard-qa' : '/evidence/acceptance';
/** `make qa-guide` parts (QA_GUIDE_PART=launcher,matrix; default both). */
const guidePart = part => !process.env.QA_GUIDE_PART || process.env.QA_GUIDE_PART.split(',').includes(part);
mkdirSync(dir, { recursive: true });
rmSync(`${dir}/failure-${scope}.txt`, { force: true });

async function ready() {
  for (let attempt = 0; attempt < 90; attempt += 1) {
    try { if ((await fetch(`${ORIGIN}/api/auth/get-session`)).ok) return; } catch { /* not up yet */ }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error('QA stack failed readiness');
}

// The disposable HTTP origin models production HTTPS clipboard capabilities: full Chromium honors the secure-context
// override, the headless shell does not.
const browser = await chromium.launch({ channel: 'chromium', args: [`--unsafely-treat-insecure-origin-as-secure=${ORIGIN}`] });
const errors = [];
const steps = [];
// The app shell's content policy is report-only (docker/web.nginx.conf): what it would refuse fails the run, in every
// suite and every context.
const newContext = browser.newContext.bind(browser);
browser.newContext = async (options) => {
  const context = await newContext(options);
  await context.exposeBinding('__qaPolicyViolation', (_source, violation) => {
    const line = `content policy violation: ${violation}`;
    if (!errors.includes(line)) errors.push(line);
  });
  await context.addInitScript(() => document.addEventListener('securitypolicyviolation', (event) => {
    window.__qaPolicyViolation(`${location.pathname}: ${event.effectiveDirective} ${event.blockedURI} ${event.sourceFile ?? ''}:${event.lineNumber} ${event.sample ?? ''}`.trim());
  }));
  return context;
};
const run = async (name, suite) => {
  const started = Date.now();
  console.log(`Suite ${name}`);
  try {
    await suite();
    steps.push({ name, status: 'passed', durationMs: Date.now() - started });
  } catch (error) {
    steps.push({ name, status: 'failed', durationMs: Date.now() - started });
    throw new Error(`${name}: ${error.stack}`);
  }
};
try {
  await ready();
  if (guide) await run(scope, () => guideWalks({ browser, origin: ORIGIN, dir, capture: scope === 'guide-shots' }));
  else if (scope === 'guide') {
    // Every part runs; their failures are reported together.
    const failed = [];
    if (guidePart('launcher')) await run('guide-launcher', () => guideLauncher({ browser, origin: ORIGIN, dir, errors })).catch(error => failed.push(error));
    if (guidePart('matrix')) await run('guide-matrix', () => guideMatrix({ browser, origin: ORIGIN, dir })).catch(error => failed.push(error));
    if (failed.length) throw new Error(failed.map(error => String(error?.message ?? error).split('\n')[0]).join(' | '));
  }
  else if (scope === 'public-pages') {
    const user = await open(browser, { email: ACCOUNTS.viewer });
    watch(user.page, errors);
    try { await run(scope, () => publicPages({ browser, origin: ORIGIN, dir, userPage: user.page })); }
    finally { await user.close(); }
  } else if (scope === 'translations') {
    const user = await open(browser, { email: ACCOUNTS.viewer, errors });
    try { await run(scope, () => translations({ browser, origin: ORIGIN, dir, userPage: user.page })); }
    finally { await user.close(); }
  } else if (scope === 'journeys') {
    // Every journey and variant runs; failures are reported together so one defect does not hide the others.
    const failed = [];
    const attempt = (name, suite) => run(name, suite).catch(error => failed.push(error));
    await journeys({ browser, errors, dir, run: attempt });
    if (failed.length) throw new Error(failed.map(error => String(error?.message ?? error).split('\n').slice(0, 3).join(' / ')).join('\n'));
  } else if (scope === 'dashboard') {
    // tests/qa/dashboard-qa.mjs: every part runs and reports its problems together.
    await dashboardQa({ browser, errors, dir, run });
  } else if (scope === 'screens') {
    await run(scope, () => screens({ browser, errors, dir }));
  } else if (scope === 'public-shots') {
    await run(scope, () => publicShots({ browser, errors, dir }));
  } else {
    const suites = scope === 'all' ? Object.entries(ACCEPTANCE) : [[scope, ACCEPTANCE[scope]]];
    for (const [name, suite] of suites) {
      if (!suite) throw new Error(`Unknown QA_SCOPE ${name}`);
      await run(name, () => suite({ browser, errors, dir }));
    }
  }
  if (errors.length) throw new Error(`browser console/page errors:\n${errors.join('\n')}`);
  console.log(`Acceptance: ${steps.length} suite(s) passed`);
} catch (error) {
  // Redacted, and never a login, a form value, storage state, a request body or a cookie.
  writeFileSync(`${dir}/failure-${scope}.txt`, redact(error.stack));
  console.error(redact(error.message));
  process.exitCode = 1;
} finally {
  writeFileSync(`${dir}/results-${scope}.json`, JSON.stringify({ scope, steps, errors: errors.map(value => redact(value)) }, null, 2));
  await browser.close();
}

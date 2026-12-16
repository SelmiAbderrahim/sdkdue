// Lab budgets only (make seo-lab): the same measurement seo-runtime.mjs runs in
// `make qa-public-pages`, against the disposable SEO stack, so a build before and
// after a change can be compared under identical conditions.
import { chromium } from 'playwright';
import { labBudgets } from './seo-runtime.mjs';

const origin = process.env.QA_ORIGIN ?? 'http://web';
const browser = await chromium.launch({ channel: 'chromium' });
const findings = [];
const results = [];
try {
  await labBudgets({ browser, origin, dir: '/evidence', fail: (path, issue) => findings.push(`${path}: ${issue}`), results });
} finally { await browser.close(); }
for (const result of results) console.log(JSON.stringify(result.labBudget));
for (const finding of findings) console.log(`over budget: ${finding}`);
process.exit(findings.length ? 1 : 0);

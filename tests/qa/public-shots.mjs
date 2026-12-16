// Browser check: every public page in light and dark, English and Arabic, at 390 px and desktop, as a guest.
// Each view must render one h1, keep the language's direction and theme, not scroll sideways and carry the
// non-affiliation notice. With JavaScript disabled every page must still show its prerendered content (h1, main text,
// footer notice). The deadline check must answer from the rules in the browser without sending what was typed.
// Screenshots land in /evidence/public-shots.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { ORIGIN, overflow, watch } from './helpers.mjs';
import { PUBLIC_PAGES } from './public-paths.mjs';

const NOTICE = 'SDKDue is not affiliated with, endorsed by or sponsored by Google.';
const VARIANTS = [];
for (const theme of ['light', 'dark']) for (const locale of ['en', 'ar']) for (const width of [390, 1440]) VARIANTS.push({ theme, locale, width });

const name = path => path.replace(/^\//, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'home';

async function guest(browser, { width, theme, javaScriptEnabled = true, errors }) {
	const context = await browser.newContext({ viewport: { width, height: 860 }, reducedMotion: 'reduce', locale: 'en-US', javaScriptEnabled });
	if (theme) await context.addInitScript(value => localStorage.setItem('sdkdue-theme', value), theme);
	const page = await context.newPage();
	page.setDefaultTimeout(20_000);
	if (errors) watch(page, errors);
	return { context, page };
}

/** The deadline check answers in the browser; nothing typed leaves it. */
async function deadlineCheck({ browser, errors, findings }) {
	const { context, page } = await guest(browser, { width: 1280, theme: 'light', errors });
	const sent = [];
	page.on('request', request => { const body = request.postData() ?? ''; if (/\b(29|ShotsQA)\b/.test(`${request.url()} ${body}`)) sent.push(request.url()); });
	try {
		await page.goto(`${ORIGIN}/deadline-check?lng=en`);
		await page.locator('main h1').waitFor();
		await page.waitForLoadState('networkidle').catch(() => {});
		const level = page.locator('main input[inputmode="numeric"], main input[type="number"]').first();
		const appName = page.locator('main input[type="text"]').first();
		if (await appName.count()) await appName.fill('ShotsQA');
		await level.fill('29');
		const result = page.locator('main [data-status="overdue"]').first();
		await result.waitFor({ timeout: 10_000 }).catch(() => findings.push('/deadline-check: no overdue result for an app at API 29'));
		await page.waitForTimeout(1500);
		if (sent.length) findings.push(`/deadline-check: typed values sent to ${sent.join(', ')}`);
		if (/29|ShotsQA/.test(page.url())) findings.push('/deadline-check: typed values in the URL');
	} finally { await context.close(); }
}

// Chunks that belong to the signed-in app. A public page that downloads one ships signed-in code.
const SIGNED_IN_CHUNK = /\/assets\/(dashboard|portfolio-page|listing-|import-page|channels-page|api-keys|api-docs|reminder-settings|developer-accounts|help-)/;

/** JavaScript each public page downloads (English, desktop, after idle), and no signed-in chunk. */
async function publicBundles({ browser, findings }) {
	const { context, page } = await guest(browser, { width: 1280, theme: 'light' });
	const bundles = [];
	try {
		for (const path of PUBLIC_PAGES) {
			await page.goto(`${ORIGIN}${path}`);
			await page.locator('main h1').first().waitFor();
			await page.waitForLoadState('networkidle').catch(() => {});
			const scripts = await page.evaluate(() => performance.getEntriesByType('resource')
				.filter(entry => entry.initiatorType === 'script' || entry.name.endsWith('.js'))
				.map(entry => ({ name: new URL(entry.name).pathname, transfer: entry.transferSize, decoded: entry.decodedBodySize })));
			const own = scripts.filter(entry => entry.name.startsWith('/assets/'));
			bundles.push({ path, files: own.length, transferBytes: own.reduce((sum, entry) => sum + entry.transfer, 0), decodedBytes: own.reduce((sum, entry) => sum + entry.decoded, 0) });
			for (const entry of own) if (SIGNED_IN_CHUNK.test(entry.name)) findings.push(`${path}: downloads signed-in chunk ${entry.name}`);
		}
	} finally { await context.close(); }
	return bundles;
}

export async function publicShots({ browser, errors, dir }) {
	const out = `${dir}/public-shots`;
	mkdirSync(out, { recursive: true });
	const findings = [];
	const shots = [];
	for (const variant of VARIANTS) {
		const { context, page } = await guest(browser, { width: variant.width, theme: variant.theme, errors });
		try {
			for (const path of PUBLIC_PAGES) {
				const label = `${path} ${variant.theme}/${variant.locale}@${variant.width}`;
				await page.goto(`${ORIGIN}${path}?lng=${variant.locale}`);
				await page.locator('main h1').first().waitFor();
				await page.waitForLoadState('networkidle').catch(() => {});
				await page.waitForTimeout(300);
				const view = await page.evaluate(() => ({
					h1: document.querySelectorAll('h1').length,
					dir: document.documentElement.dir || 'ltr',
					lang: document.documentElement.lang,
					dark: document.documentElement.classList.contains('dark'),
					notice: document.querySelector('footer [data-non-affiliation]')?.textContent?.trim() ?? '',
				}));
				if (view.h1 !== 1) findings.push(`${label}: ${view.h1} h1`);
				if (view.dir !== (variant.locale === 'ar' ? 'rtl' : 'ltr')) findings.push(`${label}: direction ${view.dir}`);
				if (view.lang !== variant.locale) findings.push(`${label}: lang ${view.lang}`);
				if (view.dark !== (variant.theme === 'dark')) findings.push(`${label}: theme`);
				if (!view.notice) findings.push(`${label}: no non-affiliation notice`);
				if (variant.locale === 'en' && !view.notice.startsWith(NOTICE)) findings.push(`${label}: notice ${JSON.stringify(view.notice.slice(0, 80))}`);
				const scroll = await overflow(page);
				if (scroll > 1) findings.push(`${label}: horizontal page scroll of ${scroll}px`);
				const file = `${variant.theme}-${variant.locale}-${variant.width}-${name(path)}.jpg`;
				await page.screenshot({ path: `${out}/${file}`, fullPage: true, type: 'jpeg', quality: 70 });
				shots.push(file);
			}
		} finally { await context.close(); }
	}

	// Without JavaScript the prerendered document is the page.
	for (const locale of ['en', 'ar']) {
		const { context, page } = await guest(browser, { width: 1280, javaScriptEnabled: false });
		try {
			for (const path of PUBLIC_PAGES) {
				const label = `${path} no-js/${locale}`;
				const response = await page.goto(`${ORIGIN}${path}${locale === 'en' ? '' : `?lng=${locale}`}`);
				if (response?.status() !== 200) findings.push(`${label}: status ${response?.status()}`);
				const view = await page.evaluate(() => {
					const visible = element => { if (!element) return false; const r = element.getBoundingClientRect(); const s = getComputedStyle(element); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0; };
					const h1 = document.querySelector('main h1');
					return {
						h1: h1?.textContent?.trim() ?? '',
						h1Visible: visible(h1),
						text: (document.querySelector('main')?.textContent ?? '').replace(/\s+/g, ' ').trim().length,
						notice: Boolean(document.querySelector('footer [data-non-affiliation]')?.textContent?.trim()),
						lang: document.documentElement.lang,
						// The public layout's own stylesheet is linked by the prerender (no JavaScript needed).
						publicCss: [...document.styleSheets].some(sheet => { try { return [...sheet.cssRules].some(rule => rule.cssText.includes('.sdkdue-public')); } catch { return false; } }),
						headerHeight: Math.round(document.querySelector('header')?.getBoundingClientRect().height ?? 0),
					};
				});
				if (!view.publicCss) findings.push(`${label}: the public stylesheet is not loaded without JavaScript`);
				if (!view.headerHeight || view.headerHeight > 160) findings.push(`${label}: masthead ${view.headerHeight}px tall without JavaScript`);
				if (!view.h1 || !view.h1Visible) findings.push(`${label}: h1 not shown without JavaScript`);
				if (view.text < 200) findings.push(`${label}: only ${view.text} characters of main content`);
				if (!view.notice) findings.push(`${label}: no non-affiliation notice`);
				if (view.lang !== locale) findings.push(`${label}: lang ${view.lang}`);
				if (locale === 'en' && ['/', '/deadline-check', '/requirements'].includes(path)) {
					const file = `nojs-${locale}-${name(path)}.jpg`;
					await page.screenshot({ path: `${out}/${file}`, fullPage: true, type: 'jpeg', quality: 70 });
					shots.push(file);
				}
			}
		} finally { await context.close(); }
	}

	await deadlineCheck({ browser, errors, findings });
	const bundles = await publicBundles({ browser, findings });
	writeFileSync(`${out}/public-shots.json`, JSON.stringify({ shots, bundles, findings }, null, 2));
	assert.deepEqual(findings, [], 'public page findings');
}

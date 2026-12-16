// node --test scripts/seo-audit.test.mjs — the SEO gate's own regression tests.
// An in-process HTTP server serves a small site that meets the contract; each
// case breaks one thing and asserts the gate names the rule that guards it.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";

import { contentSecurityPolicy } from "./app-shell-headers.mjs";
import {
	appShellFailures, audit, canonicalFor, createFetcher, decodeEntities, documentLanguage, headFailures, parseDocument, parseRobots,
	parseSitemap, pngSize, robotsAllows, structuredDataFailures,
} from "./seo-audit.mjs";

const LANGS = ["en", "ar", "fr", "de", "es"];
const COPY = {
	en: { home: "Target API deadlines for Android app teams | SDKDue", about: "About target API deadline tracking | SDKDue", word: "Deadlines" },
	ar: { home: "مواعيد مستوى API المستهدف لتطبيقات أندرويد | SDKDue", about: "حول تتبع مواعيد مستوى API المستهدف | SDKDue", word: "المواعيد" },
	fr: { home: "Échéances d’API cible des applications Android | SDKDue", about: "À propos du suivi des échéances d’API | SDKDue", word: "Échéances" },
	de: { home: "Target-API-Fristen für Android-App-Teams | SDKDue", about: "Über die Verfolgung von Target-API-Fristen | SDKDue", word: "Fristen" },
	es: { home: "Plazos de API objetivo para apps de Android | SDKDue", about: "Acerca del seguimiento de plazos de API | SDKDue", word: "Plazos" },
};
const description = (lang, page) => `${COPY[lang].word} ${page}: `.padEnd(130, "x");

function page(site, pathname, lang, mutate = {}) {
	const url = (code) => `${site}${pathname}${code === "en" ? "" : `?lng=${code}`}`;
	const link = (target) => `${target}${lang === "en" ? "" : `${target.includes("?") ? "&" : "?"}lng=${lang}`}`;
	const title = mutate.title ?? COPY[lang][pathname === "/" ? "home" : "about"];
	const ld = pathname === "/"
		? [{ "@context": "https://schema.org", "@type": "WebSite", name: "SDKDue", url: `${site}/`, inLanguage: lang }, { "@type": "Organization", name: "SDKDue", url: `${site}/` }, { "@type": "SoftwareApplication", name: "SDKDue", url: `${site}/`, inLanguage: lang, offers: { "@type": "Offer", price: "0", priceCurrency: "USD" } }]
		: [{ "@context": "https://schema.org", "@type": "BreadcrumbList", inLanguage: lang, itemListElement: [{ "@type": "ListItem", position: 1, name: "SDKDue", item: url(lang).replace(pathname, "/").replace("//?", "/?") }, { "@type": "ListItem", position: 2, name: "About", item: url(lang) }] }];
	if (mutate.ld) ld.push(mutate.ld);
	return `<!doctype html><html lang="${mutate.lang ?? lang}" dir="${lang === "ar" ? "rtl" : "ltr"}"><head>
<title>${title}</title>
<meta name="description" content="${mutate.description ?? description(lang, pathname)}">
<link rel="canonical" href="${mutate.canonical ?? url(lang)}">
${LANGS.map((code) => `<link rel="alternate" hreflang="${code}" href="${url(code)}">`).join("\n")}
<link rel="alternate" hreflang="x-default" href="${url("en")}">
<meta property="og:type" content="website"><meta property="og:site_name" content="SDKDue"><meta property="og:title" content="${title}">
<meta property="og:description" content="d"><meta property="og:url" content="${url(lang)}"><meta property="og:image" content="${site}/og.png">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="SDKDue">
<meta property="og:locale" content="en_US"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="t">
<meta name="twitter:description" content="d"><meta name="twitter:image" content="${site}/og.png">
<link rel="stylesheet" href="/assets/app.css">${mutate.head ?? ""}
${ld.map((node) => `<script type="application/ld+json">${JSON.stringify(node)}</script>`).join("")}
</head><body><div id="root"><h1>${COPY[lang].word} ${pathname}</h1>${mutate.body ?? ""}
<nav><a href="${link("/")}">Home</a> <a href="${link(mutate.aboutLink ?? "/about")}">About</a></nav>
<nav>${LANGS.map((code) => `<a href="${url(code)}" hreflang="${code}">${code}</a>`).join(" ")}</nav></div></body></html>`;
}

function serve(site, overrides = {}) {
	const pages = new Map();
	for (const pathname of ["/", "/about"]) for (const lang of LANGS) pages.set(`${pathname}${lang === "en" ? "" : `?lng=${lang}`}`, page(site, pathname, lang, overrides.mutate?.(pathname, lang) ?? {}));
	const sitemap = `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${[...pages.keys()].map((key) => {
		const pathname = key.split("?")[0];
		return `<url><loc>${site}${key}</loc>${LANGS.map((code) => `<xhtml:link rel="alternate" hreflang="${code}" href="${site}${pathname}${code === "en" ? "" : `?lng=${code}`}"/>`).join("")}<xhtml:link rel="alternate" hreflang="x-default" href="${site}${pathname}"/></url>`;
	}).join("")}</urlset>`;
	const robots = overrides.robots ?? `User-agent: *\nAllow: /\nDisallow: /dashboard\nDisallow: /api/\n\nSitemap: ${site}/sitemap.xml\n`;
	return createServer((request, response) => {
		const url = new URL(request.url, "http://x");
		const send = (status, type, body, headers = {}) => { response.writeHead(status, { "content-type": type, ...headers }); response.end(body); };
		const html = { "cache-control": "no-cache", etag: '"v1"' };
		if (overrides.handler?.(url, send)) return;
		const lng = url.searchParams.get("lng");
		if (url.pathname === "/robots.txt") return send(200, "text/plain", robots);
		if (url.pathname === "/sitemap.xml") return send(200, "application/xml", sitemap);
		if (url.pathname === "/llms.txt") return send(200, "text/plain", `- [Home](${site}/)`);
		if (url.pathname === "/favicon.ico") return send(200, "image/x-icon", "ico", { "cache-control": "max-age=86400" });
		if (url.pathname === "/og.png") return send(200, "image/png", "png", { "cache-control": "max-age=86400" });
		if (url.pathname === "/assets/app.css") return send(200, "text/css", "body{}", { "cache-control": "public, max-age=31536000, immutable" });
		if (url.pathname === "/index.html") return send(301, "text/html", "", { location: `/${url.search}` });
		if (/^\/about(\/+|\/index\.html)$/.test(url.pathname)) return send(301, "text/html", "", { location: `/about${url.search}` });
		const auth = ["/login", "/signup", "/forgot-password", "/reset-password"].includes(url.pathname);
		if (auth) return send(200, "text/html", `<html lang="en"><head><title>Sign in | SDKDue</title><meta name="description" content="Sign in"><link rel="canonical" href="${site}${url.pathname}"><meta name="robots" content="noindex, follow"></head><body><div id="root"><h1>Sign in</h1></div></body></html>`, { "x-robots-tag": "noindex, follow" });
		if (/^\/(dashboard)/.test(url.pathname)) return send(200, "text/html", '<div id="root"></div>', { "x-robots-tag": "noindex, nofollow" });
		if (url.pathname === "/" || url.pathname === "/about") {
			const key = `${url.pathname}${lng && LANGS.includes(lng) && lng !== "en" ? `?lng=${lng}` : ""}`;
			return send(200, "text/html; charset=utf-8", pages.get(key), html);
		}
		return send(404, "text/html", '<div id="root"></div>', { "x-robots-tag": "noindex" });
	});
}

const CONFIG = {
	legacyRedirects: {}, robotsDisallow: ["/dashboard", "/api/trpc/x"],
	noindexPages: [{ path: "/login", robots: "noindex, follow", head: true }],
	headerRobots: [{ path: "/dashboard", robots: "noindex, nofollow" }],
	internalFiles: ["/app.html"], unknownPaths: ["/nope"],
};

async function run(overrides = {}, extra = {}, options = {}) {
	const server = serve("https://site.test", overrides);
	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
	const base = `http://127.0.0.1:${server.address().port}`;
	try {
		return await audit({ base, site: "https://site.test", config: { ...CONFIG, ...extra }, fetcher: createFetcher({ concurrency: 8 }), ...options });
	} finally {
		server.close();
	}
}
const rules = (report) => new Set(report.failures.map((failure) => failure.rule));

test("a site that meets the contract passes", async () => {
	const report = await run();
	assert.deepEqual(report.failures, []);
	assert.equal(report.counts.indexable, 10);
});

test("the indexable surface must equal the configured page list", async () => {
	const fixture = await run();
	const paths = [...new Set(fixture.pages.map((page) => { const pathname = new URL(page.url).pathname; return pathname.length > 1 ? pathname.replace(/\/+$/, "") : "/"; }))];
	assert.deepEqual((await run({}, { indexablePages: paths })).failures, []);
	const missing = await run({}, { indexablePages: [...paths, "/requirements/wear-os"] });
	assert.ok(missing.failures.some((failure) => failure.rule === "indexable-pages" && failure.url.endsWith("/requirements/wear-os")));
	const extra = await run({}, { indexablePages: paths.filter((path) => path !== "/") });
	assert.ok(extra.failures.some((failure) => failure.rule === "indexable-pages" && /indexable document not in indexablePages/.test(failure.detail)));
});

test("a redirecting canonical URL is caught", async () => {
	const report = await run({ handler: (url, send) => url.pathname === "/about" && !url.search.includes("x") ? (send(301, "text/html", "", { location: "/about/" }), true) : false });
	assert.ok(rules(report).has("sitemap-errors"));
	assert.ok(rules(report).has("links-to-redirects"));
});

test("English HTML on a language URL is caught", async () => {
	const report = await run({ mutate: (pathname, lang) => (lang === "de" ? { lang: "en", canonical: `https://site.test${pathname}` } : {}) });
	assert.ok(rules(report).has("html-lang"));
	assert.ok(rules(report).has("canonical-mismatch"));
});

test("a boot script that blanks the title or hides content is caught (R4, R12)", async () => {
	const head = `<style>html[data-locale-pending] #root { display: none; }</style><script>document.title = 'SDKDue';</script><script src="/boot.js"></script>`;
	const report = await run({ mutate: () => ({ head }) });
	for (const rule of ["content-hidden-before-js", "boot-title-overwrite", "render-blocking-script"]) assert.ok(rules(report).has(rule), rule);
});

test("an external boot script that blanks the title is caught", async () => {
	const report = await run({
		mutate: () => ({ head: '<script src="/boot.js"></script>' }),
		handler: (url, send) => url.pathname === "/boot.js" ? (send(200, "text/javascript", "document.title = 'SDKDue';", { "cache-control": "max-age=60" }), true) : false,
	});
	assert.ok(report.failures.some((failure) => failure.rule === "boot-title-overwrite" && /boot\.js/.test(failure.detail)));
});

test("an indexable page without a head is caught", async () => {
	const report = await run({ handler: (url, send) => url.pathname === "/about" && !url.search ? (send(200, "text/html", '<html lang="en"><body><div id="root"></div></body></html>', { "cache-control": "no-store" }), true) : false });
	for (const rule of ["title-count", "description-count", "h1-count", "canonical-count", "html-uncacheable"]) assert.ok(rules(report).has(rule), rule);
});

test("soft 404s and reachable internal files are caught", async () => {
	const report = await run({ handler: (url, send) => ["/nope", "/app.html"].includes(url.pathname) ? (send(200, "text/html", '<div id="root"></div>'), true) : false });
	assert.ok(rules(report).has("soft-404"));
	assert.ok(rules(report).has("internal-file-reachable"));
});

test("title and description limits, brand position and years are enforced", async () => {
	const report = await run({ mutate: (pathname, lang) => (pathname === "/about" && lang === "en" ? { title: "SDKDue vs Another Tool: target API deadline tracking compared (2019)", description: "Too short." } : {}) });
	for (const rule of ["title-length", "title-brand-last", "title-stale-year", "description-length"]) assert.ok(rules(report).has(rule), rule);
});

test("a second <title> inside an inline SVG is caught (R10)", async () => {
	const report = await run({ mutate: () => ({ body: '<svg role="img"><title id="x">Chart</title></svg>' }) });
	assert.ok(rules(report).has("title-count"));
});

test("merchant-listing shapes and invented ratings are caught (R11)", async () => {
	const report = await run({ mutate: (pathname) => (pathname === "/" ? { ld: { "@type": "Product", name: "SDKDue Cloud", aggregateRating: { "@type": "AggregateRating", ratingValue: 5 }, offers: { "@type": "Offer", price: "9" } } } : {}) });
	assert.ok(rules(report).has("structured-data-merchant"));
	assert.ok(rules(report).has("structured-data-invented"));
});

test("an FAQ that is not on the page is caught", async () => {
	const report = await run({ mutate: (pathname) => (pathname === "/about" ? { ld: { "@type": "FAQPage", mainEntity: [{ "@type": "Question", name: "Is it free?", acceptedAnswer: { "@type": "Answer", text: "Yes." } }] } } : {}) });
	assert.ok(rules(report).has("faq-not-visible"));
});

test("links that drop the language and unlocalized copy are caught", async () => {
	const report = await run({ mutate: (pathname, lang) => (lang === "fr" ? { aboutLink: "/about?lng=en", title: COPY.en[pathname === "/" ? "home" : "about"] } : {}) });
	assert.ok(rules(report).has("links-change-language"));
	assert.ok(rules(report).has("not-localized"));
});

test("robots.txt that 404s, blocks assets or blocks a noindex page is caught", async () => {
	assert.ok(rules(await run({ handler: (url, send) => url.pathname === "/robots.txt" ? (send(404, "text/html", "nope"), true) : false })).has("robots-unreachable"));
	const report = await run({ robots: "User-agent: *\nDisallow: /assets/\nDisallow: /login\nSitemap: https://site.test/sitemap.xml\n" });
	assert.ok(rules(report).has("robots-blocks-resource"));
	assert.ok(rules(report).has("robots-blocks-noindex"));
	assert.ok(rules(report).has("robots-missing-disallow"));
});

test("pages deeper than three clicks are caught", async () => {
	const report = await run({ mutate: () => ({}) }, {});
	assert.ok(!rules(report).has("deep-pages"));
	const unreachable = await run({ mutate: (pathname, lang) => (lang === "es" ? { aboutLink: "/" } : {}) });
	assert.ok(rules(unreachable).has("deep-pages"));
});

test("a retained asset that is gone, or a missing file answered with HTML, is caught (R13)", async () => {
	const report = await run({ handler: (url, send) => {
		if (url.pathname === "/assets/old.css") return send(200, "text/css", "body{}"), true;
		if (url.pathname === "/assets/gone.js") return send(404, "text/html", "<html>not found</html>"), true;
		return false;
	} }, { retainedAssets: { "/assets/old.css": "text/css", "/assets/older.css": "text/css" }, missingStatic: ["/assets/gone.js"] });
	assert.ok(report.failures.some((failure) => failure.rule === "broken-resources" && failure.url.endsWith("/assets/older.css")));
	assert.ok(!report.failures.some((failure) => failure.url.endsWith("/assets/old.css")));
	assert.ok(report.failures.some((failure) => failure.rule === "missing-static"));
});

test("a missing picture answered with an image type is caught", async () => {
	const answer = (type) => run({ handler: (url, send) => url.pathname === "/gone.png" ? (send(404, type, "Not found\n"), true) : false }, { missingStatic: ["/gone.png"] });
	assert.deepEqual((await answer("text/plain")).failures, []);
	assert.ok(rules(await answer("image/png")).has("missing-static"));
});

/** The first 24 bytes of a PNG: signature, IHDR, width, height. */
function png(size) {
	const bytes = Buffer.alloc(24);
	bytes.write("\x89PNG\r\n\x1a\n", 0, "latin1");
	bytes.writeUInt32BE(13, 8);
	bytes.write("IHDR", 12, "latin1");
	bytes.writeUInt32BE(size, 16);
	bytes.writeUInt32BE(size, 20);
	return bytes;
}

test("the manifest and the icons answer with their type and their stated size", async () => {
	const head = '<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" sizes="180x180" href="/touch.png">';
	const site = ({ type = "application/manifest+json", icons = [192, 512], drawn = {}, links = head } = {}) => run({
		mutate: () => ({ head: links }),
		handler: (url, send) => {
			if (url.pathname === "/manifest.webmanifest") return send(200, type, JSON.stringify({ icons: icons.map((size) => ({ src: `/${size}.png`, sizes: `${size}x${size}`, type: "image/png" })) })), true;
			const size = { "/192.png": 192, "/512.png": 512, "/touch.png": 180 }[url.pathname];
			return size ? (send(200, "image/png", png(drawn[size] ?? size)), true) : false;
		},
	}, { webManifest: "/manifest.webmanifest" });
	assert.equal(pngSize(png(180)), "180x180");
	assert.equal(pngSize(Buffer.from("<html>")), null);
	assert.deepEqual((await site()).failures, []);
	assert.ok(rules(await site({ type: "application/octet-stream" })).has("web-manifest"));
	assert.ok((await site({ icons: [512] })).failures.some((failure) => failure.rule === "web-manifest" && /192x192/.test(failure.detail)));
	assert.ok((await site({ links: "" })).failures.some((failure) => failure.rule === "web-manifest" && /link/.test(failure.detail)));
	for (const size of [192, 180]) assert.ok((await site({ drawn: { [size]: 100 } })).failures.some((failure) => failure.rule === "icon-size" && /100x100/.test(failure.detail)), String(size));
});

test("an app shell without its security headers, or with another shell's hashes, is caught", async () => {
	const body = '<script>theme()</script><script type="application/json">{}</script><div id="root"></div>';
	const headers = { "permissions-policy": "camera=()", "content-security-policy-report-only": contentSecurityPolicy(body), "cache-control": "no-store", vary: "Accept-Encoding, Cookie", "x-robots-tag": "noindex, nofollow" };
	assert.deepEqual(appShellFailures({ headers, body }), []);
	for (const name of Object.keys(headers)) assert.equal(appShellFailures({ headers: { ...headers, [name]: undefined }, body }).length, 1, name);
	assert.equal(appShellFailures({ headers, body: body.replace("theme()", "changed()") }).length, 1, "stale hash");
	const unsafe = headers["content-security-policy-report-only"].replace("script-src", "script-src 'unsafe-inline'");
	assert.deepEqual(appShellFailures({ headers: { ...headers, "content-security-policy-report-only": unsafe }, body }), ["script-src allows 'unsafe-inline'"]);
	assert.ok(rules(await run({}, { appShells: ["/dashboard"] })).has("app-shell-headers"));
});

test("a live run skips the QA project's planted retained-asset fixtures, still checks missing files", async () => {
	const report = await run({ handler: (url, send) => {
		if (url.pathname === "/assets/gone.js") return send(404, "text/html", "<html>not found</html>"), true;
		return false;
	} }, { retainedAssets: { "/assets/older.css": "text/css" }, missingStatic: ["/assets/gone.js"] }, { retainedFixtures: false });
	assert.ok(!report.failures.some((failure) => failure.rule === "broken-resources" && failure.url.endsWith("/assets/older.css")));
	assert.ok(report.failures.some((failure) => failure.rule === "missing-static"));
});

test("helpers", () => {
	assert.equal(decodeEntities("a &amp; b &#x27;c&#39; &quot;"), "a & b 'c' \"");
	assert.equal(documentLanguage("https://x/a?lng=de"), "de");
	assert.equal(documentLanguage("https://x/a?lng=en"), "en");
	assert.equal(documentLanguage("https://x/a?lng=DE"), "en");
	assert.equal(canonicalFor("https://x/a/?lng=fr&utm=1", "https://x"), "https://x/a?lng=fr");
	assert.equal(canonicalFor("https://x/?lng=en", "https://x"), "https://x/");
	const robots = parseRobots("User-agent: *\nAllow: /\nDisallow: /dashboard\nSitemap: https://x/sitemap.xml");
	assert.equal(robotsAllows(robots, "/dashboard/x"), false);
	assert.equal(robotsAllows(robots, "/guide"), true);
	assert.deepEqual(robots.sitemaps, ["https://x/sitemap.xml"]);
	const [entry] = parseSitemap('<urlset><url><loc>https://x/a?lng=de&amp;b=1</loc><xhtml:link rel="alternate" hreflang="en" href="https://x/a"/></url></urlset>');
	assert.equal(entry.loc, "https://x/a?lng=de&b=1");
	assert.deepEqual(entry.alternates, [{ hreflang: "en", href: "https://x/a" }]);
	const doc = parseDocument('<html lang="en"><head><title>A</title></head><body><svg><title>B</title></svg><h1>X <b>Y</b></h1><script>var t="<h1>no</h1>"</script></body></html>');
	assert.deepEqual(doc.titles, ["A", "B"]);
	assert.deepEqual(doc.h1, ["X Y"]);
	assert.ok(headFailures(doc, { url: "https://x/", site: "https://x", language: "en" }).some(([rule]) => rule === "title-count"));
	const ld = structuredDataFailures({ jsonLd: ['{"@type":"WebSite","inLanguage":"de"}'], visibleText: "" }, { url: "https://x/", site: "https://x", language: "en", isHome: true, pathname: "/" });
	assert.ok(ld.failures.some(([rule]) => rule === "structured-data-language"));
});

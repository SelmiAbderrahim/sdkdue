#!/usr/bin/env node
/**
 * Repository-owned SEO gate: crawls a built site the way a search engine that
 * never runs JavaScript does, and fails on any regression of the public-page
 * contract in `docs/frontend.md`.
 *
 *   node scripts/seo-audit.mjs --base http://web [--site https://example.org]
 *        [--out report.json] [--config scripts/seo-audit.config.json]
 *        [--host-checks] [--rate 4] [--concurrency 4]
 *
 * `--base` is where requests go; `--site` is the origin the pages declare in
 * canonicals, hreflang and the sitemap (default: `--base`). `--host-checks`
 * adds the deployment-edge rules (`www` → apex, `http` → `https`, one hop) and
 * skips the retained-asset fixtures that only the sdkdue-qa-seo project plants.
 *
 * Dependency-free (Node ≥ 20 `fetch`). Reads robots.txt and sitemap.xml,
 * follows internal links found in the raw HTML only, probes the
 * non-canonical URL forms, and checks every rule that does not need a
 * browser. Exit code 1 on any failure.
 *
 * @module scripts/seo-audit
 */

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { inlineScriptHashes } from "./app-shell-headers.mjs";

export const LANGUAGES = ["en", "ar", "fr", "de", "es"];
export const RTL = new Set(["ar"]);
export const TITLE_RANGE = [30, 60];
export const DESCRIPTION_RANGE = [110, 160];
export const MAX_DEPTH = 3;
const USER_AGENT = "SDKDueSEOAudit/1.0 (+repository SEO gate; raw HTML only)";
/** Structured-data types that make a page eligible for shop rich results. */
const MERCHANT_TYPES = new Set(["Product", "ProductGroup", "IndividualProduct", "ProductModel", "SomeProducts"]);
const FORBIDDEN_LD_KEYS = ["aggregateRating", "review", "reviews"];
const OG_REQUIRED = ["og:type", "og:site_name", "og:title", "og:description", "og:url", "og:image", "og:image:width", "og:image:height", "og:image:alt", "og:locale"];
const TWITTER_REQUIRED = ["twitter:card", "twitter:title", "twitter:description", "twitter:image"];
const MIME_BY_EXT = {
	css: /^text\/css/, js: /javascript/, mjs: /javascript/, woff2: /^font\/woff2|application\/(font-woff2|octet-stream)/,
	png: /^image\/png/, jpg: /^image\/jpe?g/, jpeg: /^image\/jpe?g/, webp: /^image\/webp/, svg: /^image\/svg\+xml/,
	ico: /^image\/(x-icon|vnd\.microsoft\.icon)/, json: /json/, webmanifest: /^application\/manifest\+json/, xml: /xml/, txt: /^text\/plain/, mp4: /^video\/mp4/, webm: /^video\/webm/,
};

// ---------------------------------------------------------------------------
// Raw-HTML parsing (regex level, like the crawlers this gate stands in for)
// ---------------------------------------------------------------------------

const ENTITIES = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };
export function decodeEntities(value) {
	return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity) => {
		if (entity[0] === "#") {
			const code = entity[1].toLowerCase() === "x" ? Number.parseInt(entity.slice(2), 16) : Number.parseInt(entity.slice(1), 10);
			return Number.isFinite(code) ? String.fromCodePoint(code) : match;
		}
		return ENTITIES[entity.toLowerCase()] ?? match;
	});
}

export function parseAttributes(source) {
	const attributes = {};
	for (const match of source.matchAll(/([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+)))?/g)) {
		const name = match[1].toLowerCase();
		if (name in attributes) continue;
		attributes[name] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? "");
	}
	return attributes;
}

/** Start tags named `name` anywhere in `html` (scripts and comments removed first). */
export function startTags(html, name) {
	const pattern = new RegExp(`<${name}(?=[\\s/>])([^>]*)>`, "gi");
	return [...html.matchAll(pattern)].map(match => parseAttributes(match[1]));
}

export function stripNonContent(html) {
	return html
		.replace(/<!--[\s\S]*?-->/g, " ")
		.replace(/<script\b[\s\S]*?<\/script>/gi, " ")
		.replace(/<style\b[\s\S]*?<\/style>/gi, " ")
		.replace(/<template\b[\s\S]*?<\/template>/gi, " ");
}

export function textOf(fragment) {
	return decodeEntities(fragment.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

/** Inner text of every `<name>` element (non-nesting elements: title, h1). */
export function elementTexts(html, name) {
	return [...html.matchAll(new RegExp(`<${name}(?=[\\s>])[^>]*>([\\s\\S]*?)</${name}>`, "gi"))].map(match => textOf(match[1]));
}

export function parseDocument(rawHtml) {
	const html = rawHtml.replace(/<!--[\s\S]*?-->/g, " ");
	const content = stripNonContent(rawHtml);
	const headMatch = /<head\b[^>]*>([\s\S]*?)<\/head>/i.exec(html);
	const head = headMatch?.[1] ?? "";
	const htmlTag = startTags(html, "html")[0] ?? {};
	const metas = startTags(html, "meta");
	const links = startTags(html, "link");
	const metaValues = key => metas.filter(meta => (meta.name ?? meta.property ?? "").toLowerCase() === key).map(meta => meta.content ?? "");
	const jsonLd = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
		.filter(match => /application\/ld\+json/i.test(parseAttributes(match[1]).type ?? ""))
		.map(match => match[2]);
	const headScripts = [...head.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].map(match => ({ attributes: parseAttributes(match[1]), body: match[2] }));
	const styles = [...head.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map(match => match[1]);
	return {
		lang: htmlTag.lang ?? null,
		dir: htmlTag.dir ?? null,
		htmlAttributes: htmlTag,
		// Every <title> in the document counts, including one inside an inline SVG.
		titles: elementTexts(html.replace(/<script\b[\s\S]*?<\/script>/gi, " "), "title"),
		descriptions: metaValues("description"),
		robots: metaValues("robots"),
		h1: elementTexts(content, "h1"),
		canonicals: links.filter(link => (link.rel ?? "").toLowerCase() === "canonical").map(link => link.href ?? ""),
		alternates: links.filter(link => (link.rel ?? "").toLowerCase() === "alternate" && link.hreflang).map(link => ({ hreflang: link.hreflang.toLowerCase(), href: link.href ?? "" })),
		meta: Object.fromEntries([...OG_REQUIRED, ...TWITTER_REQUIRED, "og:locale:alternate"].map(key => [key, metaValues(key)])),
		jsonLd,
		anchors: startTags(content, "a").map(anchor => anchor.href).filter(href => href !== undefined),
		resources: [
			...links.filter(link => /\b(stylesheet|preload|modulepreload|icon|apple-touch-icon|manifest)\b/i.test(link.rel ?? "")).map(link => link.href),
			...startTags(html, "script").map(script => script.src),
			...startTags(content, "img").map(image => image.src),
			...startTags(content, "source").map(source => source.src),
			...metaValues("og:image"),
		].filter(Boolean),
		headScripts,
		styles,
		visibleText: textOf(content),
	};
}

// ---------------------------------------------------------------------------
// URL helpers
// ---------------------------------------------------------------------------

export function documentLanguage(url) {
	const lng = new URL(url).searchParams.get("lng");
	return LANGUAGES.includes(lng ?? "") && lng !== "en" ? lng : "en";
}

/** The canonical form of a page URL: path without trailing slash, only `lng` (non-English) kept. */
export function canonicalFor(url, site) {
	const parsed = new URL(url);
	const pathname = parsed.pathname.length > 1 ? parsed.pathname.replace(/\/+$/, "") : "/";
	const language = documentLanguage(url);
	return `${site}${pathname}${language === "en" ? "" : `?lng=${language}`}`;
}

function rebase(url, from, to) {
	return url.startsWith(from) ? to + url.slice(from.length) : url;
}

function extension(url) {
	const match = /\.([a-z0-9]+)$/i.exec(new URL(url).pathname);
	return match ? match[1].toLowerCase() : "";
}

// ---------------------------------------------------------------------------
// Structured data
// ---------------------------------------------------------------------------

export function ldNodes(value, out = []) {
	if (Array.isArray(value)) { for (const item of value) ldNodes(item, out); return out; }
	if (value && typeof value === "object") {
		if (value["@type"]) out.push(value);
		for (const child of Object.values(value)) ldNodes(child, out);
	}
	return out;
}

const types = node => [node["@type"]].flat().filter(Boolean);

/** Same-site URLs a JSON-LD block points at (`url`, `item`, `@id`, `mainEntityOfPage`). */
export function ldUrls(value, site, out = []) {
	if (Array.isArray(value)) { for (const item of value) ldUrls(item, site, out); return out; }
	if (value && typeof value === "object") {
		for (const [key, child] of Object.entries(value)) {
			if (["url", "item", "@id", "mainEntityOfPage"].includes(key) && typeof child === "string" && child.startsWith(site)) out.push(child.split("#")[0]);
			else ldUrls(child, site, out);
		}
	}
	return out;
}

const normalizeText = value => value.replace(/\s+/g, " ").trim().toLowerCase();

export function structuredDataFailures(document, { url, site, language, isHome, pathname }) {
	const failures = [];
	const nodes = [];
	for (const block of document.jsonLd) {
		let parsed;
		try { parsed = JSON.parse(block); } catch (error) { failures.push(["structured-data-invalid", `JSON-LD does not parse: ${error.message}`]); continue; }
		nodes.push(...ldNodes(parsed));
	}
	if (!nodes.length) { failures.push(["structured-data-missing", "no JSON-LD"]); return { failures, urls: [] }; }
	const all = new Set(nodes.flatMap(types));
	for (const node of nodes) {
		for (const type of types(node)) if (MERCHANT_TYPES.has(type)) failures.push(["structured-data-merchant", `${type} node qualifies the page as a shop listing`]);
		for (const key of FORBIDDEN_LD_KEYS) if (key in node) failures.push(["structured-data-invented", `${types(node).join("/")} carries ${key}`]);
		if ("inLanguage" in node && node.inLanguage !== language) failures.push(["structured-data-language", `${types(node).join("/")} inLanguage ${node.inLanguage} on a ${language} document`]);
		if (types(node).includes("FAQPage")) {
			const visible = normalizeText(document.visibleText);
			for (const question of [node.mainEntity].flat().filter(Boolean)) {
				const q = normalizeText(String(question.name ?? ""));
				const a = normalizeText(textOf(String(question.acceptedAnswer?.text ?? "")));
				if (!q || !visible.includes(q)) failures.push(["faq-not-visible", `FAQ question not on the page: ${question.name}`]);
				else if (a && !visible.includes(a)) failures.push(["faq-not-visible", `FAQ answer not on the page: ${String(question.name).slice(0, 60)}`]);
			}
		}
	}
	if (![...nodes].some(node => node.inLanguage === language)) failures.push(["structured-data-language", `no node declares inLanguage ${language}`]);
	if (isHome) {
		for (const type of ["Organization", "WebSite", "SoftwareApplication"]) if (!all.has(type)) failures.push(["structured-data-missing", `home page has no ${type}`]);
	} else if (!all.has("BreadcrumbList")) failures.push(["structured-data-missing", "no BreadcrumbList"]);
	if (pathname === "/alternatives" && !all.has("ItemList")) failures.push(["structured-data-missing", "/alternatives has no ItemList"]);
	const urls = document.jsonLd.flatMap(block => { try { return ldUrls(JSON.parse(block), site); } catch { return []; } });
	for (const target of urls) if (new URL(target).origin !== new URL(site).origin) failures.push(["structured-data-url", `foreign URL ${target}`]);
	return { failures, urls, url };
}

// ---------------------------------------------------------------------------
// Per-document head rules
// ---------------------------------------------------------------------------

export function headFailures(document, { url, site, language, english }) {
	const failures = [];
	const add = (rule, detail) => failures.push([rule, detail]);
	if (document.lang !== language) add("html-lang", `<html lang="${document.lang}"> on a ${language} document`);
	const expectedDir = RTL.has(language) ? "rtl" : "ltr";
	if ((document.dir ?? "ltr") !== expectedDir) add("html-dir", `dir="${document.dir}" (expected ${expectedDir})`);
	if (document.titles.length !== 1) add("title-count", `${document.titles.length} <title> elements`);
	const title = document.titles[0] ?? "";
	if (title.length < TITLE_RANGE[0] || title.length > TITLE_RANGE[1]) add("title-length", `${title.length} characters: "${title}"`);
	if (!/SDKDue\s*$/.test(title)) add("title-brand-last", `"${title}"`);
	const year = new Date().getUTCFullYear();
	for (const match of title.matchAll(/\b(19|20)\d\d\b/g)) if (Number(match[0]) !== year) add("title-stale-year", `"${title}"`);
	if (document.descriptions.length !== 1) add("description-count", `${document.descriptions.length} meta descriptions`);
	const description = document.descriptions[0] ?? "";
	if (description.length < DESCRIPTION_RANGE[0] || description.length > DESCRIPTION_RANGE[1]) add("description-length", `${description.length} characters: "${description}"`);
	if (document.h1.length !== 1) add("h1-count", `${document.h1.length} <h1> elements`);
	else if (!document.h1[0]) add("h1-empty", "empty <h1>");
	const canonical = canonicalFor(url, site);
	if (document.canonicals.length !== 1) add("canonical-count", `${document.canonicals.length} canonical links`);
	else if (document.canonicals[0] !== canonical) add("canonical-mismatch", `canonical ${document.canonicals[0]} (expected ${canonical})`);
	const hreflang = new Map(document.alternates.map(link => [link.hreflang, link.href]));
	for (const code of [...LANGUAGES, "x-default"]) if (!hreflang.has(code)) add("hreflang-missing", `no hreflang="${code}"`);
	if (hreflang.size && hreflang.get("x-default") !== hreflang.get("en")) add("hreflang-x-default", `x-default ${hreflang.get("x-default")} is not the English URL`);
	if (hreflang.size && hreflang.get(language) !== canonical) add("hreflang-self", `hreflang="${language}" ${hreflang.get(language)} is not the canonical URL`);
	for (const key of [...OG_REQUIRED, ...TWITTER_REQUIRED]) if (!document.meta[key]?.length || !document.meta[key][0]) add("social-tags-missing", `no ${key}`);
	if (document.meta["og:url"]?.[0] && document.meta["og:url"][0] !== canonical) add("og-url", `og:url ${document.meta["og:url"][0]} (expected ${canonical})`);
	if (english && language !== "en") {
		if (title && title === english.titles[0]) add("not-localized", `title equals English: "${title}"`);
		if (description && description === english.descriptions[0]) add("not-localized", "description equals English");
		if (document.h1[0] && document.h1[0] === english.h1[0]) add("not-localized", `h1 equals English: "${document.h1[0]}"`);
	}
	// What a renderer that snapshots early, or a crawler that never runs JS, sees.
	for (const script of document.headScripts) {
		const external = Boolean(script.attributes.src);
		const blocking = external && !("async" in script.attributes) && !("defer" in script.attributes) && script.attributes.type !== "module";
		if (blocking) add("render-blocking-script", `synchronous <script src="${script.attributes.src}"> in <head>`);
		if (/document\.title\s*=\s*['"]/.test(script.body)) add("boot-title-overwrite", "an inline head script assigns a literal document.title");
	}
	for (const css of document.styles) {
		for (const rule of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
			if (/#root\b/.test(rule[1]) && /display\s*:\s*none/.test(rule[2])) add("content-hidden-before-js", `inline style hides the prerendered content: ${rule[1].trim()}`);
		}
	}
	return failures;
}

// ---------------------------------------------------------------------------
// Fetching
// ---------------------------------------------------------------------------

export function createFetcher({ rate = 0, concurrency = 4, timeoutMs = 15000 } = {}) {
	let active = 0;
	let last = 0;
	const queue = [];
	const cache = new Map();
	const pump = () => {
		while (active < concurrency && queue.length) {
			const job = queue.shift();
			active += 1;
			const wait = rate > 0 ? Math.max(0, last + 1000 / rate - Date.now()) : 0;
			last = Math.max(Date.now(), last + (rate > 0 ? 1000 / rate : 0));
			setTimeout(() => job().finally(() => { active -= 1; pump(); }), wait);
		}
	};
	return function get(url, { method = "GET", headers = {} } = {}) {
		const key = `${method} ${url} ${JSON.stringify(headers)}`;
		if (cache.has(key)) return cache.get(key);
		const promise = new Promise(resolve => {
			queue.push(async () => {
				try {
					const response = await fetch(url, { method, redirect: "manual", headers: { "user-agent": USER_AGENT, ...headers }, signal: AbortSignal.timeout(timeoutMs) });
					const bytes = method === "HEAD" ? Buffer.alloc(0) : Buffer.from(await response.arrayBuffer());
					const image = /^image\/png/.test(response.headers.get("content-type") ?? "");
					resolve({ url, status: response.status, headers: Object.fromEntries(response.headers), body: image ? "" : new TextDecoder().decode(bytes), ...(image ? { png: pngSize(bytes) } : {}) });
				} catch (error) {
					resolve({ url, status: 0, headers: {}, body: "", error: error.name === "TimeoutError" ? "timeout" : (error.cause?.code ?? error.message) });
				}
			});
			pump();
		});
		cache.set(key, promise);
		return promise;
	};
}

/** "192x192" from a PNG's header chunk; null when the bytes are no PNG. */
export function pngSize(bytes) {
	if (bytes.length < 24 || bytes.toString("latin1", 1, 4) !== "PNG" || bytes.toString("latin1", 12, 16) !== "IHDR") return null;
	return `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`;
}

/** Security headers of one app-shell answer, and the older headers its location must repeat. */
export function appShellFailures(response) {
	const { headers, body } = response;
	const failures = [];
	if (!/camera=\(\)/.test(headers["permissions-policy"] ?? "")) failures.push(`Permissions-Policy "${headers["permissions-policy"] ?? ""}"`);
	const policy = headers["content-security-policy"] ?? headers["content-security-policy-report-only"];
	if (!policy) failures.push("no content security policy");
	else {
		const sources = (/(?:^|;)\s*script-src ([^;]*)/.exec(policy)?.[1] ?? "").trim().split(/\s+/);
		const allowed = sources.filter(source => source.startsWith("'sha256-")).sort();
		const inline = inlineScriptHashes(body).sort();
		if (!inline.length || allowed.join() !== inline.join()) failures.push(`script-src allows ${allowed.join(" ") || "no hash"}, the served shell holds ${inline.join(" ") || "no inline script"}`);
		for (const source of sources) if (/^'unsafe-|^\*$|^(https?|data|blob):$/.test(source)) failures.push(`script-src allows ${source}`);
	}
	if (headers["cache-control"] !== "no-store") failures.push(`Cache-Control "${headers["cache-control"] ?? ""}"`);
	if (!/\bcookie\b/i.test(headers.vary ?? "")) failures.push(`Vary "${headers.vary ?? ""}"`);
	if (!/noindex/.test(headers["x-robots-tag"] ?? "")) failures.push(`X-Robots-Tag "${headers["x-robots-tag"] ?? ""}"`);
	return failures;
}

const isHtml = response => /text\/html/.test(response.headers["content-type"] ?? "");
const robotsHeader = response => (response.headers["x-robots-tag"] ?? "").toLowerCase();
const noindex = (document, response) => /noindex/.test([...(document?.robots ?? []), robotsHeader(response)].join(",").toLowerCase());

/** Follow redirects by hand; returns the hops and the final response. */
export async function followRedirects(get, url, limit = 5) {
	const hops = [];
	let current = url;
	for (let index = 0; index <= limit; index += 1) {
		const response = await get(current);
		if (response.status >= 300 && response.status < 400 && response.headers.location) {
			const next = new URL(response.headers.location, current).href;
			hops.push({ from: current, status: response.status, to: next });
			current = next;
			continue;
		}
		return { hops, response, final: current };
	}
	return { hops, response: null, final: current };
}

// ---------------------------------------------------------------------------
// robots.txt and sitemap
// ---------------------------------------------------------------------------

export function parseRobots(text) {
	const groups = [];
	let current = null;
	let sitemaps = [];
	for (const raw of text.split(/\r?\n/)) {
		const line = raw.replace(/#.*$/, "").trim();
		if (!line) continue;
		const [field, ...rest] = line.split(":");
		const value = rest.join(":").trim();
		const key = field.trim().toLowerCase();
		if (key === "sitemap") { sitemaps.push(value); continue; }
		if (key === "user-agent") {
			if (!current || current.rules.length) { current = { agents: [], rules: [] }; groups.push(current); }
			current.agents.push(value.toLowerCase());
		} else if ((key === "allow" || key === "disallow") && current) current.rules.push({ allow: key === "allow", path: value });
	}
	return { groups, sitemaps };
}

/** Google's longest-match semantics for one user agent group. */
export function robotsAllows(robots, pathname, agent = "*") {
	const group = robots.groups.find(candidate => candidate.agents.includes(agent.toLowerCase())) ?? robots.groups.find(candidate => candidate.agents.includes("*"));
	if (!group) return true;
	let best = null;
	for (const rule of group.rules) {
		if (!rule.path) continue;
		const pattern = new RegExp(`^${rule.path.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$")}`);
		if (pattern.test(pathname) && (!best || rule.path.length > best.path.length || (rule.path.length === best.path.length && rule.allow))) best = rule;
	}
	return best ? best.allow : true;
}

export function parseSitemap(xml) {
	return [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(match => ({
		loc: decodeEntities(/<loc>([^<]+)<\/loc>/.exec(match[1])?.[1]?.trim() ?? ""),
		lastmod: /<lastmod>/.test(match[1]),
		alternates: [...match[1].matchAll(/<xhtml:link\b([^>]*)\/?>/g)].map(link => parseAttributes(link[1])).map(link => ({ hreflang: (link.hreflang ?? "").toLowerCase(), href: link.href ?? "" })),
	}));
}

// ---------------------------------------------------------------------------
// The audit
// ---------------------------------------------------------------------------

export async function audit(options) {
	const base = options.base.replace(/\/+$/, "");
	const site = (options.site ?? base).replace(/\/+$/, "");
	const config = options.config ?? {};
	const get = options.fetcher ?? createFetcher({ rate: options.rate, concurrency: options.concurrency });
	const failures = [];
	const fail = (url, rule, detail) => failures.push({ url: rebase(url, base, site), rule, detail });
	const toBase = url => rebase(url, site, base);
	const internal = url => url.startsWith(`${base}/`) || url === base;

	// robots.txt
	const robotsResponse = await get(`${base}/robots.txt`);
	let robots = { groups: [], sitemaps: [] };
	if (robotsResponse.status !== 200) fail(`${base}/robots.txt`, "robots-unreachable", `status ${robotsResponse.status}`);
	else {
		if (!/^text\/plain/.test(robotsResponse.headers["content-type"] ?? "")) fail(`${base}/robots.txt`, "robots-mime", robotsResponse.headers["content-type"]);
		robots = parseRobots(robotsResponse.body);
		if (!robots.sitemaps.length) fail(`${base}/robots.txt`, "robots-sitemap", "no Sitemap: line");
		for (const sitemap of robots.sitemaps) if (!/^https?:\/\//.test(sitemap)) fail(`${base}/robots.txt`, "robots-sitemap", `relative Sitemap: ${sitemap}`);
		const lines = robotsResponse.body.trim().split(/\r?\n/);
		if (!/^sitemap:/i.test(lines.at(-1) ?? "")) fail(`${base}/robots.txt`, "robots-sitemap", "robots.txt does not end with the Sitemap: line");
		for (const pathname of ["/assets/x.css", "/locales/en/common.json", "/"]) if (!robotsAllows(robots, pathname)) fail(`${base}/robots.txt`, "robots-blocks-resource", `Disallow covers ${pathname}`);
		for (const pathname of config.robotsDisallow ?? []) if (robotsAllows(robots, pathname)) fail(`${base}/robots.txt`, "robots-missing-disallow", `${pathname} is not disallowed`);
		for (const entry of config.noindexPages ?? []) if (!robotsAllows(robots, entry.path)) fail(`${base}/robots.txt`, "robots-blocks-noindex", `${entry.path} relies on noindex but is disallowed (its noindex is never read)`);
	}

	// sitemap.xml
	const sitemapUrl = toBase(robots.sitemaps[0] ?? `${site}/sitemap.xml`);
	const sitemapResponse = await get(sitemapUrl);
	let sitemap = [];
	if (sitemapResponse.status !== 200) fail(sitemapUrl, "sitemap-errors", `status ${sitemapResponse.status}`);
	else {
		sitemap = parseSitemap(sitemapResponse.body);
		if (!sitemap.length) fail(sitemapUrl, "sitemap-errors", "no <url> entries");
		if (sitemap.some(entry => entry.alternates.length) && !/xmlns:xhtml=/.test(sitemapResponse.body)) fail(sitemapUrl, "sitemap-errors", "xhtml:link used without the xhtml namespace");
		for (const entry of sitemap) {
			if (entry.lastmod && !config.allowLastmod) fail(entry.loc, "sitemap-lastmod", "lastmod is not backed by a content-change date");
			if (!entry.loc.startsWith(`${site}/`) && entry.loc !== site) fail(entry.loc, "sitemap-errors", "loc is not on the site origin");
		}
	}

	// Crawl
	const documents = new Map();
	const responses = new Map();
	const depth = new Map();
	const linkSources = new Map();
	const start = [`${base}/`, ...LANGUAGES.filter(code => code !== "en").map(code => `${base}/?lng=${code}`)];
	const queue = [...start.map(url => ({ url, depth: 0 })), ...sitemap.map(entry => ({ url: toBase(entry.loc), depth: Number.POSITIVE_INFINITY }))];
	const seen = new Set();
	const maxPages = options.maxPages ?? 2000;
	while (queue.length && seen.size < maxPages) {
		const batch = queue.splice(0, queue.length);
		const fresh = [];
		for (const item of batch) {
			const key = item.url.split("#")[0];
			const known = depth.get(key);
			if (known === undefined || item.depth < known) depth.set(key, item.depth);
			if (seen.has(key)) continue;
			seen.add(key);
			fresh.push(key);
		}
		const results = await Promise.all(fresh.map(async url => [url, await get(url)]));
		for (const [url, response] of results) {
			responses.set(url, response);
			if (response.status !== 200 || !isHtml(response)) continue;
			const document = parseDocument(response.body);
			documents.set(url, document);
			if (noindex(document, response)) continue;
			const language = documentLanguage(url);
			for (const href of document.anchors) {
				let target;
				try { target = new URL(href, url); } catch { continue; }
				if (!/^https?:$/.test(target.protocol)) continue;
				const absolute = rebase(target.href.split("#")[0], site, base);
				if (!internal(absolute)) continue;
				if (/^\/(api|assets|locales|fonts)\//.test(new URL(absolute).pathname) || extension(absolute)) continue;
				if (!linkSources.has(absolute)) linkSources.set(absolute, new Set());
				linkSources.get(absolute).add(url);
				const sameLanguage = documentLanguage(absolute) === language;
				queue.push({ url: absolute, depth: sameLanguage ? (depth.get(url) ?? Number.POSITIVE_INFINITY) + 1 : Number.POSITIVE_INFINITY });
			}
		}
	}
	// Recompute depth over the final link graph (BFS per language from each home).
	const graph = new Map();
	for (const [target, sources] of linkSources) for (const source of sources) {
		if (!graph.has(source)) graph.set(source, new Set());
		graph.get(source).add(target);
	}
	const finalDepth = new Map();
	for (const home of start) {
		const language = documentLanguage(home);
		const frontier = [[home, 0]];
		const visited = new Set([home]);
		while (frontier.length) {
			const [current, level] = frontier.shift();
			if (!finalDepth.has(current) || finalDepth.get(current) > level) finalDepth.set(current, level);
			for (const next of graph.get(current) ?? []) {
				if (visited.has(next) || documentLanguage(next) !== language) continue;
				visited.add(next);
				frontier.push([next, level + 1]);
			}
		}
	}

	// Links that redirect or fail.
	for (const [target, sources] of linkSources) {
		const response = responses.get(target.split("#")[0]) ?? (await get(target));
		if (response.status >= 300 && response.status < 400) fail(target, "links-to-redirects", `${response.status} → ${response.headers.location} (linked from ${[...sources].slice(0, 3).map(url => rebase(url, base, site)).join(", ")})`);
		else if (response.status !== 200) fail(target, "links-to-broken", `${response.status} (linked from ${[...sources].slice(0, 3).map(url => rebase(url, base, site)).join(", ")})`);
	}

	// Indexable documents.
	const indexable = new Map();
	for (const [url, document] of documents) {
		const response = responses.get(url);
		if (!noindex(document, response)) indexable.set(url, document);
	}
	const sitemapLocs = new Set(sitemap.map(entry => toBase(entry.loc)));
	for (const entry of sitemap) {
		const url = toBase(entry.loc);
		const response = responses.get(url) ?? (await get(url));
		if (response.status !== 200) { fail(url, "sitemap-errors", `listed URL answers ${response.status}${response.headers.location ? ` → ${response.headers.location}` : ""}`); continue; }
		if (!indexable.has(url)) fail(url, "sitemap-errors", "listed URL is noindex");
	}

	// The indexable surface is exactly the configured page list, in every language.
	if (Array.isArray(config.indexablePages)) {
		const paths = new Set([...indexable.keys()].map(url => { const pathname = new URL(url).pathname; return pathname.length > 1 ? pathname.replace(/\/+$/, "") : "/"; }));
		for (const expected of config.indexablePages) if (!paths.has(expected)) fail(`${base}${expected}`, "indexable-pages", "configured page is not an indexable document");
		for (const found of paths) if (!config.indexablePages.includes(found)) fail(`${base}${found}`, "indexable-pages", "indexable document not in indexablePages");
	}

	const byPath = new Map();
	for (const [url] of indexable) {
		const parsed = new URL(url);
		const key = parsed.pathname.length > 1 ? parsed.pathname.replace(/\/+$/, "") : "/";
		if (!byPath.has(key)) byPath.set(key, new Map());
		byPath.get(key).set(documentLanguage(url), url);
	}
	const ldTargets = [];
	const seenHeads = { title: new Map(), description: new Map(), h1: new Map() };
	for (const [url, document] of indexable) {
		const response = responses.get(url);
		const parsed = new URL(url);
		const pathname = parsed.pathname.length > 1 ? parsed.pathname.replace(/\/+$/, "") : "/";
		const language = documentLanguage(url);
		const canonical = canonicalFor(url, site);
		const isCanonicalUrl = rebase(url, base, site) === canonical;
		if (!isCanonicalUrl) {
			// An indexable non-canonical URL must at least point at its canonical.
			if (document.canonicals[0] !== canonical) fail(url, "canonical-mismatch", `non-canonical URL declares ${document.canonicals[0] ?? "no canonical"} (expected ${canonical})`);
			continue;
		}
		const englishUrl = byPath.get(pathname)?.get("en");
		const english = englishUrl && englishUrl !== url ? indexable.get(englishUrl) : undefined;
		for (const [rule, detail] of headFailures(document, { url: rebase(url, base, site), site, language, english })) fail(url, rule, detail);
		for (const [field, value] of [["title", document.titles[0]], ["description", document.descriptions[0]], ["h1", document.h1[0]]]) {
			if (!value) continue;
			const key = `${language}\u0000${value}`;
			if (seenHeads[field].has(key)) fail(url, `duplicate-${field === "h1" ? "h1" : `${field}s`}`, `same ${field} as ${rebase(seenHeads[field].get(key), base, site)}: "${value.slice(0, 80)}"`);
			else seenHeads[field].set(key, url);
		}
		const structured = structuredDataFailures(document, { url, site, language, isHome: pathname === "/", pathname });
		for (const [rule, detail] of structured.failures) fail(url, rule, detail);
		ldTargets.push(...structured.urls.map(target => [url, target]));
		// Delivery: revalidated, never uncacheable.
		const cache = (response.headers["cache-control"] ?? "").toLowerCase();
		if (/no-store/.test(cache)) fail(url, "html-uncacheable", `Cache-Control: ${cache}`);
		else if (!response.headers.etag && !response.headers["last-modified"]) fail(url, "html-no-validator", "no ETag or Last-Modified");
		// Sitemap membership and alternates.
		if (sitemap.length && !sitemapLocs.has(url)) fail(url, "orphan-pages", "indexable page missing from the sitemap");
		const entry = sitemap.find(candidate => toBase(candidate.loc) === url);
		if (entry) {
			const expected = new Map(document.alternates.map(link => [link.hreflang, link.href]));
			const listed = new Map(entry.alternates.map(link => [link.hreflang, link.href]));
			for (const [code, href] of expected) if (listed.get(code) !== href) fail(url, "sitemap-alternates", `hreflang ${code}: sitemap ${listed.get(code) ?? "missing"}, page ${href}`);
			for (const [code] of listed) if (!expected.has(code)) fail(url, "sitemap-alternates", `sitemap lists hreflang ${code} the page does not declare`);
		}
		// hreflang targets: 200, self-canonical, reciprocal.
		for (const link of document.alternates) {
			const target = toBase(link.href);
			const response = responses.get(target) ?? (await get(target));
			if (response.status !== 200) { fail(url, "hreflang-target", `${link.hreflang} → ${link.href} answers ${response.status}`); continue; }
			const targetDocument = documents.get(target) ?? parseDocument(response.body);
			if (targetDocument.canonicals[0] !== link.href) fail(url, "hreflang-target", `${link.hreflang} → ${link.href} declares canonical ${targetDocument.canonicals[0] ?? "none"}`);
			if (!targetDocument.alternates.some(back => back.href === canonical)) fail(url, "hreflang-reciprocal", `${link.href} does not link back to ${canonical}`);
		}
		// Links stay in the document's language; the switcher links every alternate.
		const anchors = document.anchors.map(href => { try { return new URL(href, rebase(url, base, site)); } catch { return null; } }).filter(Boolean);
		for (const anchor of anchors) {
			if (anchor.origin !== new URL(site).origin) continue;
			const targetPath = anchor.pathname.length > 1 ? anchor.pathname.replace(/\/+$/, "") : "/";
			if (!byPath.has(targetPath) || targetPath === pathname && anchor.search === "" && anchor.hash) continue;
			const linkLanguage = documentLanguage(anchor.href);
			const isSwitcher = document.alternates.some(alternate => alternate.href === `${anchor.origin}${anchor.pathname}${anchor.search}`);
			if (linkLanguage !== language && !isSwitcher) fail(url, "links-change-language", `${anchor.pathname}${anchor.search} leaves ${language}`);
		}
		for (const alternate of document.alternates) {
			if (alternate.hreflang === "x-default" || alternate.hreflang === language) continue;
			if (!anchors.some(anchor => anchor.href === alternate.href)) fail(url, "language-switcher-links", `no <a href> to the ${alternate.hreflang} version`);
		}
		const level = finalDepth.get(url);
		if (level === undefined) fail(url, "deep-pages", `not reachable from the ${language} home page through raw-HTML links`);
		else if (level > MAX_DEPTH) fail(url, "deep-pages", `${level} clicks from the ${language} home page`);
	}
	// Synchronous same-origin head scripts run before first paint: they must not
	// replace the prerendered title with a placeholder (an early snapshot keeps it).
	const bootScripts = new Map();
	for (const [url, document] of indexable) for (const script of document.headScripts) {
		const { src } = script.attributes;
		if (!src || "async" in script.attributes || "defer" in script.attributes || script.attributes.type === "module") continue;
		const absolute = rebase(new URL(src, rebase(url, base, site)).href, site, base);
		if (internal(absolute) && !bootScripts.has(absolute)) bootScripts.set(absolute, url);
	}
	for (const [script, source] of bootScripts) {
		const response = await get(script);
		if (/document\.title\s*=\s*['"]/.test(response.body)) fail(source, "boot-title-overwrite", `${new URL(script).pathname} assigns a literal document.title before the page paints`);
	}
	const canonicalSet = new Set([...indexable.keys()].map(url => rebase(url, base, site)));
	for (const [source, target] of ldTargets) {
		const pathname = new URL(target).pathname;
		if (extension(target)) continue;
		if (!canonicalSet.has(target)) fail(source, "structured-data-url", `${target} is not an indexable canonical URL${pathname.endsWith("/") && pathname !== "/" ? " (trailing slash)" : ""}`);
	}

	// Resources referenced by any document.
	const resources = new Map();
	for (const [url, document] of documents) for (const href of document.resources) {
		let target;
		try { target = new URL(href, rebase(url, base, site)); } catch { continue; }
		const absolute = rebase(target.href, site, base);
		if (!internal(absolute)) continue;
		if (!resources.has(absolute)) resources.set(absolute, url);
	}
	await Promise.all([...resources].map(async ([resource, source]) => {
		const response = await get(resource);
		if (response.status !== 200) { fail(resource, "broken-resources", `${response.status} (referenced by ${rebase(source, base, site)})`); return; }
		const pattern = MIME_BY_EXT[extension(resource)];
		const type = response.headers["content-type"] ?? "";
		if (pattern && !pattern.test(type)) fail(resource, "resource-mime", `Content-Type ${type}`);
		if (/text\/html/.test(type) && extension(resource)) fail(resource, "resource-mime", "static file answered with HTML");
		if (/no-store/.test(response.headers["cache-control"] ?? "")) fail(resource, "uncached-static-resources", `Cache-Control: ${response.headers["cache-control"]}`);
	}));
	for (const icon of ["/favicon.ico"]) {
		const response = await get(`${base}${icon}`);
		if (response.status !== 200 || !MIME_BY_EXT.ico.test(response.headers["content-type"] ?? "")) fail(`${base}${icon}`, "favicon-missing", `status ${response.status} ${response.headers["content-type"] ?? ""}`);
	}

	// The web app manifest, its icons and the touch icon, each in the pixel size it states.
	if (config.webManifest) {
		const url = `${base}${config.webManifest}`;
		const response = await get(url);
		const stated = [];
		let icons = [];
		if (response.status !== 200 || !MIME_BY_EXT.webmanifest.test(response.headers["content-type"] ?? "")) fail(url, "web-manifest", `status ${response.status} ${response.headers["content-type"] ?? ""}`);
		else try { icons = JSON.parse(response.body).icons ?? []; } catch { fail(url, "web-manifest", "not JSON"); }
		for (const size of ["192x192", "512x512"]) if (!icons.some(icon => icon.sizes === size)) fail(url, "web-manifest", `no ${size} icon`);
		for (const icon of icons) stated.push([new URL(icon.src, url).href, icon.sizes]);
		const home = startTags(responses.get(`${base}/`)?.body ?? "", "link");
		if (!home.some(link => link.rel === "manifest" && link.href === config.webManifest)) fail(`${base}/`, "web-manifest", "the page does not link the manifest");
		const touch = home.find(link => link.rel === "apple-touch-icon");
		if (touch?.sizes !== "180x180") fail(`${base}/`, "web-manifest", "the page links no 180x180 apple-touch-icon");
		else stated.push([new URL(touch.href, base).href, touch.sizes]);
		for (const [icon, size] of stated) {
			const image = await get(icon);
			if (image.status !== 200 || image.png !== size) fail(icon, "icon-size", `stated ${size}, answered ${image.status} ${image.headers["content-type"] ?? ""} ${image.png ?? "no PNG"}`);
		}
	}
	for (const pathname of config.appShells ?? []) {
		const response = await get(`${base}${pathname}`);
		if (response.status !== 200) fail(`${base}${pathname}`, "app-shell-headers", `status ${response.status}`);
		else for (const detail of appShellFailures(response)) fail(`${base}${pathname}`, "app-shell-headers", detail);
	}

	// Non-canonical URL forms.
	const probes = [];
	for (const pathname of byPath.keys()) {
		const canonical = `${base}${pathname}`;
		if (pathname !== "/") {
			probes.push([`${canonical}/`, canonical]);
			probes.push([`${canonical}//`, canonical]);
			probes.push([`${canonical}/?lng=de&utm_source=seo-gate`, `${canonical}?lng=de&utm_source=seo-gate`]);
			probes.push([`${canonical}/index.html`, canonical]);
		} else probes.push([`${base}/index.html`, `${base}/`]);
	}
	for (const [from, to] of Object.entries(config.legacyRedirects ?? {})) {
		probes.push([`${base}${from}`, `${base}${to}`]);
		probes.push([`${base}${from}/`, `${base}${to}`]);
	}
	await Promise.all(probes.map(async ([from, to]) => {
		const { hops, response } = await followRedirects(get, from);
		if (hops.length !== 1 || hops[0].status !== 301) fail(from, "redirect-chains", hops.length ? `${hops.map(hop => `${hop.status} → ${rebase(hop.to, base, site)}`).join(", ")} (expected one 301 to ${rebase(to, base, site)})` : `answers ${response?.status} without redirecting (expected 301 to ${rebase(to, base, site)})`);
		else if (hops[0].to !== to) fail(from, "redirect-target", `301 → ${rebase(hops[0].to, base, site)} (expected ${rebase(to, base, site)})`);
	}));
	for (const pathname of byPath.keys()) {
		for (const suffix of ["?lng=en", "?lng=zz", "?lng=DE"]) {
			const url = `${base}${pathname}${suffix}`;
			const { hops, response } = await followRedirects(get, url);
			if (hops.length > 1) { fail(url, "redirect-chains", `${hops.length} hops`); continue; }
			if (hops.length === 1) { if (hops[0].to !== `${base}${pathname}`) fail(url, "lng-variant", `redirects to ${rebase(hops[0].to, base, site)}`); continue; }
			if (response?.status !== 200) { fail(url, "lng-variant", `status ${response?.status}`); continue; }
			const document = parseDocument(response.body);
			const expected = `${site}${pathname}`;
			if (document.canonicals[0] !== expected) fail(url, "lng-variant", `second indexable URL: canonical ${document.canonicals[0]} (expected ${expected})`);
			if (document.lang !== "en") fail(url, "lng-variant", `lang ${document.lang} for an English canonical`);
		}
		break; // one representative path is enough for the query-variant rule
	}
	for (const pathname of config.internalFiles ?? []) {
		const response = await get(`${base}${pathname}`);
		if (response.status !== 404) fail(`${base}${pathname}`, "internal-file-reachable", `status ${response.status}`);
	}
	// Asset retention: a hashed file from the previous build still answers; a
	// missing static file is a real 404 that is not HTML. `retainedAssets` are
	// fixtures planted by the disposable sdkdue-qa-seo project; a live run
	// (`--host-checks`) has no such files and skips them (`retainedFixtures: false`).
	for (const [pathname, mime] of Object.entries(options.retainedFixtures === false ? {} : (config.retainedAssets ?? {}))) {
		const response = await get(`${base}${pathname}`);
		if (response.status !== 200 || !(response.headers["content-type"] ?? "").includes(mime)) fail(`${base}${pathname}`, "broken-resources", `retained asset answers ${response.status} ${response.headers["content-type"] ?? ""}`);
	}
	for (const pathname of config.missingStatic ?? []) {
		const response = await get(`${base}${pathname}`);
		if (response.status !== 404) fail(`${base}${pathname}`, "missing-static", `status ${response.status}`);
		else if (!/^text\/plain/.test(response.headers["content-type"] ?? "")) fail(`${base}${pathname}`, "missing-static", `404 answered as ${response.headers["content-type"] ?? "no type"}`);
	}
	for (const pathname of config.unknownPaths ?? []) {
		const response = await get(`${base}${pathname}`);
		if (response.status !== 404) fail(`${base}${pathname}`, "soft-404", `status ${response.status}`);
		else {
			if (!/noindex/.test(robotsHeader(response))) fail(`${base}${pathname}`, "soft-404", "404 without X-Robots-Tag: noindex");
			if (!isHtml(response) || !/id="root"/.test(response.body)) fail(`${base}${pathname}`, "soft-404", "404 body is not the app shell");
		}
	}
	for (const entry of config.noindexPages ?? []) {
		const url = `${base}${entry.path}`;
		const response = await get(url);
		if (response.status !== 200) { fail(url, "noindex-page", `status ${response.status}`); continue; }
		const document = parseDocument(response.body);
		const meta = (document.robots[0] ?? "").replace(/\s+/g, "");
		const header = robotsHeader(response).replace(/\s+/g, "");
		const expected = entry.robots.replace(/\s+/g, "");
		if (meta !== expected) fail(url, "noindex-page", `meta robots "${document.robots[0] ?? ""}" (expected "${entry.robots}")`);
		if (header !== expected) fail(url, "noindex-page", `X-Robots-Tag "${response.headers["x-robots-tag"] ?? ""}" (expected "${entry.robots}")`);
		if (sitemapLocs.has(url)) fail(url, "noindex-page", "noindex page listed in the sitemap");
		if (entry.head) {
			const path = new URL(url).pathname;
			if (document.canonicals.length !== 1 || document.canonicals[0] !== `${site}${path}`) fail(url, "canonical-mismatch", `canonical ${document.canonicals.join(", ") || "missing"} (expected ${site}${path})`);
			if (document.titles.length !== 1 || !document.titles[0]) fail(url, "title-count", `${document.titles.length} titles`);
			if (document.descriptions.length !== 1 || !document.descriptions[0]) fail(url, "description-count", `${document.descriptions.length} descriptions`);
			if (document.h1.length !== 1 || !document.h1[0]) fail(url, "h1-count", `${document.h1.length} <h1> elements`);
		}
	}
	for (const entry of config.headerRobots ?? []) {
		const url = `${base}${entry.path}`;
		const response = await get(url);
		if (!robotsHeader(response).replace(/\s+/g, "").includes(entry.robots.replace(/\s+/g, ""))) fail(url, "x-robots-tag", `"${response.headers["x-robots-tag"] ?? ""}" (expected "${entry.robots}")`);
	}

	// llms.txt lists only canonical URLs.
	const llms = await get(`${base}/llms.txt`);
	if (llms.status === 200) {
		for (const match of llms.body.matchAll(/\((https?:\/\/[^)\s]+)\)/g)) {
			const target = match[1];
			if (!target.startsWith(site)) continue;
			if (!canonicalSet.has(target) && !extension(target)) fail(`${base}/llms.txt`, "llms-url", `${target} is not an indexable canonical URL`);
		}
	}

	// Deployment edge (live only).
	if (options.hostChecks) {
		const origin = new URL(site);
		const apex = origin.hostname.replace(/^www\./, "");
		for (const from of [`http://${apex}/`, `http://www.${apex}/`, `https://www.${apex}/`, `http://www.${apex}/guide?lng=de`]) {
			const expected = from.replace(/^https?:\/\/(www\.)?/, `https://`);
			const { hops } = await followRedirects(get, from);
			if (hops.length !== 1 || hops[0].status !== 301 || hops[0].to !== expected) fail(from, "https-canonicalization", hops.length ? hops.map(hop => `${hop.status} → ${hop.to}`).join(", ") : "no redirect");
		}
	}

	const pages = [...indexable].map(([url, document]) => ({
		url: rebase(url, base, site), language: documentLanguage(url), title: document.titles[0] ?? null, titleLength: document.titles[0]?.length ?? 0,
		description: document.descriptions[0] ?? null, descriptionLength: document.descriptions[0]?.length ?? 0, h1: document.h1, canonical: document.canonicals[0] ?? null,
		depth: finalDepth.get(url) ?? null,
	}));
	return { base, site, checkedAt: new Date().toISOString(), counts: { documents: documents.size, indexable: indexable.size, sitemap: sitemap.length, resources: resources.size, failures: failures.length }, failures, pages };
}

export function summarize(report) {
	const byRule = new Map();
	for (const failure of report.failures) byRule.set(failure.rule, (byRule.get(failure.rule) ?? 0) + 1);
	const lines = [
		`SEO audit of ${report.site} (fetched from ${report.base})`,
		`  documents ${report.counts.documents}, indexable ${report.counts.indexable}, sitemap URLs ${report.counts.sitemap}, resources ${report.counts.resources}`,
		report.failures.length ? `  ${report.failures.length} failure(s):` : "  no failures",
		...[...byRule].sort((a, b) => b[1] - a[1]).map(([rule, count]) => `    ${String(count).padStart(5)}  ${rule}`),
	];
	const examples = new Map();
	for (const failure of report.failures) if (!examples.has(failure.rule)) examples.set(failure.rule, failure);
	if (examples.size) lines.push("  first example per rule:", ...[...examples.values()].map(failure => `    ${failure.rule}: ${failure.url} — ${failure.detail}`));
	return lines.join("\n");
}

function parseArgs(argv) {
	const options = {};
	for (let index = 0; index < argv.length; index += 1) {
		const arg = argv[index];
		const next = () => argv[++index];
		if (arg === "--base") options.base = next();
		else if (arg === "--site") options.site = next();
		else if (arg === "--out") options.out = next();
		else if (arg === "--config") options.configPath = next();
		else if (arg === "--host-checks") { options.hostChecks = true; options.retainedFixtures = false; }
		else if (arg === "--rate") options.rate = Number(next());
		else if (arg === "--concurrency") options.concurrency = Number(next());
		else if (arg === "--max-pages") options.maxPages = Number(next());
		else throw new Error(`unknown argument ${arg}`);
	}
	if (!options.base) throw new Error("--base is required");
	return options;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
	const options = parseArgs(process.argv.slice(2));
	const configPath = options.configPath ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "seo-audit.config.json");
	options.config = JSON.parse(readFileSync(configPath, "utf8"));
	const report = await audit(options);
	console.log(summarize(report));
	if (options.out) { writeFileSync(options.out, `${JSON.stringify(report, null, 2)}\n`); console.log(`  report: ${options.out}`); }
	process.exit(report.failures.length ? 1 : 0);
}

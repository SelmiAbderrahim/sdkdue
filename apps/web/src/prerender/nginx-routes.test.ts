// @vitest-environment node
/**
 * nginx ↔ route tree drift: every route the SPA defines must be served by
 * `docker/web.nginx.conf` (a prerendered document, a sign-in page shell, or an
 * app-shell path in `$spa_route`), and every app-shell pattern must still
 * match a route. Unknown paths are real 404s, so a route added without
 * updating nginx would silently 404 — this test fails first.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const { PRERENDER_ROUTES } = await import("./routes");
const { AUTH_PAGES } = await import("@/lib/auth-seo");

const nginx = readFileSync(path.resolve(process.cwd(), "../../docker/web.nginx.conf"), "utf8");
const tree = readFileSync(path.resolve(process.cwd(), "src/routeTree.gen.ts"), "utf8");

function mapPatterns(name: string, source = "\\$uri"): RegExp[] {
	const block = new RegExp(`map ${source} \\$${name} \\{([\\s\\S]*?)\\n\\}`).exec(nginx)?.[1];
	if (!block) throw new Error(`no map ${name}`);
	return [...block.matchAll(/^\s*~(\S+)\s/gm)].map(match => new RegExp(match[1]!));
}

const spa = mapPatterns("spa_route");
const auth = mapPatterns("document_robots_tag", "\\$request_uri");
const prerendered = new Set(PRERENDER_ROUTES.map(route => route.path));
const routes = [...new Set([...tree.matchAll(/fullPath: '([^']+)'/g)].map(match => match[1]!))]
	.map(fullPath => fullPath.length > 1 ? fullPath.replace(/\/$/, "") : fullPath);

/** The body of a one-level `location`. */
const location = (head: string) => {
	const start = nginx.indexOf(`\tlocation ${head} {\n`);
	if (start < 0) throw new Error(`no location ${head}`);
	return nginx.slice(start, nginx.indexOf("\n\t}\n", start));
};

/** A concrete URL for a route path (`$param` → a sample segment). */
const sample = (route: string) => route.replace(/\$[A-Za-z]+/g, "sample");
describe("nginx serves every SPA route", () => {
	it("reads the route tree", () => {
		expect(routes).toContain("/dashboard");
		expect(spa.length).toBeGreaterThan(0);
	});

	it.each(routes.map(route => [route] as const))("%s", (route) => {
		const url = sample(route);
		// A parameter route of the public site is served when each of its values is a prerendered document.
		const family = route.includes("$") && [...prerendered].some(path => new RegExp(`^${route.replace(/\$[A-Za-z]+/g, "[^/]+")}$`).test(path));
		const served = family || prerendered.has(route) || AUTH_PAGES.some(page => page.path === route) || spa.some(pattern => pattern.test(url));
		expect(served, `${route} is neither prerendered nor an app-shell path in web.nginx.conf`).toBe(true);
	});

	it("keeps no stale app-shell patterns", () => {
		for (const pattern of spa) expect(routes.some(route => pattern.test(sample(route))), String(pattern)).toBe(true);
	});

	it("marks exactly the sign-in pages noindex, follow", () => {
		for (const page of AUTH_PAGES) expect(auth.some(pattern => pattern.test(page.path)), page.path).toBe(true);
		for (const route of prerendered) expect(auth.some(pattern => pattern.test(route)), route).toBe(false);
	});
});

describe("nginx headers and root files", () => {
	it("repeats every header of the app shell beside the generated security headers", () => {
		const shell = location("@app");
		expect(shell).toContain("include /etc/nginx/snippets/app-shell-headers.conf;");
		for (const header of ['Cache-Control "no-store"', 'Vary "Cookie"', "X-Robots-Tag $spa_robots_tag"]) expect(shell).toContain(`add_header ${header} always;`);
		// An `add_header` of the server block would be lost in every location that has its own.
		expect(nginx).not.toMatch(/^\tadd_header /m);
	});

	it("serves the manifest by its own type, and its miss as a plain-text 404", () => {
		const manifest = location("= /manifest.webmanifest");
		expect(manifest).toContain("default_type application/manifest+json;");
		expect(manifest).toContain("error_page 404 @missing_file;");
		expect(manifest).toContain("try_files $uri =404;");
		// Without an empty type table the missing file's extension names the answer (`image/png`).
		expect(location("@missing_file")).toMatch(/types \{ \}\s+default_type text\/plain;/);
	});

	it("answers a missing icon that index.html or the manifest names with that 404 too", () => {
		const pattern = "^/[^/]+\\.(png|svg|ico)$";
		expect(location(`~ ${pattern}`)).toContain("error_page 404 @missing_file;");
		const html = readFileSync(path.resolve(process.cwd(), "index.html"), "utf8");
		const manifest = JSON.parse(readFileSync(path.resolve(process.cwd(), "public/manifest.webmanifest"), "utf8")) as { icons: { src: string }[] };
		const linked = [...html.matchAll(/<link rel="(?:icon|apple-touch-icon)"[^>]*href="([^"]+)"/g)].map(match => match[1]!);
		expect(linked).toContain("/apple-touch-icon.png");
		for (const file of [...linked, ...manifest.icons.map(icon => icon.src)]) expect(file).toMatch(new RegExp(pattern));
	});
});

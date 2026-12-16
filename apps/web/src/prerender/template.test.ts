import { describe, expect, it } from "vitest";

import { appShellDocument, prerenderedDocument, publicStylesheets } from "./template";

const template = `<!doctype html>
<html lang="en">
	<head>
		<!--app-head-->
		<style data-app-shell-style>
			html[data-locale-pending] #root { display: none; }
		</style>
		<script>boot()</script>
	</head>
	<body>
		<div id="locale-loading" role="status" hidden><span aria-hidden="true" style="display:block"></span></div>
		<div id="root"><!--app-html--></div>
	</body>
</html>`;

describe("prerender templates", () => {
	it("links the public layout's stylesheets, so a page without JavaScript keeps its layout", () => {
		const shell = template.replace("<!--app-head-->", '<!--app-head--><link rel="stylesheet" crossorigin href="/assets/index-a.css">');
		const files = [
			{ href: "/assets/index-a.css", css: ".sdkdue-public{}" },
			{ href: "/assets/marketing-b.css", css: ".sdkdue-public .pp-x{color:red}" },
			{ href: "/assets/dashboard-c.css", css: ".grid{display:grid}" },
		];
		const styles = publicStylesheets(shell, files);
		expect(styles).toEqual(["/assets/marketing-b.css"]);
		const doc = prerenderedDocument(shell, { language: "en", dir: "ltr", head: "<title>T | SDKDue</title>", html: "<main></main>", styles });
		expect(doc.match(/marketing-b\.css/g)).toHaveLength(1);
		expect(doc).toContain('<link rel="stylesheet" crossorigin href="/assets/marketing-b.css"><title>');
		expect(appShellDocument(shell, { head: "", html: "" })).not.toContain("marketing-b.css");
	});

	it("writes the language on <html> and never hides a public document", () => {
		const doc = prerenderedDocument(template, { language: "ar", dir: "rtl", head: "<title>T | SDKDue</title>", html: "<main><h1>H</h1></main>" });
		expect(doc).toContain('<html lang="ar" dir="rtl" data-prerendered="">');
		expect(doc).not.toContain("data-app-shell-style");
		expect(doc).not.toContain("locale-loading");
		expect(doc).not.toMatch(/#root\s*\{\s*display:\s*none/);
		expect(doc).toContain('<div id="root"><main><h1>H</h1></main></div>');
		expect(doc).toContain("<script>boot()</script>");
	});

	it("keeps the app shell hidden until the app paints and gives it a title", () => {
		const shell = appShellDocument(template, { head: "", html: "" });
		expect(shell).toContain('<div data-app-shell="true" id="root">');
		expect(shell).toContain("data-app-shell-style");
		expect(shell).toContain("<title>SDKDue</title>");
		const auth = appShellDocument(template, { head: "<title>Sign in | SDKDue</title>", html: '<h1 class="sr-only">Sign in</h1>' });
		expect(auth.match(/<title>/g)).toHaveLength(1);
		expect(auth).toContain('<h1 class="sr-only">Sign in</h1>');
	});

	it("does not interpret $ patterns in injected markup", () => {
		expect(prerenderedDocument(template, { language: "en", dir: "ltr", head: "", html: "$& $1" })).toContain("$& $1");
	});
});

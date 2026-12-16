import { describe, expect, it } from "vitest";
import { PUBLIC_WEB_URL } from "./auth-config";
import { emailBrandHeader } from "./email-brand";
import { emailBody } from "../services/channels/send";

describe("emailBrandHeader", () => {
	it("draws the mark from the site's own domain and the wordmark as text", () => {
		const html = emailBrandHeader();
		expect(html).toContain(`src="${new URL("/email-mark.png", PUBLIC_WEB_URL).toString()}"`);
		expect(html).toContain(">SDK<");
		expect(html).toContain(">Due<");
		expect(html).not.toMatch(/\d+\.\d+\.\d+\.\d+/);
		expect(html).toContain('dir="ltr"');
	});

	it("heads every channel email", () => {
		const { html } = emailBody({ subject: "S", title: "T", lines: ["a"], link: null, locale: "ar" });
		expect(html.indexOf("email-mark.png")).toBeLessThan(html.indexOf("<h1"));
	});
});

import { SUPPORTED_LANGUAGES } from "../../lib/i18n";
import { describe, expect, it } from "vitest";
import { buildReminderMessage, formatMessageDate, groupByClient, portfolioLink, REMINDER_WEBHOOK_VERSION, type ReminderItem } from "./message";

const item = (overrides: Partial<ReminderItem> = {}): ReminderItem => ({
	listingId: "l1",
	title: "Field App",
	packageName: "com.example.field",
	clientName: "Acme",
	ownerName: "Lena",
	formFactor: "phone_tablet",
	targetSdk: 33,
	requiredSdk: 35,
	existingMinSdk: 34,
	governingDate: "2027-03-01",
	days: 30,
	stageDays: 30,
	kind: "rule",
	ruleCycle: "2026",
	ruleVersion: 2,
	...overrides,
});

const items = [
	item({ listingId: "l1", title: "Zeta", clientName: "Beta", days: 7 }),
	item({ listingId: "l2", title: "Alpha", clientName: "Acme", days: 30 }),
	item({ listingId: "l3", title: "Gamma", clientName: null, days: 0 }),
	item({ listingId: "l4", title: "Beta tool", clientName: "Acme", days: 7, formFactor: "wear_os" }),
];

describe("groupByClient", () => {
	it("orders clients by their most urgent listing, and listings by urgency inside", () => {
		expect(groupByClient(items).map((group) => [group.client, group.items.map((entry) => entry.title)])).toEqual([
			[null, ["Gamma"]],
			["Acme", ["Beta tool", "Alpha"]],
			["Beta", ["Zeta"]],
		]);
	});
});

describe("portfolioLink", () => {
	it("links the portfolio filtered to these listings, on the public origin", () => {
		const link = new URL(portfolioLink(["a", "b", "a"]));
		expect(link.pathname).toBe("/dashboard");
		expect(link.searchParams.get("ids")).toBe("a,b");
		expect(link.port).toBe("");
		expect(link.protocol).toBe("https:");
	});
	it("falls back to the date order past the id cap", () => {
		expect(new URL(portfolioLink(Array.from({ length: 51 }, (_, index) => `id${index}`))).searchParams.get("sort")).toBe("date");
	});
});

describe("buildReminderMessage", () => {
	it("says listing, form factor, target, required, date, days left and owner in text and HTML", () => {
		const message = buildReminderMessage([item()], { language: "en", audience: "account", accountName: "Studio" });
		expect(message.subject).toContain("Mar 1, 2027");
		for (const part of ["Field App", "com.example.field", "Phones and tablets", "33", "35", "Mar 1, 2027", "Days left: 30", "Lena"]) {
			expect(message.text, part).toContain(part);
			expect(message.html, part).toContain(part);
		}
		expect(message.text).toContain("2026 v2");
		expect(message.html).toMatch(/^<!DOCTYPE html>/);
	});

	it("words an item after the date as still overdue, most urgent first, in every language", () => {
		const late = item({ listingId: "late", title: "Late App", days: -14, stageDays: -14, kind: "overdue", governingDate: "2027-02-15" });
		const ended = item({ listingId: "ended", title: "Ended App", days: -7, stageDays: -7, kind: "overdue", extensionEnded: true });
		const message = buildReminderMessage([item(), late, ended], { language: "en", audience: "account", accountName: "Studio" });
		expect(message.title).toBe("Target API deadlines, some already passed");
		expect(message.text).toContain("the rule has required API 35 since Feb 15, 2027. The listing is still overdue · Days overdue: 14");
		expect(message.text).toContain("the approved extension ended on Mar 1, 2027. The listing is still overdue");
		expect(message.text!.indexOf("Late App")).toBeLessThan(message.text!.indexOf("Field App"));
		expect(message.html).toContain("Days overdue: 14");
		const data = message.payload!.data as { groups: { listings: { kind: string; stageDays: number; daysLeft: number }[] }[] };
		expect(data.groups[0]!.listings[0]).toMatchObject({ kind: "overdue", stageDays: -14, daysLeft: -14 });
		for (const language of SUPPORTED_LANGUAGES) {
			const localized = buildReminderMessage([late], { language, audience: "owner", accountName: "Studio", stopUrl: "https://sdkdue.test/stop" });
			expect(localized.text, language).not.toContain("reminder.");
		}
	});

	it("says when a row counts as another status until its claims are confirmed", () => {
		const message = buildReminderMessage([item({ countsAs: "overdue" })], { language: "en", audience: "account", accountName: "Studio" });
		expect(message.text).toContain("Unverified, counts as Overdue until confirmed");
		expect(message.html).toContain("Unverified, counts as Overdue until confirmed");
		expect(buildReminderMessage([item()], { language: "en", audience: "account", accountName: "Studio" }).text).not.toContain("counts as");
	});

	it("has the reason line, the settings link and the non-affiliation notice in every footer", () => {
		for (const audience of ["account", "recipient", "sample"] as const) {
			const message = buildReminderMessage(audience === "sample" ? [] : [item()], { language: "en", audience, accountName: "Studio" });
			expect(message.text).toContain("SDKDue is not affiliated with, endorsed by or sponsored by Google.");
			expect(message.text).toContain("/dashboard/settings/reminders");
			expect(message.html).toContain("not affiliated");
		}
		const recipient = buildReminderMessage([item()], { language: "en", audience: "recipient", accountName: "Studio" });
		expect(recipient.text).toContain("Studio");
	});

	it("gives an owner a stop link and no dashboard link", () => {
		const message = buildReminderMessage([item()], { language: "en", audience: "owner", accountName: "Studio", stopUrl: "https://sdkdue.test/api/owners/stop?o=x&s=y" });
		expect(message.link).toBeNull();
		expect(message.text).toContain("https://sdkdue.test/api/owners/stop?o=x&s=y");
		expect(message.html).toContain("https://sdkdue.test/api/owners/stop?o=x&amp;s=y");
		expect(message.text).not.toContain("/dashboard/settings/reminders");
	});

	it("escapes customer text in HTML", () => {
		const message = buildReminderMessage([item({ title: "<img src=x onerror=alert(1)>", clientName: "A&B", ownerName: "\"Lena\"" })], { language: "en", audience: "account", accountName: "<b>Studio</b>" });
		expect(message.html).not.toContain("<img src=x");
		expect(message.html).toContain("&lt;img src=x");
		expect(message.html).toContain("A&amp;B");
	});

	it("carries no raw IP address or port in any link", () => {
		const message = buildReminderMessage(items, { language: "en", audience: "account", accountName: "Studio" });
		const links = [...message.html!.matchAll(/href="([^"]+)"/g)].map((match) => match[1]!.replaceAll("&amp;", "&"));
		expect(links.length).toBeGreaterThan(1);
		for (const link of links) {
			const url = new URL(link);
			expect(url.port).toBe("");
			expect(url.hostname).not.toMatch(/^\d+\.\d+\.\d+\.\d+$|^\[/);
		}
	});

	it("is a versioned webhook payload grouped by client", () => {
		const message = buildReminderMessage(items, { language: "en", audience: "account", accountName: "Studio" });
		expect(REMINDER_WEBHOOK_VERSION).toBe(1);
		expect(message.payload?.event).toBe("reminder.stages");
		const data = message.payload!.data as { groups: { client: string | null; listings: { daysLeft: number; rule: unknown }[] }[] };
		expect(data.groups.map((group) => group.client)).toEqual([null, "Acme", "Beta"]);
		expect(data.groups[1]!.listings[0]).toMatchObject({ daysLeft: 7, rule: { cycle: "2026", version: 2 } });
	});

	it.each(SUPPORTED_LANGUAGES)("is written in %s with Latin digits and no missing words", (language) => {
		const message = buildReminderMessage(items, { language, audience: "owner", accountName: "Studio", stopUrl: "https://sdkdue.test/stop" });
		expect(message.text).not.toMatch(/\{\{|reminder\.|formFactor\./);
		expect(message.text).not.toMatch(/[٠-٩]/);
		expect(message.html).toContain(`lang="${language}"`);
		if (language === "ar") expect(message.html).toContain('dir="rtl"');
		if (language !== "en") expect(message.subject).not.toBe(buildReminderMessage(items, { language: "en", audience: "owner", accountName: "Studio" }).subject);
	});

	it("formats dates without shifting them by a zone", () => {
		expect(formatMessageDate("2027-03-01", "de")).toBe("01.03.2027");
		expect(formatMessageDate("2027-12-31", "en")).toBe("Dec 31, 2027");
	});
});

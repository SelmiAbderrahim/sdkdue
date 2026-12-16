import { readFileSync } from "node:fs";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { reactI18nextMock } from "@/test/i18n-mock";
import { clearHandoff, saveHandoff } from "@/lib/public-rules/handoff";

import { AUTH_VALUE_ITEMS, AuthValuePanel } from "./auth-value-panel";

vi.mock("react-i18next", () => reactI18nextMock());

const LANGUAGES = ["en", "ar", "fr", "de", "es"] as const;
const auth = (lng: string) => JSON.parse(readFileSync(`public/locales/${lng}/auth.json`, "utf8"));

describe("AuthValuePanel", () => {
	it.each(["login", "signup"] as const)("renders the %s title and every item under one labelled aside", (page) => {
		render(<AuthValuePanel page={page} />);
		const aside = screen.getByRole("complementary", { name: `auth:${page}.valueTitle` });
		expect(within(aside).getByRole("heading", { level: 2 })).toHaveTextContent(`auth:${page}.valueTitle`);
		const items = within(aside).getAllByRole("listitem");
		expect(items.map((item) => item.textContent)).toEqual(AUTH_VALUE_ITEMS[page].map((key) => `auth:${page}.valueItems.${key}`));
	});

	it("adds the deadline-check line on sign-up only while this tab holds a hand-off", async () => {
		expect(saveHandoff([{ title: "QA", packageName: "com.example.qa", formFactor: "wear_os", targetSdk: 30 }])).toBe(true);
		try {
			const { unmount } = render(<AuthValuePanel page="signup" />);
			expect(await screen.findByText("auth:signup.valueItems.fromCheck")).toBeInTheDocument();
			unmount();
			render(<AuthValuePanel page="login" />);
			expect(screen.queryByText("auth:signup.valueItems.fromCheck")).toBeNull();
			expect(screen.queryByText("auth:login.valueItems.fromCheck")).toBeNull();
		} finally { clearHandoff(); }
		for (const lng of LANGUAGES) expect(auth(lng).signup.valueItems.fromCheck).toEqual(expect.any(String));
	});

	it("says what a free account gives in English", () => {
		const { signup, login } = auth("en");
		expect(signup.valueTitle).toBe("What a free account gives you");
		expect(signup.valueItems.reminders).toBe("Reminders by email to your account address");
		expect(signup.valueItems.register).toBe("An exception register you can export as CSV or PDF");
		expect(login.valueItems.portfolio).toBe("Each listing checked against the target API rule in force");
	});

	it.each(LANGUAGES)("defines every value item in %s without uptime wording", (lng) => {
		const dictionary = auth(lng);
		for (const page of ["login", "signup"] as const) {
			expect(dictionary[page].valueTitle).toEqual(expect.any(String));
			for (const key of AUTH_VALUE_ITEMS[page]) expect(dictionary[page].valueItems[key]).toEqual(expect.any(String));
		}
		expect(JSON.stringify(dictionary)).not.toMatch(/monitor|uptime|pulsy|open[- ]source|self-host/i);
	});
});

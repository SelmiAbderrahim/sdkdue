import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DEADLINE_STATUSES } from "@sdkdue/db/listing-constants";

import { reactI18nextMock } from "@/test/i18n-mock";

vi.mock("react-i18next", () => reactI18nextMock());

import { DeadlineStatus, STATUS_CLASSES, STATUS_ICONS } from "./deadline-status";

const LOCALES = ["en", "ar", "fr", "de", "es"] as const;
const common = (locale: string) => JSON.parse(readFileSync(`public/locales/${locale}/common.json`, "utf8")) as { deadlineStatus: Record<string, string> };

describe("DeadlineStatus", () => {
	it.each(DEADLINE_STATUSES)("draws %s with an icon, its word and its own colour tokens", (status) => {
		const { container } = render(<DeadlineStatus status={status} />);
		const chip = container.querySelector(`[data-status="${status}"]`);
		expect(chip).not.toBeNull();
		expect(screen.getByText(`deadlineStatus.${status}`)).toBeInTheDocument();
		expect(chip?.querySelector("svg[aria-hidden='true']")).not.toBeNull();
		const token = status.replace("_", "-");
		expect(chip?.className).toContain(`bg-status-${token}`);
		expect(chip?.className).toContain(`text-status-${token}-foreground`);
		expect(chip?.className).toMatch(/text-xs font-semibold/);
	});

	it("gives every status its own icon, so no two differ by colour alone", () => {
		expect(new Set(DEADLINE_STATUSES.map((status) => STATUS_ICONS[status])).size).toBe(DEADLINE_STATUSES.length);
	});

	it("draws unverified as a dashed outline in its foreground colour and nothing else dashed", () => {
		expect(STATUS_CLASSES.unverified).toContain("border-dashed");
		expect(STATUS_CLASSES.unverified).toContain("border-status-unverified-foreground");
		for (const status of DEADLINE_STATUSES.filter((value) => value !== "unverified")) expect(STATUS_CLASSES[status]).not.toContain("border-dashed");
		const { container } = render(<DeadlineStatus status="unverified" />);
		expect(container.querySelector("circle")?.getAttribute("stroke-dasharray")).toBeTruthy();
	});

	it("mirrors only the icon that points along the line of reading in RTL", () => {
		const { container: extended } = render(<DeadlineStatus status="extended" />);
		expect(extended.querySelector("svg")?.getAttribute("class")).toContain("rtl:scale-x-[-1]");
		const { container: blocked } = render(<DeadlineStatus status="update_blocked" />);
		expect(blocked.querySelector("svg")?.getAttribute("class")).not.toContain("rtl:scale-x-[-1]");
	});

	it("uses only theme tokens, so both themes are drawn from the same classes", () => {
		for (const classes of Object.values(STATUS_CLASSES)) expect(classes).not.toMatch(/#[0-9a-f]{3,6}|bg-(red|green|amber|yellow|blue|gray)-/i);
	});

	it("replaces the word only when a label is given", () => {
		render(<DeadlineStatus status="overdue" label="3" />);
		expect(screen.getByText("3")).toBeInTheDocument();
	});

	it.each(LOCALES)("has a distinct, non-empty word for every status in %s", (locale) => {
		const words = common(locale).deadlineStatus;
		for (const status of DEADLINE_STATUSES) expect(words[status]?.trim()).toBeTruthy();
		expect(new Set(DEADLINE_STATUSES.map((status) => words[status])).size).toBe(DEADLINE_STATUSES.length);
	});

	it("writes status words in sentence case", () => {
		for (const locale of ["en", "fr", "es"] as const) {
			for (const word of Object.values(common(locale).deadlineStatus)) expect(word.slice(1)).toBe(word.slice(1).toLowerCase());
		}
	});
});

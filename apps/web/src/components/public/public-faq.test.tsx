import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PublicFaq } from "./public-faq";

const ITEMS = [
	{ q: "Is it free?", a: "Yes, SDKDue has a free plan." },
	{ q: "Can I export data?", a: "Yes." },
];

describe("PublicFaq", () => {
	it("keeps answers in the DOM and toggles a labelled region from the keyboard", async () => {
		const onToggle = vi.fn();
		render(<PublicFaq items={ITEMS} onToggle={onToggle} />);
		const button = screen.getByRole("button", { name: "Is it free?" });
		expect(button).toHaveAttribute("aria-expanded", "false");
		expect(document.body).toHaveTextContent("Yes, SDKDue has a free plan.");
		const region = document.getElementById(button.getAttribute("aria-controls") ?? "");
		expect(region).toHaveAttribute("role", "region");
		expect(region).toHaveAttribute("aria-labelledby", button.id);
		button.focus();
		await userEvent.keyboard("{Enter}");
		expect(button).toHaveAttribute("aria-expanded", "true");
		expect(onToggle).toHaveBeenCalledWith(ITEMS[0], true);
		await userEvent.keyboard(" ");
		expect(button).toHaveAttribute("aria-expanded", "false");
	});
});

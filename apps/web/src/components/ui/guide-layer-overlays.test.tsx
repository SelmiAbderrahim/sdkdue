import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }) }));
afterEach(() => vi.restoreAllMocks());

/** The live guide's card: portalled to the body, outside every overlay. */
const Card = () => (
	<>
		<div data-guide-layer="">
			<button type="button" style={{ pointerEvents: "auto" }}>Next</button>
		</div>
		<button type="button" style={{ pointerEvents: "auto" }}>Elsewhere</button>
	</>
);

/** A press on the card is a press outside the overlay, and the focus moves out of it: neither closes it. */
async function press(name: "Next" | "Elsewhere") {
	// Radix listens for outside presses from the next task after the overlay opens.
	await new Promise((resolve) => setTimeout(resolve, 20));
	const next = screen.getByRole("button", { name, hidden: true });
	fireEvent.pointerDown(next);
	fireEvent.focusIn(next);
	next.focus();
	fireEvent.pointerUp(next);
	fireEvent.click(next);
}

it("keeps an open menu open when the guide's card is pressed, and closes it on any other press", async () => {
	render(
		<>
			<DropdownMenu defaultOpen modal={false}>
				<DropdownMenuTrigger>Account</DropdownMenuTrigger>
				<DropdownMenuContent><DropdownMenuItem>Preferences</DropdownMenuItem></DropdownMenuContent>
			</DropdownMenu>
			<Card />
		</>,
	);
	expect(screen.getByRole("menu")).toBeInTheDocument();
	await press("Next");
	expect(screen.getByRole("menu")).toBeInTheDocument();
	await press("Elsewhere");
	expect(screen.queryByRole("menu")).toBeNull();
});

it("keeps an open popover open when the guide's card is pressed, and closes it on any other press", async () => {
	render(
		<>
			<Popover defaultOpen>
				<PopoverTrigger>Expiry</PopoverTrigger>
				<PopoverContent aria-label="Calendar"><button type="button">12</button></PopoverContent>
			</Popover>
			<Card />
		</>,
	);
	expect(screen.getByRole("dialog", { name: "Calendar" })).toBeInTheDocument();
	await press("Next");
	expect(screen.getByRole("dialog", { name: "Calendar" })).toBeInTheDocument();
	await press("Elsewhere");
	expect(screen.queryByRole("dialog", { name: "Calendar" })).toBeNull();
});

it("keeps an open select list open when the guide's card is pressed, and closes it on any other press", async () => {
	render(
		<>
			<Select defaultOpen defaultValue="a">
				<SelectTrigger aria-label="Type"><SelectValue /></SelectTrigger>
				<SelectContent><SelectItem value="a">Slack</SelectItem><SelectItem value="b">Discord</SelectItem></SelectContent>
			</Select>
			<Card />
		</>,
	);
	expect(screen.getByRole("listbox")).toBeInTheDocument();
	await press("Next");
	expect(screen.getByRole("listbox")).toBeInTheDocument();
	await press("Elsewhere");
	expect(screen.queryByRole("listbox")).toBeNull();
});

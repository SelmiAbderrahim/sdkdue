import { useState } from "react";
import i18next from "i18next";
import { I18nextProvider } from "react-i18next";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { toast } from "@/lib/toast";
import { ConfirmationHost } from "./confirmation-host";
import { Dialog, DialogContent, DialogTitle } from "./dialog";
import { Toaster } from "./sonner";

afterEach(() => { toast.dismiss(); cleanup(); vi.unstubAllGlobals(); });

function Draft() {
	const [open, setOpen] = useState(true);
	return <Dialog open={open} onOpenChange={setOpen}><DialogContent aria-describedby={undefined}><DialogTitle>Draft</DialogTitle>
		<form><input aria-label="Name" defaultValue="" /><button type="button" data-dialog-discard onClick={() => setOpen(false)}>Cancel</button></form>
	</DialogContent></Dialog>;
}

it("keeps toasts clickable inside an open modal and a toast click never triggers the discard guard", async () => {
	vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
	const i18n = i18next.createInstance();
	await i18n.init({ lng: "en", resources: { en: { common: { actions: { close: "Close", cancel: "Cancel", discard: "Discard" }, nav: { notifications: "Notifications", discard: "Discard changes?" } } } }, defaultNS: "common" });
	render(<I18nextProvider i18n={i18n}><ConfirmationHost /><Draft /><Toaster /></I18nextProvider>);
	await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Unsaved");
	act(() => { toast.success("Saved elsewhere"); toast.info("Second"); });
	const message = await screen.findByText("Saved elsewhere");
	const host = document.querySelector<HTMLElement>("[data-toast-host]")!;
	// The host moves inside the modal so the focus scope and pointer-events lock do not swallow its controls.
	await waitFor(() => expect(host.closest('[role="dialog"]')).not.toBeNull());
	const closeButton = message.closest("[data-sonner-toast]")!.querySelector<HTMLElement>("[data-close-button]")!;
	expect(closeButton).toBeTruthy();
	expect(getComputedStyle(closeButton).pointerEvents).not.toBe("none");
	expect(getComputedStyle(host).pointerEvents).not.toBe("none");
	await userEvent.click(closeButton);
	await waitFor(() => expect(screen.queryByText("Saved elsewhere")).toBeNull());
	expect(message).not.toBeInTheDocument();
	expect(screen.queryByRole("alertdialog")).toBeNull();
	expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Unsaved");
	// A click on toast text (outside the dialog content bounds) is also not treated as a dismissal.
	await userEvent.click(screen.getByText("Second"));
	expect(screen.queryByRole("alertdialog")).toBeNull();
});

it("names a dialog by its own title only while the notifications region stands inside it", async () => {
	vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
	const i18n = i18next.createInstance();
	await i18n.init({ lng: "en", resources: { en: { common: { actions: { close: "Close", cancel: "Cancel", discard: "Discard" }, nav: { notifications: "Notifications", discard: "Discard changes?" } } } }, defaultNS: "common" });
	render(<I18nextProvider i18n={i18n}><ConfirmationHost /><Draft /><Toaster /></I18nextProvider>);
	act(() => { toast.success("Saved elsewhere"); });
	await screen.findByText("Saved elsewhere");
	await waitFor(() => expect(document.querySelector("[data-toast-host]")?.closest('[role="dialog"]')).not.toBeNull());
	// Exact accessible-name match: "Notifications … Draft" would fail here.
	expect(screen.getByRole("dialog", { name: "Draft" })).toBeInTheDocument();
	expect(screen.getByRole("dialog").getAttribute("aria-labelledby")).toBe(screen.getByText("Draft", { selector: "h2" }).id);
});

it("moves the page notifications to the top end when they would cover the row just acted on", async () => {
	vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
	const i18n = i18next.createInstance();
	await i18n.init({ lng: "en", resources: { en: { common: { actions: { close: "Close" }, nav: { notifications: "Notifications" } } } }, defaultNS: "common" });
	render(<I18nextProvider i18n={i18n}><table><tbody><tr data-testid="row"><td><button type="button">Pause</button></td></tr></tbody></table><Toaster /></I18nextProvider>);
	const row = screen.getByTestId("row");
	// jsdom has no layout: every box is the empty rect at the origin, so the stack "covers" the row it was opened from.
	vi.spyOn(row, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 600, 1000, 48));
	vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) { return this === row ? new DOMRect(0, 600, 1000, 48) : this.hasAttribute("data-sonner-toast") ? new DOMRect(560, 580, 420, 80) : new DOMRect(); });
	await userEvent.click(screen.getByRole("button", { name: "Pause" }));
	act(() => { toast.success("Channel paused"); });
	await screen.findByText("Channel paused");
	await waitFor(() => expect(document.querySelector("[data-sonner-toaster]")?.getAttribute("data-y-position")).toBe("top"));
	vi.restoreAllMocks();
});

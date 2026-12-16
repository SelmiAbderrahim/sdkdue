import { type ComponentProps, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import i18next from "i18next";
import { I18nextProvider } from "react-i18next";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import guideEn from "../../../public/locales/en/guide.json";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { requestGuide, resetGuideBridge } from "@/lib/guide/bridge";
import { guideDid, guideTarget } from "@/lib/guide/entry";
import { addAnItem, changeYourLanguage, connectAChannel } from "@/test/guide-fixtures/guides";
import { target } from "@/test/guide-fixtures/targets";
import { LIVE_GUIDE_FOCUS_RECLAIM_MS, type LiveGuide, type LiveGuideNumbering } from "@/lib/guide/types";
import { GuideRuntime, type GuideText } from "./guide-runtime";
import { fixtureGuides, fixtureId } from "@/test/guide-fixtures/ids";

vi.mock("@/lib/guide/targets", async (original) => (await import("@/test/guide-fixtures/targets")).mockTargets(await original()));
vi.mock("@sdkdue/db/guide-ids", async (original) => (await import("@/test/guide-fixtures/ids")).mockGuideIds(await original<object>()));

const USER = "user-1";
const text: GuideText = {
	title: (id) => `Guide ${id}`,
	result: () => "All set.",
	step: (_id, step) => ({ title: `Title ${step.id}`, text: `Sentence ${step.id}` }),
};

/** A page with the reference guide's controls, its form in the shared (Radix) dialog. */
function Page() {
	const [open, setOpen] = useState(false);
	const [advanced, setAdvanced] = useState(false);
	return (
		<main id="app-main">
			<button type="button" {...guideTarget(target("items.add"))} onClick={() => setOpen(true)}>Add item</button>
			<div {...guideTarget(target("items.list"))}>The list</div>
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent aria-describedby={undefined}>
					<DialogTitle>New item</DialogTitle>
					<form onSubmit={(event) => { event.preventDefault(); guideDid("api-key-created"); setOpen(false); }}>
						<div {...guideTarget(target("item-form.url"))}><input aria-label="URL" /></div>
						<div {...guideTarget(target("item-form.test"))}><button type="button">Test now</button></div>
						<div {...guideTarget(target("item-form.name"))}><input aria-label="Name" /></div>
						<button type="button" {...guideTarget(target("item-form.advanced"))} onClick={() => setAdvanced(true)}>Advanced settings</button>
						{advanced && <div {...guideTarget(target("item-form.expected"))}><input aria-label="Expected answer" defaultValue="ok" /></div>}
						<button type="submit" {...guideTarget(target("item-form.submit"))}>Create item</button>
					</form>
				</DialogContent>
			</Dialog>
		</main>
	);
}

async function setup({ onCompleted = vi.fn(), start = true, guide = addAnItem, page = <Page />, numbering }: { onCompleted?: ReturnType<typeof vi.fn<NonNullable<ComponentProps<typeof GuideRuntime>["onCompleted"]>>>; start?: boolean; guide?: LiveGuide; page?: ReactNode; numbering?: (guide: LiveGuide) => LiveGuideNumbering } = {}) {
	const i18n = i18next.createInstance();
	await i18n.init({ lng: "en", resources: { en: { guide: guideEn, common: { actions: { close: "Close", cancel: "Cancel", discard: "Discard" }, nav: { discard: "Discard changes?" } } } }, defaultNS: "common" });
	const navigate = vi.fn();
	render(
		<I18nextProvider i18n={i18n}>
			<GuideRuntime guides={fixtureGuides({ "add-an-item": guide })} text={text} userId={USER} location={{ pathname: "/dashboard", panel: null, tab: null }} navigate={navigate} fullGuideHref={() => null} onCompleted={onCompleted} numbering={numbering} settleAfterMs={20} lostAfterMs={200}>
				{page}
			</GuideRuntime>
		</I18nextProvider>,
	);
	if (start) act(() => requestGuide(fixtureId("add-an-item"), "picker"));
	return { navigate, onCompleted };
}

const card = () => document.querySelector<HTMLElement>('[data-guide-card="step"], [data-guide-card="done"]');
const onStep = (id: string) => waitFor(() => expect(screen.getByRole("heading", { name: `Title ${id}` })).toBeInTheDocument(), { timeout: 3000 });
const press = (name: string) => userEvent.click(within(card()!).getByRole("button", { name }));
const formDialog = () => screen.getByRole("dialog", { name: "New item" });

beforeEach(() => {
	vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
	localStorage.clear();
});
afterEach(() => {
	cleanup();
	resetGuideBridge();
	vi.unstubAllGlobals();
});

it("walks the reference guide over a Radix dialog: the card stands inside it, and pressing it never closes the dialog", async () => {
	const { onCompleted } = await setup();
	await onStep("open");
	expect(document.querySelector("[data-guide-ring]")).toHaveAttribute("data-target", "items.add");

	// The person opens the form themselves: the step ends when its field appears.
	await userEvent.click(screen.getByRole("button", { name: "Add item" }));
	await onStep("url");
	// The card moved into the dialog (its focus scope), like the toast host.
	expect(formDialog().contains(card())).toBe(true);
	expect(card()!.closest("[data-guide-layer]")).not.toBeNull();

	await userEvent.type(screen.getByRole("textbox", { name: "URL" }), "https://example.com");
	await userEvent.click(screen.getByRole("textbox", { name: "Name" }));
	await onStep("test");

	// Pressing the card's buttons inside the open dialog keeps the dialog open.
	await press("Skip this step");
	await onStep("name");
	expect(formDialog()).toBeInTheDocument();
	await press("Skip this step");
	await onStep("advanced");

	// "Do it for me" opens the section; it never acts on a field or a commit.
	await press("Do it for me");
	await onStep("expected");
	await press("Next");
	await onStep("create");
	// A commit step: no Next, no "Do it for me"; the guide waits for the person's own write.
	expect(within(card()!).queryByRole("button", { name: "Next" })).toBeNull();
	expect(within(card()!).queryByRole("button", { name: "Do it for me" })).toBeNull();
	expect(within(card()!).getByRole("button", { name: "I'll do it later" })).toBeInTheDocument();

	await userEvent.click(screen.getByRole("button", { name: "Create item" }));
	await onStep("result");
	expect(screen.queryByRole("dialog", { name: "New item" })).toBeNull();
	// The card went back to the page once the dialog closed.
	expect(card()!.parentElement?.parentElement).toBe(document.body);

	await press("Finish");
	await waitFor(() => expect(document.querySelector('[data-guide-card="done"]')).not.toBeNull());
	expect(onCompleted).toHaveBeenCalledWith("add-an-item");
	expect(screen.getByText("All set.")).toBeInTheDocument();
	await press("Close");
	expect(card()).toBeNull();
	expect(localStorage.getItem(`sdkdue:guide:${USER}:run`)).toBeNull();
});

it("records nothing when the person answers I'll do it later on a commit step", async () => {
	const { onCompleted } = await setup();
	await onStep("open");
	await userEvent.click(screen.getByRole("button", { name: "Add item" }));
	await onStep("url");
	await userEvent.type(screen.getByRole("textbox", { name: "URL" }), "https://example.com");
	await userEvent.click(screen.getByRole("textbox", { name: "Name" }));
	await onStep("test");
	await press("Skip this step");
	await onStep("name");
	await press("Skip this step");
	await onStep("advanced");
	await press("Do it for me");
	await onStep("expected");
	await press("Next");
	await onStep("create");
	await press("I'll do it later");
	// The result needs the save: nothing is left, so the guide ends paused, not done.
	await waitFor(() => expect(document.querySelector('[data-guide-card="done"][data-guide-paused]')).not.toBeNull());
	expect(within(card()!).queryByText("Done")).toBeNull();
	expect(within(card()!).getByRole("button", { name: "Continue from step 7" })).toBeInTheDocument();
	// The save is still to do: the guide is not recorded as completed, and nothing is written.
	expect(onCompleted).not.toHaveBeenCalled();
	// The place is kept for "Continue from step 7" in the picker.
	expect(JSON.parse(localStorage.getItem(`sdkdue:guide:${USER}:stopped`) ?? "{}")).toMatchObject({ "add-an-item": { step: 6 } });
});

it("closes the window it opened when I'll do it later moves past that window's work", async () => {
	// A commit in a dialog the guide opened, then a step on the page under it.
	const guide = { ...addAnItem, steps: [
		{ id: "open", topicStep: "open", target: "items.add", advanceOn: { type: "appear", target: "item-form.url" }, nextAction: "click-target" },
		{ id: "create", topicStep: "create", target: "item-form.submit", commit: true, advanceOn: { type: "done", signal: "api-key-created" } },
		{ id: "list", topicStep: "list", target: "items.list", advanceOn: { type: "manual" } },
	] } as unknown as LiveGuide;
	await setup({ guide });
	await onStep("open");
	await press("Do it for me");
	await onStep("create");
	expect(formDialog()).toBeInTheDocument();
	await press("I'll do it later");
	await onStep("list");
	// Left open it would stand over the next step and pause the guide with nothing on screen.
	await waitFor(() => expect(screen.queryByRole("dialog", { name: "New item" })).toBeNull());
	expect(card()).not.toBeNull();
});

it("leaves Escape in the page's dialog to the dialog, and stops at once on Escape from the card", async () => {
	await setup();
	await onStep("open");
	await userEvent.click(screen.getByRole("button", { name: "Add item" }));
	await onStep("url");

	// Escape in the form's field is the dialog's: it closes the form, and the guide goes back to the step that opened it.
	await userEvent.click(screen.getByRole("textbox", { name: "URL" }));
	await userEvent.keyboard("{Escape}");
	await waitFor(() => expect(screen.queryByRole("dialog", { name: "New item" })).toBeNull());
	await onStep("open");

	// From the card: no question; the guide stops, and nothing is left of it on the page.
	act(() => card()!.focus());
	await userEvent.keyboard("{Escape}");
	await waitFor(() => expect(card()).toBeNull());
	expect(document.querySelector("[data-guide-ring], [data-guide-dim], [data-guide-card-host]")).toBeNull();
	expect(screen.queryByText("Stop the guide?")).toBeNull();
});

it("resumes a stored run after a reload and stops on request, giving the step back to the page", async () => {
	localStorage.setItem(`sdkdue:guide:${USER}:run`, JSON.stringify({ guide: "add-an-item", step: 0, source: "picker" }));
	await setup({ start: false });
	await onStep("open");
	await press("Stop the guide");
	await waitFor(() => expect(card()).toBeNull());
	expect(document.querySelector("[data-guide-ring]")).toBeNull();
	expect(localStorage.getItem(`sdkdue:guide:${USER}:run`)).toBeNull();
});

it("presses the opener the card points at, then the control inside it (the phone's navigation drawer)", async () => {
	const i18n = i18next.createInstance();
	await i18n.init({ lng: "en", resources: { en: { guide: guideEn, common: { nav: { openMenu: "Open menu", channels: "Channels" }, actions: { close: "Close" } } } }, defaultNS: "common" });
	const followed = vi.fn();
	function Drawer() {
		const [open, setOpen] = useState(false);
		return (
			<main id="app-main">
				<button type="button" {...guideTarget("nav.menu")} onClick={() => setOpen(true)}>Open menu</button>
				{open && <a href="/dashboard/channels" {...guideTarget("nav.channels")} onClick={(event) => { event.preventDefault(); followed(); }}>Channels</a>}
			</main>
		);
	}
	render(
		<I18nextProvider i18n={i18n}>
			<GuideRuntime guides={fixtureGuides({ "connect-a-channel": connectAChannel })} text={text} userId={USER} location={{ pathname: "/dashboard", panel: null, tab: null }} navigate={vi.fn()} fullGuideHref={() => null} settleAfterMs={20} lostAfterMs={200}>
				<Drawer />
			</GuideRuntime>
		</I18nextProvider>,
	);
	act(() => requestGuide(fixtureId("connect-a-channel"), "picker"));
	const card = () => document.querySelector<HTMLElement>("[data-guide-card]");
	const ring = () => document.querySelector("[data-guide-ring]")?.getAttribute("data-target");
	await waitFor(() => expect(ring()).toBe("nav.menu"));
	// One press runs the whole chain: the menu opens, the guide waits for the link, then follows it.
	await userEvent.click(within(card()!).getByRole("button", { name: "Do it for me" }));
	await waitFor(() => expect(followed).toHaveBeenCalledTimes(1));
});

it("offers Next while the person types in the field, and Next then moves exactly one step", async () => {
	await setup();
	await onStep("open");
	await userEvent.click(screen.getByRole("button", { name: "Add item" }));
	await onStep("url");
	await userEvent.type(screen.getByRole("textbox", { name: "URL" }), "https://example.com");
	// The focus is still in the field: the typed value is seen all the same.
	expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "URL" }));
	await waitFor(() => expect(within(card()!).getByRole("button", { name: "Next" })).toBeInTheDocument());
	await press("Next");
	await onStep("test");
	await new Promise((resolve) => setTimeout(resolve, 100));
	expect(screen.getByRole("heading", { name: "Title test" })).toBeInTheDocument();
});

it("keeps the focus with the card when the drawer its chain opened focuses its first link", async () => {
	const i18n = i18next.createInstance();
	await i18n.init({ lng: "en", resources: { en: { guide: guideEn, common: { nav: { openMenu: "Open menu", channels: "Channels" }, actions: { close: "Close" } } } }, defaultNS: "common" });
	function Drawer() {
		const [open, setOpen] = useState(false);
		return (
			<main id="app-main">
				<button type="button" {...guideTarget("nav.menu")} onClick={() => setOpen(true)}>Open menu</button>
				<Dialog open={open} onOpenChange={setOpen}>
					<DialogContent aria-describedby={undefined}>
						<DialogTitle>Menu</DialogTitle>
						<a href="/dashboard">Home</a>
						<a href="/dashboard/channels" {...guideTarget("nav.channels")} onClick={(event) => event.preventDefault()}>Channels</a>
					</DialogContent>
				</Dialog>
			</main>
		);
	}
	render(
		<I18nextProvider i18n={i18n}>
			<GuideRuntime guides={fixtureGuides({ "connect-a-channel": connectAChannel })} text={text} userId={USER} location={{ pathname: "/dashboard", panel: null, tab: null }} navigate={vi.fn()} fullGuideHref={() => null} settleAfterMs={20} lostAfterMs={200}>
				<Drawer />
			</GuideRuntime>
		</I18nextProvider>,
	);
	act(() => requestGuide(fixtureId("connect-a-channel"), "picker"));
	const ring = () => document.querySelector("[data-guide-ring]")?.getAttribute("data-target");
	await waitFor(() => expect(ring()).toBe("nav.menu"));
	await userEvent.click(within(card()!).getByRole("button", { name: "Do it for me" }));
	await waitFor(() => expect(ring()).toBe("nav.channels"));
	await waitFor(() => expect(screen.getByRole("dialog", { name: "Menu" }).contains(card())).toBe(true));
	// The card stands in the drawer's focus scope without taking room there: it is fixed over the viewport.
	expect(card()!.className).toContain("fixed");
	await waitFor(() => expect(card()!.contains(document.activeElement)).toBe(true));
});

it("draws no dim band while the card stands in a window, so nothing covers the card (a menu open in the phone's drawer)", async () => {
	const i18n = i18next.createInstance();
	await i18n.init({ lng: "en", resources: { en: { guide: guideEn, common: { nav: { accountMenu: "Account menu" }, actions: { close: "Close" } } } }, defaultNS: "common" });
	const guide = { ...changeYourLanguage, steps: changeYourLanguage.steps.filter((step) => step.id !== "theme") };
	function Drawer() {
		return (
			<main id="app-main">
				<Dialog open>
					<DialogContent aria-describedby={undefined}>
						<DialogTitle>Navigation</DialogTitle>
						<button type="button" {...guideTarget(target("account.menu"))}>Account menu</button>
					</DialogContent>
				</Dialog>
				{createPortal(<div role="menu" data-state="open"><button type="button" role="menuitem" {...guideTarget(target("account.preferences"))}>Preferences</button></div>, document.body)}
			</main>
		);
	}
	render(
		<I18nextProvider i18n={i18n}>
			<GuideRuntime guides={fixtureGuides({ "change-your-language": guide })} text={text} userId={USER} location={{ pathname: "/dashboard", panel: null, tab: null }} navigate={vi.fn()} fullGuideHref={() => null} settleAfterMs={20} lostAfterMs={200}>
				<Drawer />
			</GuideRuntime>
		</I18nextProvider>,
	);
	act(() => requestGuide(fixtureId("change-your-language"), "picker"));
	await waitFor(() => expect(document.querySelector("[data-guide-ring]")?.getAttribute("data-target")).toBe("account.preferences"));
	await waitFor(() => expect(screen.getByRole("dialog", { name: "Navigation" }).contains(card())).toBe(true));
	expect(document.querySelector("[data-guide-dim]")).toBeNull();
});

it("pauses under a window that is not the step's own: no card, no dim, no focus taken", async () => {
	const i18n = i18next.createInstance();
	await i18n.init({ lng: "en", resources: { en: { guide: guideEn, common: { actions: { close: "Close" } } } }, defaultNS: "common" });
	function Other() {
		const [open, setOpen] = useState(false);
		return (
			<main id="app-main">
				<button type="button" {...guideTarget(target("items.add"))}>Add item</button>
				<button type="button" onClick={() => setOpen(true)}>Something else</button>
				<Dialog open={open} onOpenChange={setOpen}>
					<DialogContent aria-describedby={undefined}><DialogTitle>Unrelated</DialogTitle><button type="button">Inside</button></DialogContent>
				</Dialog>
			</main>
		);
	}
	render(
		<I18nextProvider i18n={i18n}>
			<GuideRuntime guides={fixtureGuides({ "add-an-item": addAnItem })} text={text} userId={USER} location={{ pathname: "/dashboard", panel: null, tab: null }} navigate={vi.fn()} fullGuideHref={() => null} settleAfterMs={20} lostAfterMs={200}>
				<Other />
			</GuideRuntime>
		</I18nextProvider>,
	);
	act(() => requestGuide(fixtureId("add-an-item"), "picker"));
	await onStep("open");
	await userEvent.click(screen.getByRole("button", { name: "Something else" }));
	await waitFor(() => expect(card()).toBeNull());
	expect(document.querySelector("[data-guide-dim], [data-guide-ring]")).toBeNull();
	const unrelated = screen.getByRole("dialog", { name: "Unrelated" });
	expect(unrelated.contains(document.activeElement)).toBe(true);
	// The unrelated window is left alone and keeps its name.
	expect(unrelated.querySelector("[data-guide-card-host]")).toBeNull();
	await waitFor(() => expect(document.querySelector("[data-guide-live]")?.textContent).toBe(guideEn.live.paused));
	await userEvent.keyboard("{Escape}");
	await onStep("open");
});

it("puts the card in a dialog's focus scope without taking room or changing the dialog's name", async () => {
	await setup();
	await onStep("open");
	await userEvent.click(screen.getByRole("button", { name: "Add item" }));
	await onStep("url");
	const dialog = formDialog();
	expect(dialog.contains(card())).toBe(true);
	expect(card()!.className).toContain("fixed");
	// The host is the dialog's last child, after the title and the form.
	expect(dialog.lastElementChild?.hasAttribute("data-guide-card-host")).toBe(true);
	expect(screen.getByRole("dialog", { name: "New item" })).toBe(dialog);
});

it("leaves the focus in the field on a field step", async () => {
	await setup();
	await onStep("open");
	await userEvent.click(screen.getByRole("button", { name: "Add item" }));
	await onStep("url");
	await new Promise((resolve) => setTimeout(resolve, 150));
	expect(card()!.contains(document.activeElement)).toBe(false);
});

/** A settings section: a switch the person turns on, then the Save button; the switch loads late when asked. */
function SettingsPage({ late = false }: { late?: boolean }) {
	const [shown, setShown] = useState(!late);
	useEffect(() => {
		if (!late) return undefined;
		const timer = window.setTimeout(() => setShown(true), 300);
		return () => window.clearTimeout(timer);
	}, [late]);
	return (
		<main id="app-main">
			{shown && <div {...guideTarget(target("item-settings.switch"))}><input type="checkbox" aria-label="Send reminders" /></div>}
			<button type="button" {...guideTarget(target("item-settings.save"))}>Save</button>
		</main>
	);
}
const switchThenSave = { ...addAnItem, steps: [
	{ id: "enable", topicStep: "latency", target: "item-settings.switch", advanceOn: { type: "value", valid: "checked" } },
	{ id: "save", topicStep: "save", target: "item-settings.save", commit: true, advanceOn: { type: "done", signal: "preferences-saved" } },
] } as unknown as LiveGuide;

it("gives the focus to the next step, never keeping it on the previous step's switch", async () => {
	await setup({ guide: switchThenSave, page: <SettingsPage /> });
	await onStep("enable");
	const toggle = screen.getByRole("checkbox", { name: "Send reminders" });
	await waitFor(() => expect(document.activeElement).toBe(toggle));
	await userEvent.click(toggle);
	await onStep("save");
	await waitFor(() => expect(card()!.contains(document.activeElement)).toBe(true));
});

it("focuses a keyboard step's control once it loads, never leaving the focus on the page body", async () => {
	await setup({ guide: switchThenSave, page: <SettingsPage late /> });
	await onStep("enable");
	expect(screen.queryByRole("checkbox")).toBeNull();
	await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("checkbox", { name: "Send reminders" })), { timeout: 2000 });
});

it("after the reclaim window, takes back focus that dropped to the page body, never focus the page holds", async () => {
	await setup({ guide: switchThenSave, page: <SettingsPage /> });
	await onStep("enable");
	const control = screen.getByRole("checkbox", { name: "Send reminders" });
	await waitFor(() => expect(document.activeElement).toBe(control));
	await new Promise((resolve) => window.setTimeout(resolve, LIVE_GUIDE_FOCUS_RECLAIM_MS + 100));
	// The control is disabled or removed under the focus (a slow page mounting it again): the focus falls to the body.
	control.blur();
	expect(document.activeElement).toBe(document.body);
	await waitFor(() => expect(document.activeElement).toBe(control), { timeout: 1000 });
	// Focus the page itself moved somewhere stays there.
	const page = document.createElement("main");
	page.tabIndex = -1;
	document.body.append(page);
	page.focus();
	await new Promise((resolve) => window.setTimeout(resolve, 400));
	expect(document.activeElement).toBe(page);
	page.remove();
});

function SaveThenMorePage() {
	const [saved, setSaved] = useState(false);
	return (
		<main id="app-main">
			<button type="button" disabled={saved} onClick={() => { setSaved(true); guideDid("preferences-saved"); }} {...guideTarget(target("item-settings.save"))}>Save</button>
			<button type="button" aria-label="More actions" {...guideTarget(target("item.more"))}>More</button>
		</main>
	);
}
const saveThenDelete = { ...addAnItem, steps: [
	{ id: "save", topicStep: "save", target: "item-settings.save", commit: true, advanceOn: { type: "done", signal: "preferences-saved" } },
	{ id: "delete", topicStep: "save", target: "item.delete", opener: "item.more", commit: true, advanceOn: { type: "done", signal: "support-sent" } },
] } as unknown as LiveGuide;

it("gives the card the focus after a Save when the next control is in a closed menu (the opener leads to it)", async () => {
	await setup({ guide: saveThenDelete, page: <SaveThenMorePage /> });
	await onStep("save");
	await userEvent.click(screen.getByRole("button", { name: "Save" }));
	await onStep("delete");
	await waitFor(() => expect(card()!.contains(document.activeElement)).toBe(true), { timeout: 2000 });
});

function MovingRowPage() {
	// The list's guide row moves to the first row the guide can work on, a moment after the guide starts.
	const [second, setSecond] = useState(false);
	useEffect(() => {
		const timer = window.setTimeout(() => setSecond(true), 300);
		return () => window.clearTimeout(timer);
	}, []);
	return (
		<main id="app-main">
			<div {...(second ? {} : guideTarget(target("item-settings.switch")))}><input type="checkbox" aria-label="Select first row" /></div>
			<div {...(second ? guideTarget(target("item-settings.switch")) : {})}><input type="checkbox" aria-label="Select second row" /></div>
			<button type="button" {...guideTarget(target("item-settings.save"))}>Save</button>
		</main>
	);
}

it("follows a keyboard step's control when it moves to another row", async () => {
	await setup({ guide: switchThenSave, page: <MovingRowPage /> });
	await onStep("enable");
	const second = screen.getByRole("checkbox", { name: "Select second row" });
	await waitFor(() => expect(document.activeElement).toBe(second));
});

it("takes the focus back to a keyboard step's control when a closing window gives it to the page", async () => {
	await setup({ guide: switchThenSave, page: <SettingsPage /> });
	await onStep("enable");
	const control = screen.getByRole("checkbox", { name: "Send reminders" });
	await waitFor(() => expect(document.activeElement).toBe(control));
	// What Radix's focus restore does when the step before's window unmounts: the focus goes to the page.
	const page = document.createElement("main");
	page.tabIndex = -1;
	document.body.append(page);
	page.focus();
	await waitFor(() => expect(document.activeElement).toBe(control));
	page.remove();
});

it("names the step the away card goes back to by the number its card shows", async () => {
	const guide = { ...addAnItem, steps: [
		{ id: "none", topicStep: "open", target: target("tickets.none"), advanceOn: { type: "manual" }, passWhenAbsent: true, endsWhenShown: true, shownWhen: "portfolioEmpty" },
		{ id: "list", topicStep: "open", target: target("items.list"), advanceOn: { type: "manual" } },
		{ id: "gone", topicStep: "open", target: target("items.counters"), advanceOn: { type: "manual" } },
	] } as LiveGuide;
	await setup({ guide, numbering: () => ({ numbers: [1, 1, 2], total: 2 }) });
	await onStep("list");
	expect(card()!.querySelector("[data-guide-count]")?.textContent).toBe("Step 1 of 2");
	// Nothing of this run stands before it: no way back is offered.
	expect(within(card()!).queryByRole("button", { name: "Back" })).toBeNull();
	await press("Next");
	const away = await waitFor(() => {
		const element = document.querySelector<HTMLElement>('[data-guide-card="away"]');
		expect(element).not.toBeNull();
		return element!;
	}, { timeout: 3000 });
	await userEvent.click(within(away).getByRole("button", { name: "Back to step 1" }));
	await onStep("list");
});

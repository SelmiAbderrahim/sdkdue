// Add and edit listing: the real dialog, form validation and draft guard; the portfolio hooks are faked.
import { FORM_FACTORS } from "@sdkdue/db/listing-constants";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { reactI18nextMock } from "@/test/i18n-mock";
import type { ListingDetail } from "@/types/portfolio";

import { draftFromListing, ListingFormDialog, listingInput, PACKAGE_NAME_PATTERN, targetInput } from "./listing-form-dialog";

const { create, update, upsert, removeTarget, toast } = vi.hoisted(() => ({
	create: vi.fn(),
	update: vi.fn(),
	upsert: vi.fn(),
	removeTarget: vi.fn(),
	toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("react-i18next", () => reactI18nextMock());
vi.mock("@/lib/toast", () => ({ toast }));
vi.mock("@/hooks/portfolio/usePortfolio", () => ({
	useDeveloperAccounts: () => ({ data: [{ developerAccountId: "a1", label: "Main account" }] }),
	useCreateListing: () => ({ mutateAsync: create, isPending: false }),
	useUpdateListing: () => ({ mutateAsync: update, isPending: false }),
	useUpsertTarget: () => ({ mutateAsync: upsert, isPending: false }),
	useRemoveTarget: () => ({ mutateAsync: removeTarget, isPending: false }),
}));

const target = (formFactor: string, targetSdk: number | null, id: string) => ({
	listingTargetId: id,
	formFactor,
	targetSdk,
	versionCode: 120,
	versionName: "1.2.0",
	bundleDate: "2026-11-02",
	source: "manual",
	sourceUpdatedAt: null,
	baselineVerifiedAt: null,
	extensions: [],
	deadline: {},
});

const listing = (over: Record<string, unknown> = {}) =>
	({
		today: "2026-12-13",
		listingId: "l1",
		packageName: "com.example.notes",
		title: "Notes",
		developerAccountId: "a1",
		developerAccount: "Main account",
		clientName: "Acme",
		ownerName: "Sam",
		ownerEmail: "sam@example.com",
		exempt: false,
		exemptReason: null,
		exemptConfirmedBy: null,
		exemptConfirmedAt: null,
		policyWarningSeen: true,
		policyWarningConfirmedBy: "sam@example.com",
		policyWarningConfirmedAt: "2026-12-01T00:00:00.000Z",
		note: null,
		archivedAt: null,
		createdAt: "2026-12-01T00:00:00.000Z",
		updatedAt: "2026-12-01T00:00:00.000Z",
		status: "due",
		reason: "below_upcoming_minimum",
		headline: {},
		targets: [target("phone_tablet", 34, "t-phone"), target("wear_os", 33, "t-wear")],
		evidence: [],
		...over,
	}) as unknown as ListingDetail;

beforeEach(() => {
	vi.clearAllMocks();
	create.mockResolvedValue({ listingId: "new-id" });
	update.mockResolvedValue({ changed: true });
	upsert.mockResolvedValue({ changed: true });
	removeTarget.mockResolvedValue({ success: true });
});

function mount(edit?: ListingDetail) {
	const onOpenChange = vi.fn();
	const onSaved = vi.fn();
	const view = render(<ListingFormDialog open onOpenChange={onOpenChange} onSaved={onSaved} listing={edit} />);
	return { user: userEvent.setup(), onOpenChange, onSaved, view };
}

const field = (label: string, scope: HTMLElement = document.body) => within(scope).getByLabelText(label);

describe("listing form helpers", () => {
	it("matches the server's package name rule", () => {
		for (const ok of ["com.example.app", "a.b", "Com.Ex_1.App2"]) expect(PACKAGE_NAME_PATTERN.test(ok), ok).toBe(true);
		for (const bad of ["com", "1com.app", "com..app", "com.1app", "com.app.", "com-app.x"]) expect(PACKAGE_NAME_PATTERN.test(bad), bad).toBe(false);
	});

	it("turns a draft into API input, empty fields clearing their value", () => {
		const draft = { ...draftFromListing(null), title: " T ", packageName: " com.a.b ", developerAccountId: "a1", exemptReason: "ignored" };
		expect(listingInput(draft)).toEqual({ title: "T", packageName: "com.a.b", clientName: null, ownerName: null, ownerEmail: null, developerAccountId: "a1", note: null, policyWarningSeen: null, exempt: false, exemptReason: null, exemptConfirmed: false });
		expect(targetInput({ formFactor: "xr", targetSdk: "35", versionCode: "", versionName: " 2.0 ", bundleDate: "" })).toEqual({ formFactor: "xr", targetSdk: 35, versionCode: null, versionName: "2.0", bundleDate: null });
	});

	it("reads a saved listing into a draft", () => {
		const draft = draftFromListing(listing({ exempt: true, exemptReason: "Private", exemptConfirmedAt: "2026-12-01", policyWarningSeen: false }));
		expect(draft).toMatchObject({ exempt: true, exemptReason: "Private", exemptConfirmed: true, policyWarningSeen: "no", developerAccountId: "a1" });
		expect(draft.targets.map((entry) => [entry.formFactor, entry.targetSdk])).toEqual([["phone_tablet", "34"], ["wear_os", "33"]]);
		expect(draftFromListing(listing({ policyWarningSeen: null })).policyWarningSeen).toBe("unanswered");
	});
});

describe("ListingFormDialog: add", () => {
	it("renders nothing while closed", () => {
		render(<ListingFormDialog open={false} onOpenChange={vi.fn()} />);
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});

	it("marks the Play Console warning optional and says an empty target API shows as Unverified", () => {
		mount();
		const dialog = screen.getByRole("dialog");
		expect(within(dialog).getByRole("combobox", { name: "form.policyWarning formValidation.optional" })).toBeInTheDocument();
		const sdk = field("form.targetSdk formValidation.optional");
		expect(sdk).not.toBeRequired();
		expect(document.getElementById(`${sdk.id}-hint`)).toHaveTextContent("form.targetSdkHint");
	});

	it("creates a listing with its form factor and reports the new id", async () => {
		const { user, onOpenChange, onSaved } = mount();
		const dialog = screen.getByRole("dialog");
		expect(within(dialog).getByRole("heading", { name: "form.addTitle" })).toBeInTheDocument();
		expect(within(dialog).getByText("form.targetsHint")).toBeInTheDocument();
		await user.type(field("form.title"), "Ledger Notes");
		await user.type(field("form.packageName"), "com.example.ledgernotes");
		await user.type(field("form.clientName formValidation.optional"), "Acme");
		await user.type(field("form.targetSdk formValidation.optional"), "34");
		await user.type(field("form.versionCode formValidation.optional"), "120");
		await user.click(within(dialog).getByRole("button", { name: "form.add" }));
		await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
		expect(create).toHaveBeenCalledWith({
			title: "Ledger Notes",
			packageName: "com.example.ledgernotes",
			clientName: "Acme",
			ownerName: null,
			ownerEmail: null,
			developerAccountId: null,
			note: null,
			policyWarningSeen: null,
			exempt: false,
			exemptReason: null,
			exemptConfirmed: false,
			targets: [{ formFactor: "phone_tablet", targetSdk: 34, versionCode: 120, versionName: null, bundleDate: null }],
		});
		expect(toast.success).toHaveBeenCalledWith("form.toast.created");
		expect(onSaved).toHaveBeenCalledWith("new-id");
		expect(onOpenChange).toHaveBeenCalledWith(false);
	});

	it("shows a summary and inline messages, focuses the first invalid field and sends nothing", async () => {
		const { user } = mount();
		await user.type(field("form.packageName"), "notapackage");
		await user.type(field("form.targetSdk formValidation.optional"), "350");
		await user.click(screen.getByRole("button", { name: "form.add" }));
		const summary = await screen.findByRole("alert");
		expect(summary).toHaveTextContent("formValidation.summary");
		expect(summary).toHaveTextContent("formValidation.required");
		expect(summary).toHaveTextContent("form.errors.packageName");
		expect(summary).toHaveTextContent("nav.fieldRange");
		expect(field("form.title")).toHaveAttribute("aria-invalid", "true");
		await waitFor(() => expect(field("form.title")).toHaveFocus());
		expect(document.getElementById("listing-package-error")).toHaveTextContent("form.errors.packageName");
		expect(field("form.packageName").getAttribute("aria-describedby")).toContain("listing-package-error");
		expect(create).not.toHaveBeenCalled();
	});

	// Part 7 (do not break): the owner address and the version code are checked before anything is sent.
	it("refuses a malformed owner email and a version code out of range, inline, and sends nothing", async () => {
		const { user } = mount();
		await user.type(field("form.title"), "QA app");
		await user.type(field("form.packageName"), "com.example.qa");
		await user.type(field("form.ownerEmail formValidation.optional"), "not-an-address");
		await user.type(field("form.versionCode formValidation.optional"), "0");
		await user.click(screen.getByRole("button", { name: "form.add" }));
		await waitFor(() => expect(field("form.ownerEmail formValidation.optional")).toHaveAttribute("aria-invalid", "true"));
		expect(field("form.versionCode formValidation.optional")).toHaveAttribute("aria-invalid", "true");
		expect(document.getElementById("listing-owner-email-error")?.textContent ?? "").not.toBe("");
		expect(create).not.toHaveBeenCalled();
		await user.clear(field("form.ownerEmail formValidation.optional"));
		await user.type(field("form.ownerEmail formValidation.optional"), "lena@example.com");
		await user.clear(field("form.versionCode formValidation.optional"));
		await user.type(field("form.versionCode formValidation.optional"), "7");
		await user.click(screen.getByRole("button", { name: "form.add" }));
		await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
	});

	it("adds and removes form factors", async () => {
		const { user } = mount();
		const dialog = screen.getByRole("dialog");
		expect(dialog.querySelectorAll("[data-form-factor]")).toHaveLength(1);
		await user.click(within(dialog).getAllByRole("button", { name: "form.addNamedFormFactor" })[0]!);
		expect([...dialog.querySelectorAll("[data-form-factor]")].map((node) => node.getAttribute("data-form-factor"))).toEqual(["phone_tablet", "wear_os"]);
		await user.click(within(dialog.querySelector('[data-form-factor="phone_tablet"]') as HTMLElement).getByRole("button", { name: "form.removeFormFactor" }));
		await user.click(within(dialog.querySelector('[data-form-factor="wear_os"]') as HTMLElement).getByRole("button", { name: "form.removeFormFactor" }));
		expect(within(dialog).getByText("form.noTargets")).toBeInTheDocument();
		await user.type(field("form.title"), "Bare");
		await user.type(field("form.packageName"), "com.example.bare");
		await user.click(screen.getByRole("button", { name: "form.add" }));
		await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({ targets: [] })));
	});

	it("needs a reason for an exemption and sends the customer's confirmation", async () => {
		const { user } = mount();
		await user.type(field("form.title"), "Field Ops");
		await user.type(field("form.packageName"), "com.example.fieldops");
		await user.click(screen.getByRole("switch", { name: "form.exempt" }));
		expect(screen.getByText("form.exemptConfirmedHint")).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "form.add" }));
		expect(await screen.findByRole("alert")).toHaveTextContent("form.errors.exemptReason");
		expect(create).not.toHaveBeenCalled();
		await user.type(field("form.exemptReason"), "Private app for staff");
		await user.click(screen.getByRole("checkbox", { name: "form.exemptConfirmed" }));
		await user.click(screen.getByRole("button", { name: "form.add" }));
		await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({ exempt: true, exemptReason: "Private app for staff", exemptConfirmed: true })));
	});

	it("maps a server field error to its field instead of a toast", async () => {
		create.mockRejectedValueOnce({ data: { validationErrors: { fieldErrors: { packageName: ["This package is already in your portfolio."] }, formErrors: [] } } });
		const { user, onOpenChange } = mount();
		await user.type(field("form.title"), "Dup");
		await user.type(field("form.packageName"), "com.example.dup");
		await user.click(screen.getByRole("button", { name: "form.add" }));
		expect(await screen.findByRole("alert")).toHaveTextContent("This package is already in your portfolio.");
		expect(document.getElementById("listing-package-error")).toHaveTextContent("This package is already in your portfolio.");
		expect(toast.error).not.toHaveBeenCalled();
		expect(onOpenChange).not.toHaveBeenCalled();
	});

	it("maps a refused future bundle date to its form factor's date field", async () => {
		create.mockRejectedValueOnce({ data: { validationErrors: { fieldErrors: { "targets.phone_tablet.bundleDate": ["This date is in the future."] }, formErrors: [] } } });
		const { user } = mount();
		await user.type(field("form.title"), "Future");
		await user.type(field("form.packageName"), "com.example.future");
		await user.click(screen.getByRole("button", { name: "form.add" }));
		expect(await screen.findByRole("alert")).toHaveTextContent("This date is in the future.");
		expect(toast.error).not.toHaveBeenCalled();
	});

	it("stops the bundle date picker at the account's today", async () => {
		const { user } = mount(listing({ today: "2026-12-13" }));
		await user.click(screen.getAllByLabelText("form.bundleDate formValidation.optional")[0]!);
		await user.clear(screen.getByLabelText("controls.typeDate"));
		await user.type(screen.getByLabelText("controls.typeDate"), "2026-12-14{Enter}");
		expect(await screen.findByText(/controls\.typedDateAfter/)).toBeInTheDocument();
	});

	it("shows other failures as a toast and keeps the draft", async () => {
		create.mockRejectedValueOnce(new Error("This list is full."));
		const { user, onOpenChange } = mount();
		await user.type(field("form.title"), "Four");
		await user.type(field("form.packageName"), "com.example.four");
		await user.click(screen.getByRole("button", { name: "form.add" }));
		await waitFor(() => expect(toast.error).toHaveBeenCalledWith("This list is full."));
		expect(field("form.title")).toHaveValue("Four");
		expect(onOpenChange).not.toHaveBeenCalled();
	});

	it("asks before discarding a changed draft and keeps it on cancel", async () => {
		const { user, onOpenChange } = mount();
		await user.type(field("form.title"), "Draft");
		await user.click(screen.getByRole("button", { name: "common:actions.cancel" }));
		const question = await screen.findByRole("alertdialog");
		expect(question).toHaveTextContent("nav.discard");
		expect(onOpenChange).not.toHaveBeenCalled();
		await user.click(within(question).getByRole("button", { name: "actions.keepEditing" }));
		expect(field("form.title")).toHaveValue("Draft");
		await user.click(screen.getByRole("button", { name: "common:actions.cancel" }));
		await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "actions.discard" }));
		await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
	});

	it("closes at once when nothing was entered", async () => {
		const { user, onOpenChange } = mount();
		await user.click(screen.getByRole("button", { name: "common:actions.cancel" }));
		expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
		expect(onOpenChange).toHaveBeenCalledWith(false);
	});
});

describe("ListingFormDialog: edit", () => {
	it("starts from the saved values with Save disabled until something changes", async () => {
		const { user } = mount(listing());
		expect(screen.getByRole("heading", { name: "form.editTitle" })).toBeInTheDocument();
		expect(field("form.title")).toHaveValue("Notes");
		expect(field("form.packageName")).toHaveValue("com.example.notes");
		const save = screen.getByRole("button", { name: "form.save" });
		expect(save).toBeDisabled();
		await user.type(field("form.title"), "!");
		expect(save).toBeEnabled();
		await user.type(field("form.title"), "{Backspace}");
		expect(save).toBeDisabled();
	});

	it("saves only what changed: listing fields, one target and a removed form factor", async () => {
		const { user, onSaved, onOpenChange } = mount(listing());
		const dialog = screen.getByRole("dialog");
		const phone = dialog.querySelector('[data-form-factor="phone_tablet"]') as HTMLElement;
		await user.clear(field("form.targetSdk formValidation.optional", phone));
		await user.type(field("form.targetSdk formValidation.optional", phone), "35");
		await user.click(within(dialog.querySelector('[data-form-factor="wear_os"]') as HTMLElement).getByRole("button", { name: "form.removeFormFactor" }));
		await user.click(screen.getByRole("button", { name: "form.save" }));
		await waitFor(() => expect(onSaved).toHaveBeenCalledWith("l1"));
		expect(update).not.toHaveBeenCalled();
		expect(upsert).toHaveBeenCalledWith({ listingId: "l1", formFactor: "phone_tablet", targetSdk: 35, versionCode: 120, versionName: "1.2.0", bundleDate: "2026-11-02" });
		expect(removeTarget).toHaveBeenCalledWith("t-wear");
		expect(toast.success).toHaveBeenCalledWith("form.toast.saved");
		expect(onOpenChange).toHaveBeenCalledWith(false);
	});

	it("keeps a removed form factor's values for Undo, in place, and sends nothing before Save", async () => {
		const { user } = mount(listing());
		const dialog = screen.getByRole("dialog");
		const wear = () => dialog.querySelector('[data-form-factor="wear_os"]') as HTMLElement | null;
		const before = (field("form.targetSdk formValidation.optional", wear()!) as HTMLInputElement).value;
		expect(before).not.toBe("");
		await user.click(within(wear()!).getByRole("button", { name: "form.removeFormFactor" }));
		expect(wear()).toBeNull();
		const row = dialog.querySelector('[data-removed-form-factor="wear_os"]') as HTMLElement;
		expect(row).toHaveTextContent("form.removedFormFactor");
		const undo = within(row).getByRole("button", { name: "form.undoRemoveFormFactor" });
		await waitFor(() => expect(undo).toHaveFocus());
		// No second way to add it while its Undo stands.
		expect(within(dialog).queryAllByRole("button", { name: "form.addNamedFormFactor" }).length).toBe(FORM_FACTORS.length - 2);
		expect(removeTarget).not.toHaveBeenCalled();
		await user.click(undo);
		expect((field("form.targetSdk formValidation.optional", wear()!) as HTMLInputElement).value).toBe(before);
		expect(dialog.querySelector("[data-removed-form-factor]")).toBeNull();
		await waitFor(() => expect(within(wear()!).getByRole("button", { name: "form.removeFormFactor" })).toHaveFocus());
		expect(screen.getByRole("button", { name: "form.save" })).toBeDisabled();
	});

	it("removes an empty form factor without an Undo row", async () => {
		const { user } = mount();
		const dialog = screen.getByRole("dialog");
		await user.click(within(dialog.querySelector('[data-form-factor="phone_tablet"]') as HTMLElement).getByRole("button", { name: "form.removeFormFactor" }));
		expect(dialog.querySelector("[data-removed-form-factor]")).toBeNull();
	});

	it("updates the listing fields, keeping a held confirmation", async () => {
		const { user } = mount(listing({ exempt: true, exemptReason: "Private", exemptConfirmedBy: "sam@example.com", exemptConfirmedAt: "2026-12-01T00:00:00.000Z" }));
		expect(screen.getByRole("checkbox", { name: "form.exemptConfirmed" })).toBeChecked();
		await user.clear(field("form.ownerEmail formValidation.optional"));
		await user.click(screen.getByRole("button", { name: "form.save" }));
		await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
		expect(update).toHaveBeenCalledWith(expect.objectContaining({ listingId: "l1", ownerEmail: null, exempt: true, exemptReason: "Private", exemptConfirmed: true, policyWarningSeen: true, developerAccountId: "a1" }));
		expect(upsert).not.toHaveBeenCalled();
		expect(removeTarget).not.toHaveBeenCalled();
	});

	it("maps a target's server error to that form factor and saves on retry", async () => {
		upsert.mockRejectedValueOnce({ data: { validationErrors: { fieldErrors: { targetSdk: ["Enter an API level from 1 to 99."] }, formErrors: [] } } });
		const { user, onSaved } = mount(listing());
		const dialog = screen.getByRole("dialog");
		const phone = dialog.querySelector('[data-form-factor="phone_tablet"]') as HTMLElement;
		await user.clear(field("form.versionName formValidation.optional", phone));
		await user.click(screen.getByRole("button", { name: "form.save" }));
		expect(await screen.findByRole("alert")).toHaveTextContent("Enter an API level from 1 to 99.");
		expect(document.getElementById("target-phone_tablet-targetSdk-error")).toHaveTextContent("Enter an API level from 1 to 99.");
		expect(onSaved).not.toHaveBeenCalled();
		await user.click(screen.getByRole("button", { name: "form.save" }));
		await waitFor(() => expect(onSaved).toHaveBeenCalledWith("l1"));
		expect(upsert).toHaveBeenCalledTimes(2);
	});
});

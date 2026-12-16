// The Evidence, Extensions, History and Reminders tabs with their hooks and service; only the tRPC transport,
// the router link, toasts and confirmations are faked.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createWrapper } from "@/test/query-wrapper";

import { ListingEvidence, parseApiLevel } from "./listing-evidence";
import { ListingExtensions, extensionRules } from "./listing-extensions";
import { ListingOverview } from "./listing-overview";
import { changedFields, ListingHistory } from "./listing-history";
import { ListingReminders } from "./listing-reminders";
import { deadlineFixture, eventFixture, evidenceFixture, extensionFixture, listingFixture, planFixture, ruleFixture, targetFixture } from "./listing-test-data";

const { trpcQuery, trpcMutation, toast, confirm, translate } = vi.hoisted(() => ({
	trpcQuery: vi.fn(),
	trpcMutation: vi.fn(),
	toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() },
	confirm: vi.fn(),
	translate: (key: string, options?: unknown) => {
		const values = options && typeof options === "object" ? Object.entries(options as Record<string, unknown>).filter(([name]) => name !== "defaultValue") : [];
		return values.length ? `${key}(${values.map(([name, value]) => `${name}=${String(value)}`).join(",")})` : key;
	},
}));

vi.mock("react-i18next", () => ({
	useTranslation: () => ({ t: translate, i18n: { language: "en", changeLanguage: vi.fn() } }),
	Trans: ({ children }: { children?: unknown }) => children ?? null,
	initReactI18next: { type: "3rdParty", init: vi.fn() },
}));
vi.mock("@/lib/api/trpc", () => ({ trpcQuery, trpcMutation }));
vi.mock("@/lib/toast", () => ({ toast }));
vi.mock("@/lib/confirmation", () => ({ requestConfirmation: confirm, requestDiscardConfirmation: vi.fn(async () => true) }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a> }));

let events: (input: { offset: number }) => Promise<unknown>;
let plan: () => Promise<unknown>;

beforeEach(() => {
	vi.clearAllMocks();
	events = async () => ({ items: [], total: 0 });
	plan = async () => planFixture();
	trpcQuery.mockImplementation(async (router: string, procedure: string, input: { offset: number }) => {
		if (router === "listing" && procedure === "events") return events(input);
		if (router === "reminderPlan") return plan();
		throw new Error(`unexpected ${router}.${procedure}`);
	});
	trpcMutation.mockResolvedValue({ success: true });
	confirm.mockResolvedValue(true);
});

function mount(node: ReactNode) {
	const { Wrapper } = createWrapper();
	const user = userEvent.setup();
	render(<Wrapper>{node}</Wrapper>);
	return user;
}

const mutations = (procedure: string) => trpcMutation.mock.calls.filter((call) => call[1] === procedure).map((call) => call[2]);

async function choose(user: ReturnType<typeof userEvent.setup>, label: string, option: string) {
	await user.click(screen.getByRole("combobox", { name: label }));
	await user.click(await screen.findByRole("option", { name: option }));
}

describe("ListingEvidence", () => {
	it("says there is no evidence yet and offers to add some", () => {
		mount(<ListingEvidence listing={listingFixture()} />);
		const empty = screen.getByText("evidence.empty").closest("[data-empty='evidence']") as HTMLElement;
		expect(empty).toHaveTextContent("evidence.emptyBody");
		expect(within(empty).getByRole("button", { name: "evidence.add" })).toBeInTheDocument();
	});

	it("lists evidence with its kind, link, note, claimed level and date", () => {
		const listing = listingFixture({
			evidence: [evidenceFixture(), evidenceFixture({ evidenceId: "ev-2", kind: "other", url: null, note: "Shipped in build 120", targetSdkClaimed: null })],
		});
		mount(<ListingEvidence listing={listing} />);
		const first = document.querySelector("[data-evidence='ev-1']") as HTMLElement;
		expect(first).toHaveTextContent("evidence.kinds.pull_request");
		const link = within(first).getByRole("link");
		expect(link).toHaveAttribute("href", "https://github.com/acme/app/pull/7");
		expect(link).toHaveAttribute("rel", "noopener noreferrer nofollow");
		expect(first).toHaveTextContent("evidence.claims(level=35)");
		expect(first).toHaveTextContent(/evidence\.recorded\(date=Dec 10, 2026/);
		const second = document.querySelector("[data-evidence='ev-2']") as HTMLElement;
		expect(second).toHaveTextContent("Shipped in build 120");
		expect(within(second).queryByRole("link")).toBeNull();
		expect(second).not.toHaveTextContent("evidence.claims");
	});

	it("never links a stored value that is not https", () => {
		mount(<ListingEvidence listing={listingFixture({ evidence: [evidenceFixture({ url: "javascript:alert(1)" })] })} />);
		// The only link is the tab's help link.
		expect(screen.queryAllByRole("link").filter((link) => !/helpTopics\./.test(link.textContent ?? ""))).toEqual([]);
		expect(screen.getByText("javascript:alert(1)")).toBeInTheDocument();
	});

	it("removes evidence after confirmation", async () => {
		const user = mount(<ListingEvidence listing={listingFixture({ evidence: [evidenceFixture()] })} />);
		await user.click(screen.getByRole("button", { name: "evidence.removeNamed(kind=evidence.kinds.pull_request)" }));
		expect(confirm).toHaveBeenCalledWith("evidence.removeBody", expect.objectContaining({ title: "evidence.removeTitle" }));
		await waitFor(() => expect(mutations("evidence.remove")).toEqual([{ evidenceId: "ev-1" }]));
		expect(toast.success).toHaveBeenCalledWith("evidence.removed");
	});

	it("keeps evidence when the removal is cancelled, and reports a failed one", async () => {
		confirm.mockResolvedValueOnce(false);
		const user = mount(<ListingEvidence listing={listingFixture({ evidence: [evidenceFixture()] })} />);
		const button = screen.getByRole("button", { name: /evidence\.removeNamed/ });
		await user.click(button);
		expect(mutations("evidence.remove")).toEqual([]);
		trpcMutation.mockRejectedValueOnce(new Error("gone already"));
		await user.click(button);
		await waitFor(() => expect(toast.error).toHaveBeenCalledWith("gone already"));
	});

	it("edits evidence in the Add form, prefilled, and saves only a change", async () => {
		const listing = listingFixture({ evidence: [evidenceFixture({ formFactor: "wear_os", targetSdkClaimed: 35 })] });
		const user = mount(<ListingEvidence listing={listing} />);
		await user.click(screen.getByRole("button", { name: "evidence.editNamed(kind=evidence.kinds.pull_request)" }));
		const dialog = await screen.findByRole("dialog", { name: "evidence.form.editTitle" });
		const stored = listing.evidence[0]!;
		expect(within(dialog).getByLabelText("evidence.form.url")).toHaveValue(stored.url);
		expect(within(dialog).getByLabelText(/evidence\.form\.targetSdk/)).toHaveValue("35");
		// The stored form factor is offered although the listing no longer has that target.
		expect(within(dialog).getByRole("combobox", { name: "evidence.form.formFactor formValidation.optional" })).toHaveTextContent("formFactor.wear_os");
		const save = within(dialog).getByRole("button", { name: "common:actions.save" });
		expect(save).toBeDisabled();
		const note = within(dialog).getByLabelText("evidence.form.note");
		await user.clear(note);
		await user.type(note, "Merged");
		await user.click(save);
		await waitFor(() => expect(mutations("evidence.update")).toEqual([{ evidenceId: "ev-1", kind: "pull_request", url: stored.url, note: "Merged", targetSdkClaimed: 35, formFactor: "wear_os" }]));
		expect(mutations("evidence.add")).toEqual([]);
		expect(toast.success).toHaveBeenCalledWith("evidence.form.saved");
		await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
	});

	it("ties new evidence to one of the listing's own form factors", async () => {
		const listing = listingFixture({ targets: [targetFixture(), targetFixture({ listingTargetId: "target-wear", formFactor: "wear_os", targetSdk: 33 })] });
		const user = mount(<ListingEvidence listing={listing} />);
		await user.click(screen.getByRole("button", { name: "evidence.add" }));
		const dialog = await screen.findByRole("dialog");
		await user.click(within(dialog).getByRole("combobox", { name: "evidence.form.formFactor formValidation.optional" }));
		expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toEqual(["evidence.form.wholeListing", "formFactor.phone_tablet", "formFactor.wear_os"]);
		await user.click(screen.getByRole("option", { name: "formFactor.wear_os" }));
		await user.type(within(dialog).getByLabelText("evidence.form.note"), "Watch build");
		await user.click(within(dialog).getByRole("button", { name: "evidence.form.submit" }));
		await waitFor(() => expect(mutations("evidence.add")).toEqual([expect.objectContaining({ formFactor: "wear_os", note: "Watch build" })]));
	});

	it("offers to raise the target an evidence states a higher level for, never by itself", async () => {
		const listing = listingFixture({
			targets: [targetFixture(), targetFixture({ listingTargetId: "target-wear", formFactor: "wear_os", targetSdk: 36 })],
			evidence: [
				evidenceFixture({ evidenceId: "ev-phone", formFactor: "phone_tablet", targetSdkClaimed: 35 }),
				evidenceFixture({ evidenceId: "ev-wear", formFactor: "wear_os", targetSdkClaimed: 35 }),
				evidenceFixture({ evidenceId: "ev-whole", formFactor: null, targetSdkClaimed: 35 }),
			],
		});
		const user = mount(<ListingEvidence listing={listing} />);
		const phone = document.querySelector("[data-evidence='ev-phone']") as HTMLElement;
		expect(phone.querySelector("[data-evidence-scope]")).toHaveTextContent("formFactor.phone_tablet");
		// Not for a level already met, and not for whole-listing evidence when the listing has two targets.
		expect(document.querySelector("[data-evidence='ev-wear'] [data-raise-target]")).toBeNull();
		expect(document.querySelector("[data-evidence='ev-whole'] [data-raise-target]")).toBeNull();
		expect(mutations("target.upsert")).toEqual([]);
		await user.click(within(phone).getByRole("button", { name: "evidence.updateTargetFor(formFactor=formFactor.phone_tablet,level=35)" }));
		await waitFor(() => expect(mutations("target.upsert")).toEqual([{ listingId: "listing-1", formFactor: "phone_tablet", targetSdk: 35 }]));
		expect(toast.success).toHaveBeenCalledWith("evidence.targetUpdated");
	});

	it("offers the raise for whole-listing evidence on a listing's only target", () => {
		mount(<ListingEvidence listing={listingFixture({ evidence: [evidenceFixture()] })} />);
		expect(document.querySelector("[data-evidence='ev-1'] [data-raise-target]")).toHaveTextContent("evidence.updateTarget(level=35)");
	});

	it("validates the new evidence: a link or a note, https only, a level in range", async () => {
		const user = mount(<ListingEvidence listing={listingFixture()} />);
		await user.click(screen.getByRole("button", { name: "evidence.add" }));
		const dialog = await screen.findByRole("dialog");
		await user.click(within(dialog).getByRole("button", { name: "evidence.form.submit" }));
		expect(await within(dialog).findByRole("alert")).toHaveTextContent("evidence.form.urlOrNote");
		await user.type(within(dialog).getByLabelText("evidence.form.url"), "http://example.com/pr");
		await user.type(within(dialog).getByLabelText("evidence.form.targetSdk formValidation.optional"), "350");
		await user.click(within(dialog).getByRole("button", { name: "evidence.form.submit" }));
		await waitFor(() => expect(within(dialog).getByRole("alert")).toHaveTextContent("evidence.form.urlInvalid"));
		expect(within(dialog).getByRole("alert")).toHaveTextContent("evidence.form.sdkInvalid(min=1,max=99)");
		// Each problem is also stated under its own field, and the Link field names that message once.
		const link = within(dialog).getByLabelText("evidence.form.url");
		expect(document.getElementById(`${link.id}-validation-message`)).toHaveTextContent("evidence.form.urlInvalid");
		expect(link.getAttribute("aria-describedby")?.split(" ").filter((id) => id.endsWith("-validation-message"))).toEqual([`${link.id}-validation-message`]);
		expect(mutations("evidence.add")).toEqual([]);
	});

	it("adds evidence with the chosen kind, link, note and level", async () => {
		const user = mount(<ListingEvidence listing={listingFixture()} />);
		await user.click(screen.getByRole("button", { name: "evidence.add" }));
		const dialog = await screen.findByRole("dialog");
		await choose(user, "evidence.form.kind", "evidence.kinds.release_note");
		await user.type(within(dialog).getByLabelText("evidence.form.url"), " https://example.com/releases/2 ");
		await user.type(within(dialog).getByLabelText("evidence.form.note"), "Raised to 35");
		await user.type(within(dialog).getByLabelText("evidence.form.targetSdk formValidation.optional"), "35");
		await user.click(within(dialog).getByRole("button", { name: "evidence.form.submit" }));
		await waitFor(() =>
			expect(mutations("evidence.add")).toEqual([{ listingId: "listing-1", kind: "release_note", url: "https://example.com/releases/2", note: "Raised to 35", targetSdkClaimed: 35, formFactor: null }]),
		);
		expect(toast.success).toHaveBeenCalledWith("evidence.form.added");
		await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
	});

	it("adds a note alone, and reports a refused write", async () => {
		trpcMutation.mockRejectedValueOnce(new Error("Evidence limit reached."));
		const user = mount(<ListingEvidence listing={listingFixture()} />);
		await user.click(screen.getByRole("button", { name: "evidence.add" }));
		const dialog = await screen.findByRole("dialog");
		await user.type(within(dialog).getByLabelText("evidence.form.note"), "Checked in Play Console");
		await user.click(within(dialog).getByRole("button", { name: "evidence.form.submit" }));
		await waitFor(() => expect(mutations("evidence.add")).toEqual([{ listingId: "listing-1", kind: "pull_request", url: null, note: "Checked in Play Console", targetSdkClaimed: null, formFactor: null }]));
		expect(toast.error).toHaveBeenCalledWith("Evidence limit reached.");
		expect(screen.getByRole("dialog")).toBeInTheDocument();
	});

	it("maps a server field error to its field", async () => {
		trpcMutation.mockRejectedValueOnce({ data: { validationErrors: { fieldErrors: { url: ["Enter an https link."] } } } });
		const user = mount(<ListingEvidence listing={listingFixture()} />);
		await user.click(screen.getByRole("button", { name: "evidence.add" }));
		const dialog = await screen.findByRole("dialog");
		await user.type(within(dialog).getByLabelText("evidence.form.url"), "https://example.com");
		await user.click(within(dialog).getByRole("button", { name: "evidence.form.submit" }));
		expect(await within(dialog).findByRole("alert")).toHaveTextContent("Enter an https link.");
		expect(toast.error).not.toHaveBeenCalled();
	});

	it("parses API levels", () => {
		expect(parseApiLevel("")).toBeNull();
		expect(parseApiLevel(" 34 ")).toBe(34);
		expect(parseApiLevel("0")).toBeUndefined();
		expect(parseApiLevel("3.5")).toBeUndefined();
		expect(parseApiLevel("1000")).toBeUndefined();
	});
});

describe("ListingExtensions", () => {
	const rules = [ruleFixture(), ruleFixture({ policyRuleId: "rule-phone-2027", cycle: "2027", state: "provisional" }), ruleFixture({ policyRuleId: "rule-tv-2026", formFactor: "android_tv" })];

	it("asks for a form factor first when the listing has none", async () => {
		const onEdit = vi.fn();
		const user = mount(<ListingExtensions listing={listingFixture({ targets: [] })} rules={rules} onEdit={onEdit} />);
		const empty = screen.getByText("extensions.noTargets").closest("[data-empty='extensions']") as HTMLElement;
		await user.click(within(empty).getByRole("button", { name: "actions.edit" }));
		expect(onEdit).toHaveBeenCalledTimes(1);
	});

	it("says when a form factor has no extension", () => {
		mount(<ListingExtensions listing={listingFixture()} rules={rules} onEdit={vi.fn()} />);
		expect(document.querySelector("[data-empty='target-extensions']")).toHaveTextContent("extensions.empty");
		expect(screen.getByText("extensions.description")).toBeInTheDocument();
	});

	it("shows each extension's state, cycle, end date and confirmation; an unconfirmed approval does not count", () => {
		const listing = listingFixture({
			targets: [
				targetFixture({
					extensions: [
						extensionFixture(),
						extensionFixture({ extensionId: "ext-2", confirmedBy: "rita@example.com", confirmedAt: "2026-12-02T09:00:00.000Z", note: "Approved by Google" }),
						extensionFixture({ extensionId: "ext-3", state: "requested", approvedUntil: null }),
						extensionFixture({ extensionId: "ext-4", approvedUntil: null }),
					],
				}),
			],
		});
		mount(<ListingExtensions listing={listing} rules={rules} onEdit={vi.fn()} />);
		const unconfirmed = document.querySelector("[data-extension='ext-1']") as HTMLElement;
		expect(unconfirmed).toHaveTextContent("deadline.rule(cycle=2026,version=1)");
		expect(unconfirmed).toHaveTextContent("extensions.states.approved");
		expect(unconfirmed).toHaveTextContent("extensions.until(date=Mar 1, 2027)");
		expect(unconfirmed.querySelector("[data-unconfirmed]")).toHaveTextContent("extensions.unconfirmedApproval");
		const confirmed = document.querySelector("[data-extension='ext-2']") as HTMLElement;
		expect(confirmed).toHaveTextContent(/extensions\.confirmedBy\(by=⁨rita@example\.com⁩/);
		expect(confirmed).toHaveTextContent("deadline.customerConfirmed");
		expect(confirmed).toHaveTextContent("Approved by Google");
		const requested = document.querySelector("[data-extension='ext-3']") as HTMLElement;
		expect(requested).toHaveTextContent("extensions.unconfirmed");
		expect(requested).toHaveTextContent("extensions.stateHelp.requested");
		expect(document.querySelector("[data-extension='ext-4']")).toHaveTextContent("extensions.noUntil");
	});

	it("requires an end date for an approval", async () => {
		const user = mount(<ListingExtensions listing={listingFixture()} rules={rules} onEdit={vi.fn()} />);
		await user.click(screen.getByRole("button", { name: "extensions.addFor(formFactor=formFactor.phone_tablet)" }));
		const dialog = await screen.findByRole("dialog");
		await choose(user, "extensions.form.state", "extensions.states.approved");
		expect(within(dialog).getByText("extensions.stateHelp.approved")).toBeInTheDocument();
		expect(within(dialog).getByText(/extensions\.form\.untilLimit\(date=May 1, 2027\)/)).toBeInTheDocument();
		await user.click(within(dialog).getByRole("button", { name: "extensions.form.submit" }));
		expect(await within(dialog).findByRole("alert")).toHaveTextContent("extensions.form.untilRequired");
		expect(mutations("extension.add")).toEqual([]);
	});

	it("marks a stored approval outside the rule's window and says what to do", () => {
		const listing = listingFixture({
			targets: [targetFixture({ extensions: [extensionFixture({ approvedUntil: "2027-05-02" }), extensionFixture({ extensionId: "ext-2", approvedUntil: "2027-02-01" }), extensionFixture({ extensionId: "ext-3", approvedUntil: "2027-05-01" })] })],
		});
		mount(<ListingExtensions listing={listing} rules={rules} onEdit={vi.fn()} />);
		expect(document.querySelector("[data-extension='ext-1'] [data-out-of-range]")).toHaveTextContent("extensions.outOfRange(from=Feb 10, 2027,until=May 1, 2027)");
		expect(document.querySelector("[data-extension='ext-2'] [data-out-of-range]")).toHaveTextContent("extensions.outOfRange");
		expect(document.querySelector("[data-extension='ext-3'] [data-out-of-range]")).toBeNull();
	});

	it("names an extension of a rule version that is no longer current by its cycle's published rule", () => {
		const listing = listingFixture({ targets: [targetFixture({ extensions: [extensionFixture({ policyRuleId: "rule-retired" })] })] });
		mount(<ListingExtensions listing={listing} rules={rules} onEdit={vi.fn()} />);
		expect(document.querySelector("[data-extension='ext-1']")).toHaveTextContent("deadline.rule(cycle=2026,version=1)");
		const orphan = listingFixture({ targets: [targetFixture({ extensions: [extensionFixture({ policyRuleId: "rule-old", cycle: "2025" })] })] });
		mount(<ListingExtensions listing={orphan} rules={rules} onEdit={vi.fn()} />);
		expect(screen.getAllByText("deadline.ruleCycle(cycle=2025)").length).toBeGreaterThan(0);
	});

	it("refuses an end date outside the rule's window in the form, and says when Google set no limit", async () => {
		const listing = listingFixture({ targets: [targetFixture({ extensions: [extensionFixture({ approvedUntil: "2027-05-02", confirmedBy: "rita@example.com", confirmedAt: "2026-12-02T09:00:00.000Z" })] })] });
		const user = mount(<ListingExtensions listing={listing} rules={rules} onEdit={vi.fn()} />);
		await user.click(screen.getByRole("button", { name: "extensions.editNamed(name=deadline.rule(cycle=2026,version=1))" }));
		const dialog = await screen.findByRole("dialog", { name: "extensions.form.editTitle" });
		await user.type(within(dialog).getByLabelText("extensions.form.note formValidation.optional"), "x");
		await user.click(within(dialog).getByRole("button", { name: "extensions.form.submit" }));
		// Stated under the date field and announced once.
		await waitFor(() => expect(dialog.querySelector("[data-inline-issue]")).toHaveTextContent(/extensions\.form\.untilOutside\(from=Feb 10, 2027,until=May 1, 2027\)/));
		expect(mutations("extension.update")).toEqual([]);
	});

	it("states that there is no extension limit when the rule has none", async () => {
		const open = [ruleFixture({ extensionUntil: null })];
		const user = mount(<ListingExtensions listing={listingFixture()} rules={open} onEdit={vi.fn()} />);
		await user.click(screen.getByRole("button", { name: /extensions\.addFor/ }));
		const dialog = await screen.findByRole("dialog");
		await choose(user, "extensions.form.state", "extensions.states.approved");
		expect(within(dialog).getByText(/extensions\.form\.noLimit/)).toBeInTheDocument();
		expect(within(dialog).queryByText(/extensions\.form\.untilLimit/)).toBeNull();
	});

	it("records a request against the governing rule by default", async () => {
		const user = mount(<ListingExtensions listing={listingFixture()} rules={rules} onEdit={vi.fn()} />);
		await user.click(screen.getByRole("button", { name: /extensions\.addFor/ }));
		const dialog = await screen.findByRole("dialog");
		expect(within(dialog).getByRole("combobox", { name: "extensions.form.rule" })).toHaveTextContent("deadline.rule(cycle=2026,version=1)");
		await user.click(within(dialog).getByRole("combobox", { name: "extensions.form.rule" }));
		expect(await screen.findAllByRole("option")).toHaveLength(1);
		await user.keyboard("{Escape}");
		await user.click(within(dialog).getByRole("checkbox", { name: "extensions.form.confirmed" }));
		await user.type(within(dialog).getByLabelText("extensions.form.note formValidation.optional"), "Case 123");
		await user.click(within(dialog).getByRole("button", { name: "extensions.form.submit" }));
		await waitFor(() =>
			expect(mutations("extension.add")).toEqual([{ listingTargetId: "target-phone", policyRuleId: "rule-phone-2026", state: "requested", approvedUntil: null, confirmed: true, note: "Case 123" }]),
		);
		expect(toast.success).toHaveBeenCalledWith("extensions.form.saved");
	});

	it("says there is nothing to extend without a published rule", async () => {
		const tv = targetFixture({ listingTargetId: "target-tv", formFactor: "android_tv", deadline: deadlineFixture({ ruleId: null }) });
		const user = mount(<ListingExtensions listing={listingFixture({ targets: [tv] })} rules={[ruleFixture()]} onEdit={vi.fn()} />);
		await user.click(screen.getByRole("button", { name: /extensions\.addFor/ }));
		const dialog = await screen.findByRole("dialog");
		expect(within(dialog).getByText("extensions.form.noRule")).toBeInTheDocument();
		expect(within(dialog).getByRole("button", { name: "extensions.form.submit" })).toBeDisabled();
	});

	it("edits an extension: Save waits for a change, then sends the confirmation", async () => {
		const listing = listingFixture({ targets: [targetFixture({ extensions: [extensionFixture()] })] });
		const user = mount(<ListingExtensions listing={listing} rules={rules} onEdit={vi.fn()} />);
		await user.click(screen.getByRole("button", { name: "extensions.editNamed(name=deadline.rule(cycle=2026,version=1))" }));
		const dialog = await screen.findByRole("dialog", { name: "extensions.form.editTitle" });
		expect(within(dialog).queryByRole("combobox", { name: "extensions.form.rule" })).toBeNull();
		const save = within(dialog).getByRole("button", { name: "extensions.form.submit" });
		expect(save).toBeDisabled();
		await user.click(within(dialog).getByRole("checkbox", { name: "extensions.form.confirmed" }));
		expect(save).toBeEnabled();
		await user.click(save);
		await waitFor(() => expect(mutations("extension.update")).toEqual([{ extensionId: "ext-1", state: "approved", approvedUntil: "2027-03-01", confirmed: true, note: null }]));
	});

	it("reports a failed save and keeps the dialog open", async () => {
		trpcMutation.mockRejectedValueOnce(new Error("Rule mismatch."));
		const user = mount(<ListingExtensions listing={listingFixture()} rules={rules} onEdit={vi.fn()} />);
		await user.click(screen.getByRole("button", { name: /extensions\.addFor/ }));
		const dialog = await screen.findByRole("dialog");
		await user.click(within(dialog).getByRole("button", { name: "extensions.form.submit" }));
		await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Rule mismatch."));
		expect(screen.getByRole("dialog")).toBeInTheDocument();
	});

	it("removes an extension after confirmation, and reports a failure", async () => {
		const listing = listingFixture({ targets: [targetFixture({ extensions: [extensionFixture()] })] });
		const user = mount(<ListingExtensions listing={listing} rules={rules} onEdit={vi.fn()} />);
		const remove = screen.getByRole("button", { name: /extensions\.removeNamed/ });
		await user.click(remove);
		await waitFor(() => expect(mutations("extension.remove")).toEqual([{ extensionId: "ext-1" }]));
		expect(toast.success).toHaveBeenCalledWith("extensions.removed");
		confirm.mockResolvedValueOnce(false);
		await user.click(remove);
		expect(mutations("extension.remove")).toHaveLength(1);
		trpcMutation.mockRejectedValueOnce(new Error("busy"));
		await user.click(remove);
		await waitFor(() => expect(toast.error).toHaveBeenCalledWith("busy"));
	});

	it("offers only published rules of the target's form factor", () => {
		expect(extensionRules(rules, targetFixture()).map((rule) => rule.policyRuleId)).toEqual(["rule-phone-2026"]);
		expect(extensionRules(undefined, targetFixture())).toEqual([]);
	});
});

describe("ListingHistory", () => {
	it("shows a skeleton, then says when nothing is recorded", async () => {
		let resolve!: (value: unknown) => void;
		events = () => new Promise((done) => { resolve = done; });
		mount(<ListingHistory listingId="listing-1" page={1} onPageChange={vi.fn()} />);
		expect(screen.getByRole("status")).toHaveAttribute("data-loading", "history");
		resolve({ items: [], total: 0 });
		expect(await screen.findByText("history.empty")).toBeInTheDocument();
	});

	it("shows an error with retry", async () => {
		let failing = true;
		events = async () => {
			if (failing) throw new Error("down");
			return { items: [eventFixture()], total: 1 };
		};
		const user = mount(<ListingHistory listingId="listing-1" page={1} onPageChange={vi.fn()} />);
		expect(await screen.findByRole("alert")).toHaveTextContent("history.loadError");
		failing = false;
		await user.click(screen.getByRole("button", { name: "common:actions.retry" }));
		expect(await screen.findByText("history.types.target_updated")).toBeInTheDocument();
	});

	it("words each change: what, who, when, and the values before and after", async () => {
		events = async () => ({
			items: [
				eventFixture(),
				eventFixture({ eventId: "event-2", type: "extension_added", actor: "user", before: null, after: { formFactor: "phone_tablet", policyRuleId: "rule-phone-2026", state: "approved", approvedUntil: "2027-03-01", confirmedAt: "2026-12-02T09:00:00.000Z", confirmedBy: "rita@example.com" } }),
				eventFixture({ eventId: "event-3", type: "evidence_removed", actor: "csv", before: { kind: "build", url: "https://example.com/b", targetSdkClaimed: 35 }, after: null }),
				eventFixture({ eventId: "event-4", type: "listing_updated", actor: "superadmin", before: { exempt: false, ownerEmail: null, versionCode: 7, mystery: { a: 1 } }, after: { exempt: true, ownerEmail: "o@example.com", versionCode: 8, mystery: "x" } }),
				eventFixture({ eventId: "event-5", type: "target_added", before: null, after: { formFactor: "wear_os", source: "csv", bundleDate: "2026-10-01" } }),
				eventFixture({ eventId: "event-6", type: "listing_updated", actor: "user", before: { developerAccountId: "acc-gone", policyRuleId: "rule-gone" }, after: { developerAccountId: "acc-main", policyRuleId: null } }),
			],
			total: 6,
			names: { rules: { "rule-phone-2026": { cycle: "2026", version: 2 } }, developerAccounts: { "acc-main": "Main account" } },
		});
		mount(<ListingHistory listingId="listing-1" page={1} onPageChange={vi.fn()} />);
		const updated = (await screen.findByText("history.types.target_updated")).closest("li")!;
		expect(updated).toHaveTextContent("history.by(actor=history.actors.api_key)");
		expect(updated).toHaveTextContent("formFactor.phone_tablet");
		expect(updated).toHaveTextContent("Dec 10, 2026");
		const sdk = updated.querySelector("[data-field='targetSdk']")!;
		expect(sdk).toHaveTextContent("history.fields.targetSdk");
		expect(sdk.querySelector("[data-before]")).toHaveTextContent("value.api(level=33)");
		expect(sdk.querySelector("[data-after]")).toHaveTextContent("value.api(level=34)");
		expect(sdk).toHaveTextContent("history.to");

		const added = document.querySelector("[data-event='event-2']")!;
		// The rule is named as everywhere else, never "Set".
		expect(added.querySelector("[data-field='policyRuleId'] [data-after]")).toHaveTextContent("deadline.rule(cycle=2026,version=2)");
		expect(added.querySelector("[data-field='state'] [data-after]")).toHaveTextContent("extensions.states.approved");
		expect(added.querySelector("[data-field='approvedUntil'] [data-after]")).toHaveTextContent("Mar 1, 2027");
		expect(added.querySelector("[data-field='confirmedAt'] [data-after]")).toHaveTextContent("Dec 2, 2026");
		expect(added.querySelector("[data-field='confirmedBy'] [data-before]")).toBeNull();
		expect(added.querySelector("[data-field='formFactor']")).toBeNull();

		const removed = document.querySelector("[data-event='event-3']")!;
		expect(removed).toHaveTextContent("history.by(actor=history.actors.csv)");
		expect(removed.querySelector("[data-field='kind'] [data-before]")).toHaveTextContent("evidence.kinds.build");
		expect(removed.querySelector("[data-field='url'] [data-after]")).toBeNull();

		const listing = document.querySelector("[data-event='event-4']")!;
		expect(listing.querySelector("[data-field='exempt'] [data-before]")).toHaveTextContent("value.no");
		expect(listing.querySelector("[data-field='exempt'] [data-after]")).toHaveTextContent("value.yes");
		expect(listing.querySelector("[data-field='ownerEmail'] [data-before]")).toHaveTextContent("value.none");
		expect(listing.querySelector("[data-field='versionCode'] [data-after]")).toHaveTextContent("8");
		expect(listing.querySelector("[data-field='mystery']")).toHaveTextContent("mystery");
		expect(listing.querySelector("[data-field='mystery'] [data-before]")).toHaveTextContent("value.set");

		const account = document.querySelector("[data-event='event-6']")!;
		expect(account.querySelector("[data-field='developerAccountId'] [data-after]")).toHaveTextContent("Main account");
		// Ids that no longer resolve show "—".
		expect(account.querySelector("[data-field='developerAccountId'] [data-before]")).toHaveTextContent("value.none");
		expect(account.querySelector("[data-field='policyRuleId'] [data-before]")).toHaveTextContent("value.none");
		expect(account).not.toHaveTextContent("value.set");

		const target = document.querySelector("[data-event='event-5']")!;
		expect(target).toHaveTextContent("formFactor.wear_os");
		expect(target.querySelector("[data-field='source'] [data-after]")).toHaveTextContent("sources.csv");
		expect(target.querySelector("[data-field='bundleDate'] [data-after]")).toHaveTextContent("Oct 1, 2026");
		expect(screen.getByText("history.range(from=1,to=6,total=6)")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /history\.older/ })).toBeNull();
	});

	it("pages through the trail with the page in the URL", async () => {
		events = async ({ offset }) => ({ items: [eventFixture({ eventId: `event-${offset}` })], total: 60 });
		const onPageChange = vi.fn();
		const user = mount(<ListingHistory listingId="listing-1" page={2} onPageChange={onPageChange} />);
		expect(await screen.findByText("history.page(page=2,pages=3)")).toBeInTheDocument();
		expect(trpcQuery).toHaveBeenCalledWith("listing", "events", { listingId: "listing-1", limit: 25, offset: 25 });
		expect(screen.getByText("history.range(from=26,to=26,total=60)")).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "history.older" }));
		expect(onPageChange).toHaveBeenLastCalledWith(3);
		await user.click(screen.getByRole("button", { name: "history.newer" }));
		expect(onPageChange).toHaveBeenLastCalledWith(1);
	});

	it("disables paging at both ends", async () => {
		events = async () => ({ items: [eventFixture()], total: 30 });
		mount(<ListingHistory listingId="listing-1" page={1} onPageChange={vi.fn()} />);
		expect(await screen.findByRole("button", { name: "history.newer" })).toBeDisabled();
		expect(screen.getByRole("button", { name: "history.older" })).toBeEnabled();
	});

	it("offers the newest page when the URL page is past the end", async () => {
		events = async () => ({ items: [], total: 3 });
		const onPageChange = vi.fn();
		const user = mount(<ListingHistory listingId="listing-1" page={9} onPageChange={onPageChange} />);
		await user.click(await screen.findByRole("button", { name: "history.firstPage" }));
		expect(onPageChange).toHaveBeenCalledWith(1);
	});

	it("orders changed fields and treats the form factor as context", () => {
		expect(changedFields({ formFactor: "xr", note: "a", targetSdk: 1 }, { zed: 1, title: "b" })).toEqual(["title", "note", "targetSdk", "zed"]);
		expect(changedFields(null, null)).toEqual([]);
	});
});

describe("ListingReminders", () => {
	const schedule = (overrides: Record<string, unknown> = {}) => ({
		listingTargetId: "target-1",
		formFactor: "phone_tablet",
		governingDate: "2027-02-10",
		days: 60,
		kind: "rule",
		rule: { cycle: "2026", version: 1 },
		overdue: null,
		stages: [
			{ stageDays: 90, date: "2026-11-12", state: "skipped" },
			{ stageDays: 60, date: "2026-12-12", state: "sent" },
			{ stageDays: 30, date: "2027-01-11", state: "upcoming" },
			{ stageDays: 0, date: "2027-02-10", state: "upcoming" },
		],
		...overrides,
	});
	const remindersFixture = (overrides: Record<string, unknown> = {}) => ({
		today: "2026-12-12",
		plan: planFixture(),
		schedules: [schedule()],
		log: [
			{ reminderLogId: "log-1", formFactor: "phone_tablet", stageDays: 60, governingDate: "2027-02-10", rule: { cycle: "2026", version: 1 }, destination: { kind: "account", name: null, type: null }, status: "sent", ownerStatus: null, retrying: false, error: null, sentAt: "2026-12-12T09:05:00.000Z", at: "2026-12-12T09:05:00.000Z" },
			{ reminderLogId: "log-2", formFactor: "phone_tablet", stageDays: 60, governingDate: "2027-02-10", rule: { cycle: "2026", version: 1 }, destination: { kind: "channel", name: "Ops Slack", type: "slack" }, status: "failed", ownerStatus: null, retrying: true, error: "unreachable", sentAt: null, at: "2026-12-12T09:05:00.000Z" },
		],
		...overrides,
	});
	let reminders: () => Promise<unknown>;
	beforeEach(() => {
		reminders = async () => remindersFixture();
		trpcQuery.mockImplementation(async (router: string, procedure: string) => {
			if (router === "listing" && procedure === "reminders") return reminders();
			throw new Error(`unexpected ${router}.${procedure}`);
		});
	});

	it("shows a skeleton, then an error with retry", async () => {
		let failing = true;
		let resolve!: () => void;
		reminders = () => new Promise((done, fail) => { resolve = () => (failing ? fail(new Error("down")) : done(remindersFixture())); });
		const user = mount(<ListingReminders listing={listingFixture()} />);
		expect(screen.getByRole("status")).toHaveAttribute("data-loading", "reminders");
		resolve();
		expect(await screen.findByRole("alert")).toHaveTextContent("reminders.loadError");
		failing = false;
		reminders = async () => remindersFixture();
		await user.click(screen.getByRole("button", { name: "common:actions.retry" }));
		expect(await screen.findByRole("region", { name: "reminders.tableLabel" })).toBeInTheDocument();
	});

	it("shows each stage as sent, skipped or upcoming, and the log", async () => {
		mount(<ListingReminders listing={listingFixture({ today: "2026-12-12" })} />);
		const table = within(await screen.findByRole("region", { name: "reminders.tableLabel" })).getByRole("table");
		const rows = within(table).getAllByRole("row").slice(1);
		expect(rows.map((row) => row.getAttribute("data-state"))).toEqual(["skipped", "sent", "upcoming", "upcoming"]);
		expect(rows[0]).toHaveTextContent("reminders.stageDays(count=90)");
		expect(rows[0]).toHaveTextContent("Nov 12, 2026");
		expect(rows[1]).toHaveTextContent("reminders.states.sent");
		expect(rows[3]).toHaveTextContent("reminders.dayZero");
		expect(document.querySelector("[data-based-on]")).toHaveTextContent("reminders.basedOn(date=Feb 10, 2027,rule=deadline.rule(cycle=2026,version=1),formFactor=formFactor.phone_tablet)");
		const log = within(screen.getByRole("region", { name: "reminders.log.label" })).getByRole("table");
		const entries = within(log).getAllByRole("row").slice(1);
		expect(entries[0]).toHaveTextContent("reminders.log.account");
		expect(entries[0]).toHaveTextContent("reminders.log.states.sent");
		expect(entries[1]).toHaveTextContent("Ops Slack");
		expect(entries[1]).toHaveTextContent("reminders.log.retrying");
		expect(screen.getByRole("link", { name: "reminders.settingsLink" })).toHaveAttribute("href", "/dashboard/settings/reminders");
		expect(document.querySelector("[data-owner-email]")).toHaveTextContent("reminders.ownerOff");
		expect(document.querySelector("[data-plan-off]")).toBeNull();
	});

	it("says when reminders are off, when no date governs the listing, and who the plan emails", async () => {
		reminders = async () => remindersFixture({ plan: planFixture({ enabled: false, includeOwnerEmail: true }), schedules: [], log: [] });
		mount(<ListingReminders listing={listingFixture()} />);
		expect(await screen.findByText("reminders.off")).toBeInTheDocument();
		expect(document.querySelector("[data-no-date]")).toHaveTextContent("reminders.noDate");
		expect(document.querySelector("[data-log-empty]")).toHaveTextContent("reminders.log.empty");
		expect(screen.queryByRole("table")).toBeNull();
		expect(document.querySelector("[data-owner-email]")).toHaveTextContent(/reminders\.ownerOn\(email=⁨rita@example\.com⁩\)/);
	});

	it("shows an overdue target's reminders after the date, and names after-date stages in the log", async () => {
		reminders = async () =>
			remindersFixture({
				schedules: [schedule({ governingDate: "2026-11-01", days: -41, kind: "overdue", stages: [], overdue: { every: 7, next: "2026-12-13", until: "2027-11-01", lastSent: "2026-12-06T09:05:00.000Z" } })],
				log: [{ reminderLogId: "log-3", formFactor: "phone_tablet", stageDays: -35, governingDate: "2026-11-01", rule: { cycle: "2026", version: 1 }, destination: { kind: "account", name: null, type: null }, status: "sent", ownerStatus: null, retrying: false, error: null, sentAt: "2026-12-06T09:05:00.000Z", at: "2026-12-06T09:05:00.000Z" }],
			});
		mount(<ListingReminders listing={listingFixture()} />);
		const overdue = await waitFor(() => {
			const found = document.querySelector<HTMLElement>("[data-overdue-schedule]");
			if (!found) throw new Error("not rendered yet");
			return found;
		});
		expect(overdue).toHaveTextContent("reminders.overdue.everyDays(count=7)");
		expect(overdue.querySelector("[data-overdue-next]")).toHaveTextContent("Dec 13, 2026");
		expect(overdue).toHaveTextContent("Nov 1, 2027");
		expect(document.querySelector("[data-based-on]")).toHaveTextContent("reminders.basedOnOverdue");
		expect(screen.queryByRole("region", { name: "reminders.tableLabel" })).toBeNull();
		const log = within(screen.getByRole("region", { name: "reminders.log.label" })).getByRole("table");
		expect(within(log).getAllByRole("row")[1]).toHaveTextContent("reminders.stageAfter(count=35)");
	});

	it("says when after-date reminders are off", async () => {
		reminders = async () => remindersFixture({ schedules: [schedule({ days: -3, kind: "overdue", stages: [], overdue: { every: 0, next: null, until: "2027-11-01", lastSent: null } })] });
		mount(<ListingReminders listing={listingFixture()} />);
		const overdue = await waitFor(() => {
			const found = document.querySelector<HTMLElement>("[data-overdue-schedule]");
			if (!found) throw new Error("not rendered yet");
			return found;
		});
		expect(overdue).toHaveTextContent("reminders.overdue.off");
		expect(overdue.querySelector("[data-overdue-next]")).toHaveTextContent("—");
	});

	it("says when the plan emails owners but the listing has no owner email", async () => {
		reminders = async () => remindersFixture({ plan: planFixture({ includeOwnerEmail: true }) });
		mount(<ListingReminders listing={listingFixture({ ownerEmail: null })} />);
		expect(await screen.findByText("reminders.ownerMissing")).toBeInTheDocument();
	});
});

// The extension advice follows the rule's own window; dates come from the fixture rule
// (`extensionUntil` 2027-05-01): the day before, the day of and the day after.
describe("extension window advice", () => {
	const rule = ruleFixture();
	const end = rule.extensionUntil!;
	const overdueTarget = () => targetFixture({ deadline: deadlineFixture({ status: "overdue", reason: "below_existing_minimum", governingDate: rule.effectiveDate, days: -10 }) });

	it.each([
		["2027-04-30", "deadline.nextStepOverdue.open"],
		[end, "deadline.nextStepOverdue.closed(date=May 1, 2027)"],
		["2027-05-02", "deadline.nextStepOverdue.closed(date=May 1, 2027)"],
	])("the Overview on %s says %s", (today, advice) => {
		mount(<ListingOverview listing={listingFixture({ today, targets: [overdueTarget()] })} rules={[rule]} onEdit={vi.fn()} />);
		expect(document.querySelector("[data-target='phone_tablet']")).toHaveTextContent(advice);
	});

	it("makes no extension offer while the rules are loading", () => {
		mount(<ListingOverview listing={listingFixture({ today: "2027-04-30", targets: [overdueTarget()] })} rules={undefined} onEdit={vi.fn()} />);
		const block = document.querySelector("[data-target='phone_tablet']")!;
		expect(block).toHaveTextContent("deadline.nextStep.overdue");
		expect(block).not.toHaveTextContent("nextStepOverdue");
	});

	it.each([
		["2027-04-30", false],
		[end, true],
		["2027-05-02", true],
	])("the extension form on %s says the window has ended: %s; every state can still be saved", async (today, closed) => {
		const user = mount(<ListingExtensions listing={listingFixture({ today })} rules={[rule]} onEdit={vi.fn()} />);
		await user.click(screen.getByRole("button", { name: /extensions\.addFor/ }));
		const dialog = await screen.findByRole("dialog");
		const note = dialog.querySelector("[data-window-closed]");
		if (closed) expect(note).toHaveTextContent("extensions.form.windowClosed(date=May 1, 2027)");
		else expect(note).toBeNull();
		expect(note?.getAttribute("role") ?? null).toBeNull();
		expect(within(dialog).getByRole("button", { name: "extensions.form.submit" })).toBeEnabled();
	});
});

// The advice follows the reason, and an unneeded extension is named as such.
describe("unverified advice", () => {
	it.each(["target_unknown", "exemption_unconfirmed", "extension_unconfirmed", "extension_out_of_range", "no_rule"] as const)("the Overview advice for %s matches the reason", (reason) => {
		const target = targetFixture({ deadline: deadlineFixture({ status: "unverified", reason, governingDate: null, days: null }) });
		mount(<ListingOverview listing={listingFixture({ targets: [target] })} rules={[ruleFixture()]} onEdit={vi.fn()} />);
		expect(document.querySelector("[data-target='phone_tablet']")).toHaveTextContent(`deadline.nextStepUnverified.${reason}`);
	});

	it("says on the Extensions tab that a target meeting every published rule does not need its extension", () => {
		const underlying = { ...deadlineFixture({ status: "compliant", reason: "meets_all_rules", governingDate: null, days: null }) };
		const target = targetFixture({ targetSdk: 36, extensions: [extensionFixture({ approvedUntil: "2099-01-01" })], deadline: deadlineFixture({ status: "unverified", reason: "extension_out_of_range", governingDate: null, days: null, underlying } as never) });
		mount(<ListingExtensions listing={listingFixture({ targets: [target] })} rules={[ruleFixture()]} onEdit={vi.fn()} />);
		expect(document.querySelector("[data-extension-not-needed]")).toHaveTextContent("extensions.notNeeded");
	});

	it("does not say so when the claim hides a real deadline", () => {
		const underlying = { ...deadlineFixture({ status: "overdue", reason: "below_existing_minimum" }) };
		const target = targetFixture({ extensions: [extensionFixture()], deadline: deadlineFixture({ status: "unverified", reason: "extension_unconfirmed", governingDate: null, days: null, underlying } as never) });
		mount(<ListingExtensions listing={listingFixture({ targets: [target] })} rules={[ruleFixture()]} onEdit={vi.fn()} />);
		expect(document.querySelector("[data-extension-not-needed]")).toBeNull();
	});
});

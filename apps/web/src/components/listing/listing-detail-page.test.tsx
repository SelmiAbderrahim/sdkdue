// The listing detail page with its hooks and service; only the tRPC transport, the router link, toasts,
// confirmations and the (separately owned) listing form dialog are faked.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HelmetProvider } from "react-helmet-async";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createWrapper } from "@/test/query-wrapper";
import type { ListingDetail } from "@/types/portfolio";

import { isMissingListing, ListingDetailPage, type ListingDetailPageProps } from "./listing-detail-page";
import { extensionFixture, listingFixture, planFixture, ruleFixture, targetFixture, deadlineFixture } from "./listing-test-data";

const { trpcQuery, trpcMutation, toast, confirm, translate } = vi.hoisted(() => ({
	trpcQuery: vi.fn(),
	trpcMutation: vi.fn(),
	toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() },
	confirm: vi.fn(),
	// The key, plus its options, so assertions see which values reached each sentence.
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
vi.mock("@tanstack/react-router", () => ({ Link: ({ to, children, className }: { to: string; children: React.ReactNode; className?: string }) => <a href={to} className={className}>{children}</a> }));
vi.mock("@/components/portfolio/listing-form-dialog", () => ({
	ListingFormDialog: ({ open, listing }: { open: boolean; listing?: ListingDetail | null }) => (open ? <div role="dialog" aria-label="listing form">{listing?.title}</div> : null),
}));

let detail: () => Promise<ListingDetail>;

beforeEach(() => {
	vi.clearAllMocks();
	detail = async () => listingFixture();
	trpcQuery.mockImplementation(async (router: string, procedure: string) => {
		if (router === "listing" && procedure === "one") return detail();
		if (router === "listing" && procedure === "events") return { items: [], total: 0 };
		if (router === "policy") return [ruleFixture()];
		if (router === "reminderPlan") return planFixture();
		throw new Error(`unexpected ${router}.${procedure}`);
	});
	trpcMutation.mockResolvedValue({ success: true });
	confirm.mockResolvedValue(true);
});

function mount(props: Partial<ListingDetailPageProps> = {}) {
	const onSearchChange = vi.fn();
	const onRemoved = vi.fn();
	const { Wrapper } = createWrapper();
	const user = userEvent.setup();
	const view = render(
		<HelmetProvider>
			<Wrapper>
				<ListingDetailPage listingId="listing-1" tab="overview" page={1} onSearchChange={onSearchChange} onRemoved={onRemoved} {...props} />
			</Wrapper>
		</HelmetProvider>,
	);
	return { user, onSearchChange, onRemoved, ...view };
}

const mutations = (procedure: string) => trpcMutation.mock.calls.filter((call) => call[1] === procedure).map((call) => call[2]);

describe("ListingDetailPage states", () => {
	it("shows a skeleton while the listing loads", () => {
		detail = () => new Promise(() => {});
		mount();
		expect(screen.getByRole("status")).toHaveAttribute("data-loading", "listing");
		expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
	});

	it("shows the shared not-found page for a missing or foreign listing", async () => {
		detail = async () => { throw Object.assign(new Error("gone"), { data: { code: "NOT_FOUND" } }); };
		mount();
		expect(await screen.findByRole("heading", { level: 1, name: "notFound.title" })).toBeInTheDocument();
		expect(screen.getByText("notFound.description")).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "notFound.dashboard" })).toHaveAttribute("href", "/dashboard");
	});

	it("treats NOT_FOUND and BAD_REQUEST as a missing listing", () => {
		expect(isMissingListing({ data: { code: "NOT_FOUND" } })).toBe(true);
		expect(isMissingListing({ data: { code: "BAD_REQUEST" } })).toBe(true);
		expect(isMissingListing({ data: { code: "INTERNAL_SERVER_ERROR" } })).toBe(false);
		expect(isMissingListing(null)).toBe(false);
	});

	it("shows an error with retry, and retrying loads the listing", async () => {
		let failing = true;
		detail = async () => {
			if (failing) throw new Error("Could not reach SDKDue.");
			return listingFixture();
		};
		const { user } = mount();
		expect(await screen.findByRole("alert")).toHaveTextContent("Could not reach SDKDue.");
		expect(screen.getByRole("link", { name: "back" })).toHaveAttribute("href", "/dashboard");
		failing = false;
		await user.click(screen.getByRole("button", { name: "common:actions.retry" }));
		expect(await screen.findByRole("heading", { level: 1, name: "Acme App" })).toBeInTheDocument();
	});
});

describe("ListingDetailPage header", () => {
	it("names the listing, its package, client, owner, developer account and headline status", async () => {
		mount();
		const heading = await screen.findByRole("heading", { level: 1, name: "Acme App" });
		const header = heading.closest("header")!;
		expect(within(header).getByText("com.acme.app")).toBeInTheDocument();
		expect(within(header).getByText("Acme")).toBeInTheDocument();
		expect(within(header).getByText("Rita")).toBeInTheDocument();
		expect(within(header).getByText("Acme Ltd")).toBeInTheDocument();
		expect(header.querySelector("[data-status='due']")).not.toBeNull();
		const headline = header.querySelector("[data-headline]")!;
		expect(headline).toHaveTextContent("header.headlineFrom(formFactor=formFactor.phone_tablet)");
		expect(headline).toHaveTextContent("deadline.reason.below_upcoming_minimum");
		expect(headline).toHaveTextContent("deadline.rule(cycle=2026,version=1)");
		expect(screen.getByRole("link", { name: "back" })).toHaveAttribute("href", "/dashboard");
		// "Listing — Tab", the default tab included.
		expect(document.title).toBe("Acme App — tabs.overview | SDKDue");
	});

	it("shows 'not set' for missing client, owner and developer account", async () => {
		detail = async () => listingFixture({ clientName: null, ownerName: null, developerAccount: null });
		mount();
		const header = (await screen.findByRole("heading", { level: 1 })).closest("header")!;
		expect(within(header).getAllByText("value.none")).toHaveLength(3);
	});

	it("opens the listing form dialog with the listing", async () => {
		const { user } = mount();
		await user.click(await screen.findByRole("button", { name: "actions.edit" }));
		expect(screen.getByRole("dialog", { name: "listing form" })).toHaveTextContent("Acme App");
	});

	it("archives the listing", async () => {
		const { user } = mount();
		await user.click(await screen.findByRole("button", { name: "actions.archive" }));
		await waitFor(() => expect(mutations("archive")).toEqual([{ listingId: "listing-1" }]));
		expect(toast.success).toHaveBeenCalledWith("archive.done", { action: { label: "common:actions.undo", onClick: expect.any(Function) } });
		// Undo restores it.
		(toast.success.mock.calls[0]![1] as { action: { onClick: () => void } }).action.onClick();
		await waitFor(() => expect(mutations("restore")).toEqual([{ listingId: "listing-1" }]));
		await waitFor(() => expect(toast.success).toHaveBeenCalledWith("restore.done"));
	});

	it("reports a failed archive", async () => {
		trpcMutation.mockRejectedValueOnce(new Error("nope"));
		const { user } = mount();
		await user.click(await screen.findByRole("button", { name: "actions.archive" }));
		await waitFor(() => expect(toast.error).toHaveBeenCalledWith("nope"));
	});

	it("shows the archived banner with Restore, and no Archive action", async () => {
		detail = async () => listingFixture({ archivedAt: "2026-12-11T10:00:00.000Z" });
		const { user } = mount();
		const banner = (await screen.findByText(/^archived\.title/)).closest("[data-archived]")!;
		expect(banner).toHaveTextContent("archived.body");
		expect(screen.queryByRole("button", { name: "actions.archive" })).not.toBeInTheDocument();
		await user.click(within(banner as HTMLElement).getByRole("button", { name: "actions.restore" }));
		await waitFor(() => expect(mutations("restore")).toEqual([{ listingId: "listing-1" }]));
		expect(toast.success).toHaveBeenCalledWith("restore.done", { action: { label: "common:actions.undo", onClick: expect.any(Function) } });
		(toast.success.mock.calls.find(([message]) => message === "restore.done")![1] as { action: { onClick: () => void } }).action.onClick();
		await waitFor(() => expect(mutations("archive")).toEqual([{ listingId: "listing-1" }]));
	});

	it("reports a failed restore", async () => {
		detail = async () => listingFixture({ archivedAt: "2026-12-11T10:00:00.000Z" });
		trpcMutation.mockRejectedValueOnce(new Error("later"));
		const { user } = mount();
		await user.click(await screen.findByRole("button", { name: "actions.restore" }));
		await waitFor(() => expect(toast.error).toHaveBeenCalledWith("later"));
	});

	it("removes the listing from its own window and leaves for the portfolio", async () => {
		const { user, onRemoved } = mount();
		await user.click(await screen.findByRole("button", { name: "actions.remove" }));
		const dialog = await screen.findByRole("alertdialog");
		// The window names the listing: its title, and the package left to right.
		const title = within(dialog).getByRole("heading");
		expect(within(title).getByText("Acme App").closest("strong")).not.toBeNull();
		expect(within(title).getByText("com.acme.app")).toHaveAttribute("dir", "ltr");
		expect(within(dialog).getByText("remove.body")).toBeInTheDocument();
		expect(within(dialog).getByRole("button", { name: "common:actions.cancel" })).toHaveFocus();
		await user.click(within(dialog).getByRole("button", { name: "remove.action" }));
		await waitFor(() => expect(mutations("remove")).toEqual([{ listingId: "listing-1" }]));
		expect(toast.success).toHaveBeenCalledWith("remove.done");
		expect(onRemoved).toHaveBeenCalledTimes(1);
	});

	it("archives instead from the remove window, with Undo", async () => {
		const { user, onRemoved } = mount();
		await user.click(await screen.findByRole("button", { name: "actions.remove" }));
		const dialog = await screen.findByRole("alertdialog");
		expect(within(dialog).getByText("remove.archiveHint")).toBeInTheDocument();
		await user.click(within(dialog).getByRole("button", { name: "remove.archiveInstead" }));
		await waitFor(() => expect(mutations("archive")).toEqual([{ listingId: "listing-1" }]));
		expect(mutations("remove")).toEqual([]);
		expect(toast.success).toHaveBeenCalledWith("archive.done", { action: expect.objectContaining({ label: "common:actions.undo" }) });
		await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
		expect(onRemoved).not.toHaveBeenCalled();
	});

	it("offers no Archive instead for an archived listing", async () => {
		detail = async () => listingFixture({ archivedAt: "2026-12-11T10:00:00.000Z" });
		const { user } = mount();
		await user.click(await screen.findByRole("button", { name: "actions.remove" }));
		const dialog = await screen.findByRole("alertdialog");
		expect(within(dialog).queryByRole("button", { name: "remove.archiveInstead" })).not.toBeInTheDocument();
	});

	it("keeps the listing when the removal is cancelled or fails", async () => {
		const { user, onRemoved } = mount();
		await user.click(await screen.findByRole("button", { name: "actions.remove" }));
		await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "common:actions.cancel" }));
		expect(mutations("remove")).toEqual([]);
		trpcMutation.mockRejectedValueOnce(new Error("locked"));
		await user.click(screen.getByRole("button", { name: "actions.remove" }));
		await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "remove.action" }));
		await waitFor(() => expect(toast.error).toHaveBeenCalledWith("locked"));
		expect(screen.getByRole("alertdialog")).toBeInTheDocument();
		expect(onRemoved).not.toHaveBeenCalled();
	});
});

describe("ListingDetailPage tabs", () => {
	it("opens the tab from the URL and reports tab changes with defaults left out", async () => {
		const { user, onSearchChange } = mount({ tab: "evidence" });
		expect(await screen.findByRole("tab", { name: "tabs.evidence" })).toHaveAttribute("aria-selected", "true");
		expect(screen.getByRole("heading", { name: "evidence.title" })).toBeInTheDocument();
		await user.click(screen.getByRole("tab", { name: "tabs.history" }));
		expect(onSearchChange).toHaveBeenLastCalledWith({ tab: "history", page: undefined });
		await user.click(screen.getByRole("tab", { name: "tabs.overview" }));
		expect(onSearchChange).toHaveBeenLastCalledWith({ tab: undefined, page: undefined });
	});

	it("passes the history page from the URL to the events query", async () => {
		mount({ tab: "history", page: 3 });
		await waitFor(() => expect(trpcQuery).toHaveBeenCalledWith("listing", "events", { listingId: "listing-1", limit: 25, offset: 50 }));
	});

	it.each([
		["extensions", "extensions.title"],
		["reminders", "reminders.title"],
	] as const)("renders the %s tab", async (tab, heading) => {
		mount({ tab });
		expect(await screen.findByRole("heading", { name: heading })).toBeInTheDocument();
	});
});

describe("ListingOverview", () => {
	it("shows one block per form factor with levels, date, rule, source, reason, next step and next cycle", async () => {
		mount();
		const block = (await screen.findByRole("heading", { level: 3, name: "formFactor.phone_tablet" })).closest("article")!;
		expect(block.querySelector("[data-status='due']")).not.toBeNull();
		expect(block).toHaveTextContent("value.api(level=34)");
		expect(block).toHaveTextContent("value.api(level=35)");
		const date = block.querySelector("[data-governing-date]")!;
		expect(date).toHaveTextContent("Feb 10, 2027");
		expect(date).toHaveTextContent("deadline.daysLeft(count=59)");
		expect(date).toHaveTextContent("deadline.rule(cycle=2026,version=1)");
		expect(within(block).getByRole("link", { name: /overview\.ruleSource\(date=Dec 1, 2026\)/ })).toHaveAttribute("href", ruleFixture().sourceUrl);
		expect(block).toHaveTextContent("deadline.reason.below_upcoming_minimum");
		expect(block).toHaveTextContent("deadline.nextStep.due");
		expect(block.querySelector("[data-next-cycle]")).toHaveTextContent("deadline.noNextCycle");
		expect(block.querySelector("[data-confirmation-mark]")).toBeNull();
		expect(block).toHaveTextContent("1.2.0");
		expect(block).toHaveTextContent("Nov 1, 2026");
		expect(block).toHaveTextContent("sources.api");
		expect(block.querySelector("[data-future-bundle-date]")).toBeNull();
		// Statuses and rules beside the targets, Exemptions beside the exemption.
		expect(screen.getAllByRole("link", { name: /helpTopics\./ }).map((link) => link.textContent?.replace(/.*helpTopics\./, ""))).toEqual(["statuses", "rules", "exemptions"]);
	});

	it("warns about a stored bundle date after the account's today, and only then", async () => {
		detail = async () => listingFixture({ today: "2026-12-13", targets: [targetFixture({ bundleDate: "2026-12-14" }), targetFixture({ listingTargetId: "target-wear", formFactor: "wear_os", bundleDate: "2026-12-13" })] });
		mount();
		const phone = (await screen.findByRole("heading", { level: 3, name: "formFactor.phone_tablet" })).closest("article")!;
		expect(phone.querySelector("[data-future-bundle-date]")).toHaveTextContent("overview.bundleDateFuture");
		const wear = screen.getByRole("heading", { level: 3, name: "formFactor.wear_os" }).closest("article")!;
		expect(wear.querySelector("[data-future-bundle-date]")).toBeNull();
	});

	it("marks values that rely on the customer's confirmation and words a target without a date", async () => {
		detail = async () =>
			listingFixture({
				targets: [
					targetFixture({ extensions: [extensionFixture({ confirmedBy: "rita@example.com", confirmedAt: "2026-12-01T09:00:00.000Z" })], deadline: deadlineFixture({ status: "extended", reason: "extension_running", governingDate: "2027-03-01", days: 0 }) }),
					targetFixture({
						listingTargetId: "target-tv",
						formFactor: "android_tv",
						targetSdk: null,
						versionCode: null,
						versionName: null,
						bundleDate: null,
						sourceUpdatedAt: null,
						deadline: deadlineFixture({ status: "unverified", reason: "target_unknown", ruleId: null, ruleCycle: null, ruleVersion: null, newUpdateMinApi: null, existingMinApi: null, governingDate: null, days: null, next: { ruleId: "x", ruleVersion: 1, cycle: "2027", state: "provisional", newUpdateMinApi: null, existingMinApi: null, effectiveDate: null, days: null } }),
					}),
				],
			});
		mount();
		const extended = (await screen.findByRole("heading", { level: 3, name: "formFactor.phone_tablet" })).closest("article")!;
		expect(extended.querySelector("[data-confirmation-mark]")).toHaveTextContent("deadline.customerConfirmed");
		expect(extended.querySelector("[data-governing-date]")).toHaveTextContent("deadline.today");
		const tv = screen.getByRole("heading", { level: 3, name: "formFactor.android_tv" }).closest("article")!;
		expect(tv).toHaveTextContent("value.notEntered");
		expect(tv).toHaveTextContent("overview.noDate");
		expect(tv).toHaveTextContent("deadline.noRule");
		expect(tv.querySelector("[data-next-cycle]")).toHaveTextContent("deadline.provisional(cycle=2027)");
		expect(within(tv).queryByRole("link")).toBeNull();
	});

	it("says when a listing has no form factor yet and offers the edit dialog", async () => {
		detail = async () => listingFixture({ targets: [] });
		const { user } = mount();
		const empty = (await screen.findByText("overview.noTargets")).closest("[data-empty='targets']") as HTMLElement;
		expect(empty).toHaveTextContent("overview.noTargetsBody");
		await user.click(within(empty).getByRole("button", { name: "actions.edit" }));
		expect(screen.getByRole("dialog", { name: "listing form" })).toBeInTheDocument();
	});

	it("shows the exemption, owner email and note", async () => {
		detail = async () => listingFixture({ exempt: true, exemptReason: "Internal app", exemptConfirmedBy: "rita@example.com", exemptConfirmedAt: "2026-12-02T09:00:00.000Z", note: "Release train B" });
		mount();
		const details = (await screen.findByRole("heading", { name: "overview.detailsTitle" })).closest("section")!;
		expect(details).toHaveTextContent(/overview\.exemptConfirmed\(by=⁨rita@example\.com⁩,date=/);
		expect(details).toHaveTextContent("overview.exemptReason Internal app");
		expect(details.querySelector("[data-confirmation-mark]")).not.toBeNull();
		expect(details).toHaveTextContent("rita@example.com");
		expect(details).toHaveTextContent("Release train B");
	});

	it("says an unconfirmed exemption does not count, and shows empty details", async () => {
		detail = async () => listingFixture({ exempt: true, ownerEmail: null });
		mount();
		const details = (await screen.findByRole("heading", { name: "overview.detailsTitle" })).closest("section")!;
		expect(details).toHaveTextContent("overview.exemptUnconfirmed");
		expect(within(details).getAllByText("value.none")).toHaveLength(2);
	});

	it("says when no exemption is claimed", async () => {
		mount();
		expect(await screen.findByText("overview.exemptNo")).toBeInTheDocument();
	});
});

// The guide's host over the product's own guides: the facts it counts from, and how it ends when a guide cannot go
// further on an empty portfolio.
import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import i18next from "i18next";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import guideEn from "../../../public/locales/en/guide.json";
import guideTopicsEn from "../../../public/locales/en/guideTopics.json";
import { portfolioKeys } from "@/hooks/portfolio/queryKeys";
import { requestGuide, resetGuideBridge } from "@/lib/guide/bridge";
import { guideTarget } from "@/lib/guide/entry";
import { createTestQueryClient } from "@/test/query-wrapper";

const completeGuide = vi.hoisted(() => vi.fn());
const address = vi.hoisted(() => ({ pathname: "/dashboard" }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn(), useLocation: () => ({ pathname: address.pathname, search: {} }) }));
vi.mock("@/hooks/engagement/useEngagement", () => ({ useAccountPreferences: () => ({ data: { guideLauncher: true, guidesCompleted: [] } }), useCompleteGuide: () => ({ mutate: completeGuide }) }));

const { default: GuideHost } = await import("./guide-host");

const list = (active: number) => ({ usage: { active } });

async function mount(page: ReactNode, client = createTestQueryClient()) {
	const i18n = i18next.createInstance();
	await i18n.init({ lng: "en", resources: { en: { guide: guideEn, guideTopics: guideTopicsEn } } });
	render(
		<QueryClientProvider client={client}>
			<I18nextProvider i18n={i18n}>
				<main id="app-main">{page}</main>
				<GuideHost userId="user-1" />
			</I18nextProvider>
		</QueryClientProvider>,
	);
	return client;
}
const card = () => document.querySelector<HTMLElement>("[data-guide-card]");
const onStep = (id: string) => waitFor(() => expect(card()).toHaveAttribute("data-guide-step", id), { timeout: 3000 });
const count = () => card()?.querySelector("[data-guide-count]")?.textContent;

beforeEach(() => {
	vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
	localStorage.clear();
	completeGuide.mockReset();
	address.pathname = "/dashboard";
});
afterEach(() => {
	cleanup();
	resetGuideBridge();
	vi.unstubAllGlobals();
});

it("ends paused on an empty portfolio: not recorded as completed, no success mark", async () => {
	const client = createTestQueryClient();
	client.setQueryData(portfolioKeys.list({ limit: 1 }), list(0));
	await mount(<div {...guideTarget("portfolio.empty")}>Empty</div>, client);
	act(() => requestGuide("record-an-extension", "picker"));
	await onStep("empty");
	expect(count()).toBe("Step 1 of 1");
	await userEvent.click(within(card()!).getByRole("button", { name: guideEn.live.finish }));

	await waitFor(() => expect(card()).toHaveAttribute("data-guide-card", "done"));
	expect(card()).toHaveAttribute("data-guide-paused");
	expect(within(card()!).getByRole("heading", { name: guideEn.live.pausedTitle })).toBeInTheDocument();
	expect(card()!.querySelector(".lucide-circle-pause")).not.toBeNull();
	expect(card()!.querySelector(".lucide-circle-check")).toBeNull();
	expect(card()!.querySelector("[data-guide-paused-text]")?.textContent).toContain("Steps done: 0 of 1.");
	expect(completeGuide).not.toHaveBeenCalled();
});

/** The list the dashboard read before an import stays in the cache, marked stale, beside the count read after it. */
function afterAnImport() {
	const client = createTestQueryClient();
	client.setQueryData(portfolioKeys.list({ limit: 25 }), list(0), { updatedAt: Date.now() - 60_000 });
	client.setQueryData(portfolioKeys.list({ limit: 1 }), list(4));
	return client;
}

it("counts from the newest portfolio count in the cache, never an older empty one", async () => {
	await mount(<div {...guideTarget("portfolio.summary")}>Counts</div>, afterAnImport());
	act(() => requestGuide("read-a-deadline-status", "next"));
	await onStep("counts");
	expect(count()).toBe("Step 2 of 7");
});

it("goes back over the empty-portfolio step an account with listings never saw", async () => {
	await mount(<><a href="#portfolio" {...guideTarget("nav.portfolio")}>Portfolio</a><div {...guideTarget("portfolio.summary")}>Counts</div></>, afterAnImport());
	act(() => requestGuide("read-a-deadline-status", "next"));
	await onStep("counts");
	await userEvent.click(within(card()!).getByRole("button", { name: guideEn.live.back }));
	await onStep("portfolio");
	expect(count()).toBe("Step 1 of 7");
});

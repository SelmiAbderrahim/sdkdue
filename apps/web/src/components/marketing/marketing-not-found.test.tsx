import { render, screen, waitFor } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { describe, expect, it, vi } from "vitest";
import { reactI18nextMock } from "@/test/i18n-mock";
import { MarketingNotFound, PageNotFound } from "./marketing-not-found";
vi.mock("react-i18next", () => reactI18nextMock());
vi.mock("@/lib/auth-client", () => ({ useSession: () => ({ data: null }) }));
it("gives missing dashboard routes an explanation and useful destinations even before session readiness", () => {
  history.replaceState({}, "", "/dashboard/missing");
  render(<HelmetProvider><MarketingNotFound /></HelmetProvider>);
  expect(screen.getByText("notFound.description")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Back to Portfolio" })).toHaveAttribute("href", "/dashboard");
  expect(screen.getByRole("link", { name: "notFound.help" })).toHaveAttribute("href", "/dashboard/help");
  history.replaceState({}, "", "/");
});

it("reuses the dashboard empty state for an absent entity without adding another main landmark", () => {
  const { container } = render(<HelmetProvider><main><PageNotFound dashboard /></main></HelmetProvider>);
  expect(screen.getAllByRole("main")).toHaveLength(1);
  expect(screen.getByRole("heading", { name: "Page not found", level: 1 })).toBeInTheDocument();
  expect(screen.getByText("notFound.description")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Back to Portfolio" })).toHaveAttribute("href", "/dashboard");
  expect(container.querySelector("svg[aria-hidden=true]")).toBeInTheDocument();
});

it("names a missing app instead of the generic page", () => {
  render(<HelmetProvider><PageNotFound dashboard title="App not found" description="It may have been removed." /></HelmetProvider>);
  expect(screen.getByRole("heading", { name: "App not found", level: 1 })).toBeInTheDocument();
  expect(screen.getByText("It may have been removed.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Back to Portfolio" })).toHaveAttribute("href", "/dashboard");
});

it("offers a public visitor the way home, to the deadline check and to the requirements, without indexing", () => {
  history.replaceState({}, "", "/no-such-page");
  render(<HelmetProvider><MarketingNotFound /></HelmetProvider>);
  expect(document.querySelectorAll("h1")).toHaveLength(1);
  expect(screen.getAllByRole("main")).toHaveLength(1);
  const links = screen.getByRole("navigation").querySelectorAll("a");
  expect(Array.from(links, link => [link.getAttribute("href"), link.textContent])).toEqual([
    ["/", "notFound.home"],
    ["/deadline-check", "landing:nav.deadlineCheck"],
    ["/requirements", "landing:nav.requirements"],
  ]);
  expect(screen.queryByRole("link", { name: "Back to Portfolio" })).not.toBeInTheDocument();
  expect(document.querySelector("[data-non-affiliation]")).toHaveTextContent("landing:footer.nonAffiliation");
  expect(Array.from(document.querySelectorAll("a"), link => link.getAttribute("href") ?? "").filter(href => /\/(guide|vs|alternatives|status|demo)|github/i.test(href))).toEqual([]);
  history.replaceState({}, "", "/");
});

it("keeps the noindex head on a missing page", async () => {
  render(<HelmetProvider><PageNotFound /></HelmetProvider>);
  await waitFor(() => expect(document.querySelector('meta[name="robots"]')).toHaveAttribute("content", "noindex, follow"));
  expect(document.title).toBe("Page not found | SDKDue");
});

// The in-app 404 button uses the navigation's own word for the page it opens, in every locale.
describe("the in-app 404 button's words", () => {
	it.each(["en", "ar", "fr", "de", "es"])("names the Portfolio as the navigation does in %s", async (locale) => {
		const { readFileSync } = await import("node:fs");
		const common = JSON.parse(readFileSync(`public/locales/${locale}/common.json`, "utf8"));
		const portfolio: string = common.nav.portfolio;
		expect(common.notFound.dashboard.toLocaleLowerCase(locale)).toContain(portfolio.toLocaleLowerCase(locale));
	});
});

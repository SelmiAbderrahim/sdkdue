import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from "@tanstack/react-router";
import { beforeEach, expect, it, vi } from "vitest";
import { HelmetProvider } from "react-helmet-async";
import { reactI18nextMock } from "@/test/i18n-mock";
import { createWrapper } from "@/test/query-wrapper";
import { Route } from "./_app";
const state = vi.hoisted(() => ({ support: true, changeLanguage: vi.fn(), signOut: vi.fn() }));
vi.mock("react-i18next", () => ({ ...reactI18nextMock(), useTranslation: () => ({ ...reactI18nextMock().useTranslation(), i18n: { language: "en", resolvedLanguage: "en", changeLanguage: state.changeLanguage } }) }));
vi.mock("@/hooks/engagement/useEngagement", () => ({ useAccountLocaleSync: () => undefined }));
vi.mock("@tanstack/react-router", async original => { const actual = await original<typeof import("@tanstack/react-router")>(); return { ...actual, createFileRoute: () => (options: object) => ({ options }) }; });
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut: state.signOut }, useSession: () => ({ data: { user: { id: "owner", name: "QA owner", email: "owner@example.com" } }, isPending: false }) }));
vi.mock("@/hooks/useConfig", () => ({ useConfig: () => ({ data: { timezone: "UTC", requireEmailVerification: false }, isPending: false }) }));
vi.mock("@/hooks/support/useSupport", () => ({ useSupportInfo: () => ({ data: { available: state.support } }) }));
vi.mock("@/components/support/contact-support-dialog", () => ({ ContactSupportDialog: () => null }));
vi.mock("@/components/guide/guide-mount", () => ({ GuideMount: () => null }));
vi.mock("@/components/auth/verify-email-banner", () => ({ VerifyEmailBanner: () => null }));
vi.mock("@/components/theme-toggle", () => ({ ThemeToggle: () => null }));
vi.mock("@/components/preferences-dialog", () => ({ PreferencesDialog: ({ open, onLanguageChange, onOpenChange }: { open: boolean; onLanguageChange: (value: "fr") => Promise<void>; onOpenChange: (value: boolean) => void }) => open ? <div role="dialog" aria-label="nav.preferences"><button onClick={async () => { await onLanguageChange("fr"); onOpenChange(false); }}>Save French</button></div> : null }));
beforeEach(() => { vi.clearAllMocks(); localStorage.removeItem("sdkdue-sidebar-collapsed"); vi.spyOn(window, "scrollTo").mockImplementation(() => {}); state.support = true; state.changeLanguage.mockResolvedValue(undefined); });
function shell(url = "/dashboard") {
  const root = createRootRoute({ component: Outlet });
  const app = createRoute({ getParentRoute: () => root, id: "app", component: Route.options.component });
  const dashboard = createRoute({ getParentRoute: () => app, path: "/dashboard", validateSearch: (search: Record<string, unknown>) => search, component: () => <h1>Portfolio</h1> });
  const router = createRouter({ routeTree: root.addChildren([app.addChildren([dashboard])]), history: createMemoryHistory({ initialEntries: [url] }) });
  const { Wrapper } = createWrapper(); return { router, ...render(<HelmetProvider><RouterProvider router={router} /></HelmetProvider>, { wrapper: Wrapper }) };
}
it("shares NavItem geometry, keeps the scroll area apart from the pinned account menu, and has no Home or Sign out in the rail", async () => {
  shell(); const nav = await screen.findByRole("navigation", { name: "nav.navigation" });
  for (const item of within(nav).getAllByRole("link")) expect(item).toHaveClass("gap-3", "px-3", "text-start", "min-h-[var(--control-height)]");
  expect(within(nav).getByRole("button", { name: "support.entryLabel" })).toHaveClass("gap-3", "px-3", "text-start");
  expect(within(nav).queryByRole("link", { name: "nav.home" })).not.toBeInTheDocument();
  expect(within(nav).queryByRole("button", { name: "nav.signOut" })).not.toBeInTheDocument();
  const footer = nav.querySelector<HTMLElement>("[data-sidebar-footer]")!;
  expect(footer).toContainElement(within(nav).getByRole("button", { name: "preferences.accountMenu" }));
  expect(nav.querySelector("[data-sidebar-scroll]")).not.toContainElement(footer);
  expect(nav.querySelector("[data-sidebar-scroll]")).toHaveClass("p-1", "pe-3");
  expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  // The collapse control stands in the header, not in a row of its own above the list.
  expect(screen.getByRole("button", { name: "Collapse sidebar" }).closest("header")).not.toBeNull();
});
it("opens an account menu with the email, Preferences, the website in a new tab and Sign out, and no Language entry", async () => {
  shell();
  await userEvent.click(await screen.findByRole("button", { name: "preferences.accountMenu" }));
  const menu = await screen.findByRole("menu");
  expect(within(menu).getByText("owner@example.com").closest("bdi")).not.toBeNull();
  expect(within(menu).getAllByRole("menuitem").map(item => item.textContent?.trim())).toEqual(["nav.preferences", "nav.website nav.newTab", "nav.signOut"]);
  const website = within(menu).getByRole("menuitem", { name: /nav.website/ });
  expect(website).toHaveAttribute("href", "/");
  expect(website).toHaveAttribute("target", "_blank");
  expect(website).toHaveAttribute("rel", "noopener noreferrer");
  expect(website.querySelector("svg")).toHaveClass("lucide-external-link", "rtl:scale-x-[-1]");
  expect(within(menu).queryByRole("menuitem", { name: "nav.language" })).not.toBeInTheDocument();
});
it.each(["/dashboard?q=API", "/dashboard?q=API&lng=ar#metrics"])("opens Preferences from the account menu and saves language without losing URL state: %s", async url => {
  const { router } = shell(url);
  await userEvent.click(await screen.findByRole("button", { name: "preferences.accountMenu" }));
  await userEvent.click(screen.getByRole("menuitem", { name: "nav.preferences" }));
  await userEvent.click(screen.getByRole("button", { name: "Save French" }));
  await waitFor(() => expect(router.state.location.search).toMatchObject({ q: "API", lng: "fr" }));
  expect(router.state.location.hash).toBe(url.includes("#") ? "metrics" : "");
  expect(state.changeLanguage).toHaveBeenCalledWith("fr");
});
it.each([["link", "nav.portfolio"], ["link", "nav.channels"], ["button", "support.entryLabel"], ["button", "preferences.accountMenu"]] as const)("names the collapsed sidebar %s %s with a tooltip on hover", async (role, name) => {
  localStorage.setItem("sdkdue-sidebar-collapsed", "true"); shell();
  await screen.findByRole("button", { name: "Expand sidebar" });
  const sidebar = document.querySelector("aside")!;
  await userEvent.hover(within(sidebar).getByRole(role, { name }));
  expect(await screen.findByRole("tooltip", { name })).toHaveTextContent(name);
  expect(sidebar.querySelector("[title]")).toBeNull();
});
it("lists the portfolio, its inputs and the settings in order and marks the current page", async () => {
  const root = createRootRoute({ component: Outlet });
  const app = createRoute({ getParentRoute: () => root, id: "app", component: Route.options.component });
  const dashboard = createRoute({ getParentRoute: () => app, path: "/dashboard", component: () => <h1>Portfolio</h1> });
  const channels = createRoute({ getParentRoute: () => app, path: "/dashboard/settings/channels", component: () => <h1>Channels</h1> });
  const router = createRouter({ routeTree: root.addChildren([app.addChildren([dashboard, channels])]), history: createMemoryHistory({ initialEntries: ["/dashboard/settings/channels"] }) });
  const { Wrapper } = createWrapper(); render(<HelmetProvider><RouterProvider router={router} /></HelmetProvider>, { wrapper: Wrapper });
  await screen.findByRole("button", { name: "Collapse sidebar" }); const sidebar = document.querySelector("aside")!;
  const names = within(sidebar).getAllByRole("link").map(link => link.textContent);
  expect(names.slice(0, 7)).toEqual(["nav.portfolio", "nav.import", "nav.developerAccounts", "nav.reminders", "nav.channels", "nav.apiKeys", "nav.apiDocs"]);
  const link = within(sidebar).getByRole("link", { name: "nav.channels" });
  expect(link).toHaveAttribute("href", "/dashboard/settings/channels");
  expect(link).toHaveAttribute("aria-current", "page");
  expect(link).toHaveAttribute("data-guide", "nav.channels");
  expect(within(sidebar).getByRole("link", { name: "nav.portfolio" })).not.toHaveAttribute("aria-current");
});
it("marks the portfolio current on a listing's page", async () => {
  const root = createRootRoute({ component: Outlet });
  const app = createRoute({ getParentRoute: () => root, id: "app", component: Route.options.component });
  const listing = createRoute({ getParentRoute: () => app, path: "/dashboard/listings/$listingId", component: () => <h1>Listing</h1> });
  const router = createRouter({ routeTree: root.addChildren([app.addChildren([listing])]), history: createMemoryHistory({ initialEntries: ["/dashboard/listings/00000000-0000-4000-8000-000000000001"] }) });
  const { Wrapper } = createWrapper(); render(<HelmetProvider><RouterProvider router={router} /></HelmetProvider>, { wrapper: Wrapper });
  await screen.findByRole("button", { name: "Collapse sidebar" }); const sidebar = document.querySelector("aside")!;
  expect(within(sidebar).getByRole("link", { name: "nav.portfolio" })).toHaveAttribute("aria-current", "page");
});
it("keeps the account menu usable with its collapsed tooltip", async () => {
  localStorage.setItem("sdkdue-sidebar-collapsed", "true"); shell();
  await screen.findByRole("button", { name: "Expand sidebar" }); const sidebar = document.querySelector("aside")!;
  await userEvent.click(within(sidebar).getByRole("button", { name: "preferences.accountMenu" }));
  expect(await screen.findByRole("menuitem", { name: "nav.preferences" })).toBeInTheDocument();
});
it("shows no nav tooltips while the sidebar is expanded", async () => {
  shell();
  await screen.findByRole("button", { name: "Collapse sidebar" });
  const link = within(document.querySelector("aside")!).getByRole("link", { name: "nav.portfolio" });
  await userEvent.hover(link);
  await new Promise(resolve => setTimeout(resolve, 250));
  expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
});
it("renders the mobile drawer with a stored collapsed sidebar", async () => {
  localStorage.setItem("sdkdue-sidebar-collapsed", "true"); shell();
  await userEvent.click(await screen.findByRole("button", { name: "nav.openMenu" }));
  const drawer = screen.getByRole("dialog", { name: "nav.navigation" });
  await userEvent.hover(within(drawer).getByRole("link", { name: "nav.portfolio" }));
  await new Promise(resolve => setTimeout(resolve, 250));
  expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
});
it("offers no contact support where the installation cannot send the message", async () => {
  state.support = false; shell();
  await screen.findByRole("button", { name: "Collapse sidebar" });
  expect(screen.queryByRole("button", { name: "support.entryLabel" })).not.toBeInTheDocument();
});

it("opens the drawer with the same groups as the sidebar, Account expanded, and Home and Sign out behind the account menu", async () => {
  shell();
  await userEvent.click(await screen.findByRole("button", { name: "nav.openMenu" }));
  const drawer = screen.getByRole("dialog", { name: "nav.navigation" });
  const sidebar = document.querySelector("aside")!;
  const headings = (root: Element) => [...root.querySelectorAll("[data-sidebar-heading]")].map(heading => heading.textContent);
  expect(headings(drawer)).toEqual(headings(sidebar));
  // API keys and docs are their own Developers group.
  expect(headings(drawer)).toEqual(["nav.workspaceGroup", "nav.settingsGroup", "nav.developersGroup", "nav.accountGroup"]);
  expect(within(drawer).getAllByRole("link").map(link => link.textContent)).toEqual(within(sidebar).getAllByRole("link", { hidden: true }).map(link => link.textContent));
  expect(within(drawer).queryByRole("button", { name: "nav.accountGroup" })).not.toBeInTheDocument();
  expect(within(drawer).getByRole("link", { name: "nav.help" })).toHaveAttribute("href", "/dashboard/help");
  expect(within(drawer).queryByRole("link", { name: "nav.home" })).not.toBeInTheDocument();
  await userEvent.click(within(drawer).getByRole("button", { name: "preferences.accountMenu" }));
  expect(screen.getByRole("menuitem", { name: /nav.website/ })).toHaveAttribute("href", "/");
  expect(screen.getByRole("menuitem", { name: "nav.signOut" })).toBeInTheDocument();
});

// The shell skeleton draws as many placeholders, in the same groups, as the real sidebar.
it("draws the shell skeleton's navigation with the real sidebar's groups and counts", async () => {
  // "Contact support" depends on the installation, so the skeleton counts only the links every account has.
  state.support = false;
  const { AppShellSkeleton } = await import("@/components/ui/route-skeleton");
  const skeleton = render(<AppShellSkeleton pathname="/dashboard" />);
  const placeholders = [...skeleton.container.querySelectorAll("[data-skeleton-nav-group]")].map(group => group.querySelectorAll("[data-skeleton-nav-link]").length);
  skeleton.unmount();
  shell();
  await screen.findByRole("button", { name: "Collapse sidebar" });
  const sidebar = document.querySelector("aside")!;
  const real = [...sidebar.querySelectorAll("[data-sidebar-heading]")].map(heading => heading.parentElement!.querySelectorAll("a[href], button").length);
  expect(placeholders).toEqual(real);
  expect(placeholders.length).toBe(4);
});

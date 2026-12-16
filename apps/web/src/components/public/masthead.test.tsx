import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reactI18nextMock } from "@/test/i18n-mock";
import { Masthead } from "./masthead";
const auth = vi.hoisted(() => ({ session: null as { user: { role?: string } } | null, signOut: vi.fn() }));
vi.mock("react-i18next", () => reactI18nextMock());
vi.mock("@/lib/auth-client", () => ({ useSession: () => ({ data: auth.session }), signOut: auth.signOut }));
vi.mock("@/components/theme-toggle", () => ({ ThemeToggle: () => <div /> }));
vi.mock("@/components/landing/language-switcher", () => ({ LanguageSwitcher: () => <div /> }));
vi.mock("@/lib/analytics/landing", () => ({ trackLanding: vi.fn() }));
beforeEach(() => { vi.clearAllMocks(); auth.session = null; });
describe("public header navigation", () => {
  it("links the deadline check, the requirements and the guide, the same in the phone sheet", async () => {
    render(<Masthead />);
    const desktop = screen.getAllByRole("navigation")[0]!;
    const hrefs = (root: HTMLElement) => Array.from(root.querySelectorAll("a"), a => a.getAttribute("href"));
    expect(hrefs(desktop)).toEqual(["/deadline-check", "/requirements", "/guide"]);
    await userEvent.click(screen.getByRole("button", { name: "nav.openMenu" }));
    const sheet = screen.getByRole("dialog");
    expect(hrefs(sheet).filter(href => href !== "/login" && href !== "/signup")).toEqual(hrefs(desktop));
  });
});

describe("public header account actions", () => {
  it("offers sign in and get started to a visitor, and no sign out", () => {
    render(<Masthead />);
    expect(screen.getAllByText("nav.signIn").length).toBeGreaterThan(0);
    expect(screen.queryByText("common:nav.signOut")).not.toBeInTheDocument();
  });
  it("offers the dashboard and a working sign out to a signed-in user, at desktop and in the opened menu", async () => {
    auth.session = { user: {} }; auth.signOut.mockResolvedValue({});
    render(<Masthead />);
    expect(screen.queryByText("nav.signIn")).not.toBeInTheDocument();
    expect(screen.getAllByText("Dashboard").length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole("button", { name: "nav.openMenu" }));
    expect(screen.getAllByText("common:nav.signOut")).toHaveLength(2);
    await userEvent.click(screen.getAllByText("common:nav.signOut")[1]!);
    await waitFor(() => expect(auth.signOut).toHaveBeenCalledTimes(1));
  });
  it("says so when sign out fails instead of silently keeping the session", async () => {
    auth.session = { user: {} }; auth.signOut.mockResolvedValue({ error: { message: "x" } });
    render(<Masthead />);
    await userEvent.click(screen.getAllByText("common:nav.signOut")[0]!);
    expect(await screen.findByRole("alert")).toHaveTextContent("common:session.signOutFailed");
  });
  it("does not double-submit a sign out", async () => {
    auth.session = { user: {} }; let resolve: (value: unknown) => void = () => undefined;
    auth.signOut.mockImplementation(() => new Promise(done => { resolve = done; }));
    render(<Masthead />);
    const button = screen.getAllByText("common:nav.signOut")[0]!;
    await userEvent.dblClick(button);
    expect(auth.signOut).toHaveBeenCalledTimes(1); resolve({});
  });
});

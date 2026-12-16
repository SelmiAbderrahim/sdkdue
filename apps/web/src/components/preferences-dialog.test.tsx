import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { createWrapper } from "@/test/query-wrapper";
import { reactI18nextMock } from "@/test/i18n-mock";
import { PreferencesDialog } from "./preferences-dialog";
const mocks = vi.hoisted(() => ({ config: { timezone: "UTC", requireEmailVerification: true } as { timezone: string | null; requireEmailVerification: boolean }, mutate: vi.fn(), language: vi.fn(), confirm: vi.fn() }));
vi.mock("react-i18next", () => reactI18nextMock());
vi.mock("@/hooks/useConfig", () => ({ useConfig: () => ({ data: mocks.config, isPending: false, refetch: vi.fn() }) }));
vi.mock("@/lib/auth-client", () => ({ useSession: () => ({ data: { user: { id: "owner" } } }) }));
vi.mock("@/lib/api/trpc", () => ({ trpcMutation: mocks.mutate }));
vi.mock("@/lib/confirmation", () => ({ requestConfirmation: mocks.confirm }));
beforeEach(() => { vi.clearAllMocks(); mocks.config = { timezone: "UTC", requireEmailVerification: true }; mocks.mutate.mockResolvedValue({ timezone: "Africa/Tunis" }); mocks.language.mockResolvedValue(undefined); mocks.confirm.mockResolvedValue(false); });
async function choose(field: string, search: string, option: RegExp) {
  await userEvent.click(screen.getByRole("combobox", { name: field }));
  await userEvent.type(screen.getByRole("combobox", { name: "controls.search" }), search);
  await userEvent.click(screen.getByRole("option", { name: option }));
}
it("stages language/timezone and saves only to the account cache before closing", async () => {
  const { Wrapper, client } = createWrapper(); const onOpenChange = vi.fn();
  client.setQueryData(["config", "owner"], mocks.config);
  render(<PreferencesDialog open onOpenChange={onOpenChange} onLanguageChange={mocks.language} />, { wrapper: Wrapper });
  expect(screen.getByRole("button", { name: "actions.save" })).toBeDisabled();
  await choose("nav.language", "fr", /Français/);
  await choose("nav.timezone", "Tunis", /Africa\/Tunis/);
  expect(mocks.mutate).not.toHaveBeenCalled(); expect(mocks.language).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: "actions.save" }));
  await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  expect(mocks.mutate).toHaveBeenCalledWith("config", "setTimezone", { timezone: "Africa/Tunis" });
  expect(mocks.language).toHaveBeenCalledWith("fr");
  expect(client.getQueryData(["config", "owner"])).toEqual({ timezone: "Africa/Tunis", requireEmailVerification: true });
});
it("retains the draft on server failure and does not change language or close", async () => {
  mocks.mutate.mockRejectedValueOnce(new Error("unavailable"));
  const { Wrapper } = createWrapper(); const onOpenChange = vi.fn();
  render(<PreferencesDialog open onOpenChange={onOpenChange} onLanguageChange={mocks.language} />, { wrapper: Wrapper });
  await choose("nav.language", "fr", /Français/);
  await choose("nav.timezone", "Tunis", /Africa\/Tunis/);
  await userEvent.click(screen.getByRole("button", { name: "actions.save" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("preferences.saveError");
  expect(screen.getByRole("combobox", { name: "nav.timezone" })).toHaveTextContent("Africa/Tunis");
  expect(mocks.language).not.toHaveBeenCalled(); expect(onOpenChange).not.toHaveBeenCalled();
});
it("can restore the browser timezone without saving it as a fixed account timezone", async () => {
  const { Wrapper } = createWrapper();
  render(<PreferencesDialog open onOpenChange={vi.fn()} onLanguageChange={mocks.language} />, { wrapper: Wrapper });
  await userEvent.click(screen.getByRole("checkbox", { name: "preferences.useBrowserTimezone" }));
  await userEvent.click(screen.getByRole("button", { name: "actions.save" }));
  await waitFor(() => expect(mocks.mutate).toHaveBeenCalledWith("config", "setTimezone", { timezone: null }));
});
it("rejects invalid stored zones and prevents duplicate submissions", async () => {
  mocks.config.timezone = "Mars/Base";
  const { Wrapper } = createWrapper(); const mounted = render(<PreferencesDialog open onOpenChange={vi.fn()} onLanguageChange={mocks.language} />, { wrapper: Wrapper });
  expect(screen.getByRole("combobox", { name: "nav.timezone" })).toHaveAttribute("aria-invalid", "true");
  expect(screen.getByRole("button", { name: "actions.save" })).toBeDisabled();
  await choose("nav.timezone", "Tunis", /Africa\/Tunis/);
  mocks.mutate.mockImplementation(() => new Promise(() => {}));
  fireEvent.submit(document.getElementById("preferences-form")!);
  fireEvent.submit(document.getElementById("preferences-form")!);
  expect(mocks.mutate).toHaveBeenCalledTimes(1);
  mounted.unmount();
});

it("saves a language-only change without rewriting the account timezone", async () => {
  const { Wrapper } = createWrapper(); const onOpenChange = vi.fn();
  render(<PreferencesDialog open onOpenChange={onOpenChange} onLanguageChange={mocks.language} />, { wrapper: Wrapper });
  await choose("nav.language", "fr", /Français/);
  await userEvent.click(screen.getByRole("button", { name: "actions.save" }));
  await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  expect(mocks.language).toHaveBeenCalledWith("fr");
  expect(mocks.mutate).not.toHaveBeenCalled();
});

it.each(["Escape", "Cancel"])("confirms %s when following the browser changes to the same explicit timezone", async dismissal => {
  mocks.config.timezone = null;
  const { Wrapper } = createWrapper(); const onOpenChange = vi.fn();
  render(<PreferencesDialog open onOpenChange={onOpenChange} onLanguageChange={mocks.language} />, { wrapper: Wrapper });
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  // The zone can be chosen only after leaving the browser's zone.
  await userEvent.click(screen.getByRole("checkbox", { name: "preferences.useBrowserTimezone" }));
  await choose("nav.timezone", zone, new RegExp(`^${zone.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?: |$)`));
  expect(screen.getByRole("checkbox", { name: "preferences.useBrowserTimezone" })).not.toBeChecked();
  expect(screen.getByRole("button", { name: "actions.save" })).toBeEnabled();
  if (dismissal === "Escape") await userEvent.keyboard("{Escape}");
  else await userEvent.click(screen.getByRole("button", { name: "actions.cancel" }));
  const confirmation = await screen.findByRole("alertdialog");
  await userEvent.click(within(confirmation).getByRole("button", { name: "actions.keepEditing" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  expect(onOpenChange).not.toHaveBeenCalled();
});
it.each(["Escape", "Cancel"])("does not confirm %s after restoring the saved browser preference", async dismissal => {
  mocks.config.timezone = null;
  const { Wrapper } = createWrapper(); const onOpenChange = vi.fn();
  render(<PreferencesDialog open onOpenChange={onOpenChange} onLanguageChange={mocks.language} />, { wrapper: Wrapper });
  await userEvent.click(screen.getByRole("checkbox", { name: "preferences.useBrowserTimezone" }));
  await choose("nav.timezone", "Tunis", /Africa\/Tunis/);
  await userEvent.click(screen.getByRole("checkbox", { name: "preferences.useBrowserTimezone" }));
  expect(screen.getByRole("button", { name: "actions.save" })).toBeDisabled();
  if (dismissal === "Escape") await userEvent.keyboard("{Escape}");
  else await userEvent.click(screen.getByRole("button", { name: "actions.cancel" }));
  await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  expect(mocks.confirm).not.toHaveBeenCalled();
});
it("reports no unsaved draft while its own language switch runs, and raises preferences-saved (A4)", async () => {
  const { Wrapper, client } = createWrapper(); const onOpenChange = vi.fn();
  client.setQueryData(["config", "owner"], mocks.config);
  const seen: boolean[] = [];
  const { hasRegisteredDraft } = await import("@/lib/draft-guards");
  const { listenToGuideSignals } = await import("@/lib/guide/entry");
  const signals: string[] = [];
  listenToGuideSignals((signal) => signals.push(signal));
  const stop = () => listenToGuideSignals(null);
  // The app's switch navigates in the middle of the save; a draft guard asked then must say "nothing unsaved".
  mocks.language.mockImplementation(async () => { seen.push(hasRegisteredDraft()); });
  render(<PreferencesDialog open onOpenChange={onOpenChange} onLanguageChange={mocks.language} />, { wrapper: Wrapper });
  await choose("nav.language", "ar", /العربية/);
  expect(hasRegisteredDraft()).toBe(true);
  await userEvent.click(screen.getByRole("button", { name: "actions.save" }));
  await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  expect(seen).toEqual([false]);
  expect(signals).toContain("preferences-saved");
  stop();
});

it("disables the time zone choice while the browser time zone is used and says where each setting is kept", async () => {
  const { Wrapper } = createWrapper();
  render(<PreferencesDialog open onOpenChange={vi.fn()} onLanguageChange={mocks.language} />, { wrapper: Wrapper });
  const zone = screen.getByRole("combobox", { name: "nav.timezone" });
  expect(zone).toBeEnabled();
  await userEvent.click(screen.getByRole("checkbox", { name: "preferences.useBrowserTimezone" }));
  expect(zone).toBeDisabled();
  await userEvent.click(screen.getByRole("checkbox", { name: "preferences.useBrowserTimezone" }));
  expect(zone).toBeEnabled();
  expect(screen.getByText("preferences.languageHint")).toBeInTheDocument();
  expect(screen.getByText("nav.timezoneHint")).toBeInTheDocument();
});

it("names what it holds, keeps Cancel and Save in the sticky footer, and orders form, at-once settings and danger zone", () => {
  const { Wrapper } = createWrapper();
  render(<PreferencesDialog open onOpenChange={vi.fn()} onLanguageChange={mocks.language} />, { wrapper: Wrapper });
  const dialog = screen.getByRole("dialog");
  expect(dialog).toHaveAccessibleDescription("preferences.description");
  const save = screen.getByRole("button", { name: "actions.save" });
  const form = document.getElementById("preferences-form") as HTMLFormElement;
  expect(save).toHaveAttribute("form", "preferences-form");
  expect(save).toHaveAttribute("type", "submit");
  const footer = save.closest(".dialog-footer")!;
  expect(footer).not.toBeNull();
  expect(within(footer as HTMLElement).getByRole("button", { name: "actions.cancel" })).toBeInTheDocument();
  expect(form.contains(save)).toBe(false);
  const immediate = screen.getByRole("region", { name: "preferences.immediate.heading" });
  expect(immediate).toHaveTextContent("preferences.immediate.hint");
  expect(form.contains(immediate)).toBe(false);
  const danger = screen.getByRole("region", { name: "preferences.dangerZone" });
  expect(within(danger).getByRole("button", { name: /preferences.deleteAccount.open/ })).toBeInTheDocument();
  const order = [form, immediate, danger, footer];
  for (let index = 1; index < order.length; index += 1) {
    expect(order[index - 1]!.compareDocumentPosition(order[index]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }
});
it("puts what Save keeps and what applies at once in separate, labelled sections", () => {
  const { Wrapper } = createWrapper();
  render(<PreferencesDialog open onOpenChange={vi.fn()} onLanguageChange={mocks.language} />, { wrapper: Wrapper });
  const saved = screen.getByRole("region", { name: "preferences.saved.heading" });
  const immediate = screen.getByRole("region", { name: "preferences.immediate.heading" });
  expect(within(saved).getByRole("combobox", { name: "nav.language" })).toBeInTheDocument();
  expect(within(saved).getByRole("combobox", { name: "nav.timezone" })).toBeInTheDocument();
  expect(within(immediate).queryByRole("combobox", { name: "nav.language" })).toBeNull();
  expect(saved.compareDocumentPosition(immediate) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

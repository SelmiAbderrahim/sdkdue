import { readFileSync } from "node:fs";
import i18next from "i18next";
import { I18nextProvider } from "react-i18next";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { toast, pauseToasts } from "@/lib/toast";
import { Toaster } from "./sonner";

afterEach(() => { toast.dismiss(); cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });
it.each(["en", "ar", "fr", "de", "es"])("renders translated toast controls in %s without language fallback", async language => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  const common = JSON.parse(readFileSync(`public/locales/${language}/common.json`, "utf8"));
  const i18n = i18next.createInstance();
  await i18n.init({ lng: language, fallbackLng: false, resources: { [language]: { common } }, defaultNS: "common" });
  render(<I18nextProvider i18n={i18n}><Toaster /></I18nextProvider>);
  act(() => { toast.success(common.actions.save, { duration: Infinity }); });
  expect(await screen.findByRole("button", { name: common.actions.close })).toBeVisible();
  expect(document.querySelector("[data-sonner-toaster]")).toHaveAttribute("dir", language === "ar" ? "rtl" : "ltr");
  expect(document.querySelector("[data-sonner-toaster]")).toHaveAttribute("data-y-position", "bottom");
  expect(document.querySelector("[data-sonner-toaster]")).toHaveAttribute("data-x-position", language === "ar" ? "left" : "right");
  expect(document.querySelector("section")?.getAttribute("aria-label")).toBe(`${common.nav.notifications} alt+T`);
  const text = [...document.querySelectorAll("*")].flatMap(el => [el.getAttribute("aria-label"), el.getAttribute("title"), ...[...el.childNodes].filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent?.trim())]);
  expect(text.filter(value => value && /^[a-z]+(\.[a-zA-Z]+)+$/.test(value))).toEqual([]);
});
it.each(["light", "dark"])("uses theme tokens and a separate action row in %s", async theme => {
  document.documentElement.classList.toggle("dark", theme === "dark");
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  const i18n = i18next.createInstance();
  await i18n.init({ lng: "en", resources: { en: { common: { actions: { close: "Close" }, nav: { notifications: "Notifications" } } } }, defaultNS: "common" });
  render(<I18nextProvider i18n={i18n}><Toaster /></I18nextProvider>);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date", "requestAnimationFrame", "cancelAnimationFrame"] });
  act(() => { toast.success("Channel added", { action: { label: "View channel", onClick: vi.fn() } }); });
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  const action = screen.getByRole("button", { name: "View channel" });
  const toastElement = action.closest("[data-sonner-toast]");
  expect(toastElement).toHaveClass("group-[.toaster]:bg-popover", "group-[.toaster]:text-popover-foreground");
  expect(action).toHaveClass("!col-start-2", "!row-start-2");
  act(() => { pauseToasts(true); });
  await act(async () => { await vi.advanceTimersByTimeAsync(15000); });
  expect(action).toBeInTheDocument();
  act(() => { pauseToasts(false); });
  await act(async () => { await vi.advanceTimersByTimeAsync(9000); });
  expect(action).toBeInTheDocument();
  await act(async () => { await vi.advanceTimersByTimeAsync(1300); });
  await act(async () => { await vi.advanceTimersByTimeAsync(400); });
  expect(screen.queryByRole("button", { name: "View channel" })).toBeNull();
  act(() => {
    const first = toast.success("One");
    expect(toast.success("One")).toBe(first);
    toast.info("Two"); toast.warning("Three"); toast.error("Queued error");
  });
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(document.querySelectorAll("[data-sonner-toast]")).toHaveLength(3);
  expect(screen.queryByText("Queued error")).toBeNull();
  await act(async () => { await vi.advanceTimersByTimeAsync(5300); });
  expect(screen.getByText("Queued error")).toBeInTheDocument();
  expect(screen.getByText("Queued error").closest("[data-content]")).toHaveAttribute("aria-live", "assertive");
  document.documentElement.classList.remove("dark");
});
it("keeps the toaster a list: the live role is on each toast's content, and the palette comes from the theme tokens", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  const i18n = i18next.createInstance();
  await i18n.init({ lng: "en", resources: { en: { common: { actions: { close: "Close" }, nav: { notifications: "Notifications" } } } }, defaultNS: "common" });
  render(<I18nextProvider i18n={i18n}><Toaster /></I18nextProvider>);
  act(() => { toast.success("Plan updated.", { duration: Infinity }); toast.error("Could not save.", { duration: Infinity }); });
  const done = await screen.findByRole("status");
  expect(done).toHaveTextContent("Plan updated.");
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not save.");
  for (const item of document.querySelectorAll("[data-sonner-toast]")) { expect(item.tagName).toBe("LI"); expect(item).not.toHaveAttribute("role"); }
  const toaster = document.querySelector<HTMLElement>("[data-sonner-toaster]")!;
  expect(toaster.style.getPropertyValue("--normal-bg")).toBe("hsl(var(--popover))");
  expect(toaster.style.getPropertyValue("--normal-text")).toBe("hsl(var(--popover-foreground))");
  expect(document.querySelector("[data-rich-colors='true']")).toBeNull();
});
it("keeps phone toasts above the launcher: the mobile offset uses the same bottom offset", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  const i18n = i18next.createInstance();
  await i18n.init({ lng: "en", resources: { en: { common: { actions: { close: "Close" }, nav: { notifications: "Notifications" } } } }, defaultNS: "common" });
  render(<I18nextProvider i18n={i18n}><Toaster /></I18nextProvider>);
  act(() => { toast.message("Guide stopped", { duration: Infinity }); });
  await screen.findByText("Guide stopped");
  const toaster = document.querySelector<HTMLElement>("[data-sonner-toaster]")!;
  expect(toaster.style.getPropertyValue("--mobile-offset-bottom")).toBe("var(--toast-bottom-offset, 96px)");
  expect(toaster.style.getPropertyValue("--offset-bottom")).toBe("var(--toast-bottom-offset, 96px)");
  const css = readFileSync("src/styles/globals.css", "utf8");
  // The close button stands inside the toast's box at its logical end, in both directions.
  expect(css).toMatch(/\[data-close-button\] \{ width: 44px; height: 44px; inset-inline-end: 0; top: 0; \}/);
  expect(css).toMatch(/\[data-close-button\] \{\s*inset-inline-start: auto; inset-inline-end: \.5rem; top: \.5rem;\s*transform: none;/);
});

// Phone toasts stayed in the page's flow at the top of the content, so a
// toast raised after scrolling (Archive with its Undo) was off screen. The stack now lives on <body> at every width,
// fixed in the bottom end corner, and no rule takes the page toaster out of its fixed place.
it("keeps the page toaster on <body> on a phone, never in the page's flow", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("innerWidth", 390);
  const i18n = i18next.createInstance();
  await i18n.init({ lng: "en", resources: { en: { common: { actions: { close: "Close" }, nav: { notifications: "Notifications" } } } }, defaultNS: "common" });
  render(<I18nextProvider i18n={i18n}><main id="app-main" /><Toaster /></I18nextProvider>);
  act(() => { toast.message("Archived", { duration: Infinity }); });
  await screen.findByText("Archived");
  const host = document.querySelector<HTMLElement>("[data-toast-host]")!;
  expect(host.parentElement).toBe(document.body);
  const css = readFileSync("src/styles/globals.css", "utf8");
  expect(css).not.toMatch(/\[data-toast-host\]\[data-modal="false"\] \[data-sonner-toaster\] \{[^}]*position: relative/);
});

// Inside a window the region's empty end padding lay over the window's own close button, which
// took no press while a notification stood. Only the toasts and the error line take the pointer.
it("takes no press beside its toasts, so a window's close button answers under the region", () => {
  const css = readFileSync("src/styles/globals.css", "utf8");
  expect(css).toMatch(/^\[data-toast-host\] \{ pointer-events: none;/m);
  expect(css).toMatch(/^\[data-sonner-toaster\] \{ pointer-events: auto !important;/m);
});

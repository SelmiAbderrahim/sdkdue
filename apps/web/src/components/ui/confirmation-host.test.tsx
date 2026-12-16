import { readFileSync } from "node:fs";
import i18n from "i18next";
import { useState } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ConfirmationHost } from "./confirmation-host";
import { requestConfirmation, requestDiscardConfirmation } from "@/lib/confirmation";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }) }));
describe("shared destructive confirmation", () => {
  it("traps focus, requires the optional exact name, and restores the opener", async () => {
    const removed = vi.fn();
    function Fixture() {
      const [status, setStatus] = useState("ready");
      return <><ConfirmationHost /><button onClick={async () => {
        if (await requestConfirmation("Delete Production API?", { title: "Delete channel", action: "Delete", confirmationName: "Production API" })) { removed(); setStatus("deleted"); }
      }}>Remove channel</button><p role="status">{status}</p></>;
    }
    render(<Fixture />);
    const opener = screen.getByRole("button", { name: "Remove channel" });
    await userEvent.click(opener);
    const cancel = screen.getByRole("button", { name: "actions.cancel" });
    expect(cancel).toHaveFocus();
    expect(screen.getByRole("button", { name: "Delete" })).toBeDisabled();
    await userEvent.type(screen.getByRole("textbox"), "Production");
    expect(screen.getByRole("button", { name: "Delete" })).toBeDisabled();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(opener).toHaveFocus());
    expect(removed).not.toHaveBeenCalled();
    await userEvent.click(opener);
    await userEvent.type(screen.getByRole("textbox"), "Production API");
    const action = screen.getByRole("button", { name: "Delete" });
    expect(action).toHaveClass("bg-destructive");
    await userEvent.click(action);
    expect(removed).toHaveBeenCalledOnce();
    await waitFor(() => expect(opener).toHaveFocus());
  });
  // `requestDiscardConfirmation` reads its words itself; the host's own words are keys here.
  it.each(["en", "ar", "fr", "de", "es"])("offers \"Keep editing\" before a draft is thrown away, in %s", async locale => {
    const common = JSON.parse(readFileSync(`public/locales/${locale}/common.json`, "utf8"));
    await i18n.init({ lng: locale, resources: { [locale]: { common } } });
    const { unmount } = render(<ConfirmationHost />);
    const answer = requestDiscardConfirmation();
    const keep = await screen.findByRole("button", { name: common.actions.keepEditing });
    expect(screen.getByRole("button", { name: common.actions.discard })).toHaveClass("bg-destructive");
    expect(screen.queryByRole("button", { name: "actions.cancel" })).not.toBeInTheDocument();
    await userEvent.click(keep);
    await expect(answer).resolves.toBe(false);
    unmount();
  });
});

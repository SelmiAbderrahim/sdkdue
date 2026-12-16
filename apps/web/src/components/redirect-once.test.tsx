import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { RedirectOnce } from "./redirect-once";

describe("RedirectOnce", () => {
  it("does not hand its redirect new props while the parent re-renders", () => {
    const rendered = vi.fn();
    function Redirect({ to }: { to: string }) { rendered(to); return <p>redirect {to}</p>; }
    const { rerender } = render(<RedirectOnce><Redirect to="/login" /></RedirectOnce>);
    rerender(<RedirectOnce><Redirect to="/login" /></RedirectOnce>);
    expect(rendered).toHaveBeenCalledTimes(1);
    expect(screen.getByText("redirect /login")).toBeTruthy();
  });

  it("takes a new redirect under a new key", () => {
    const Redirect = ({ to }: { to: string }) => <p>redirect {to}</p>;
    const { rerender } = render(<RedirectOnce key="a"><Redirect to="/a" /></RedirectOnce>);
    rerender(<RedirectOnce key="b"><Redirect to="/b" /></RedirectOnce>);
    expect(screen.getByText("redirect /b")).toBeTruthy();
  });
});

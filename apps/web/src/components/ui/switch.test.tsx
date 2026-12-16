import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { Switch } from "./switch";

const css = readFileSync(resolve(process.cwd(), "src/styles/globals.css"), "utf8");
const zIndexOf = (selector: string) => {
  const rule = css.split("\n").find(line => line.trim().startsWith(selector));
  return Number(/z-index:\s*(\d+)/.exec(rule ?? "")?.[1] ?? Number.NaN);
};

describe("Switch inside a scrolling dialog", () => {
  it("keeps its thumb inside its own stacking context", () => {
    render(<Switch aria-label="Exempt" />);
    const root = screen.getByRole("switch");
    expect(root.className).toMatch(/\bisolate\b/);
    const thumb = root.firstElementChild as HTMLElement;
    expect(thumb.className).not.toMatch(/\bz-\d+/);
  });

  it("keeps the 44 px press area of the root", () => {
    render(<Switch aria-label="Exempt" />);
    expect(screen.getByRole("switch").className).toContain("before:-inset-y-2.5");
  });

  it("draws sticky dialog headers and footers opaque and above the scrolling body", () => {
    expect(zIndexOf(".dialog-header {")).toBeGreaterThanOrEqual(20);
    expect(zIndexOf(".dialog-panel .dialog-footer {")).toBeGreaterThanOrEqual(20);
    expect(css).toMatch(/\.dialog-header \{[^}]*background: hsl\(var\(--card\)\)/);
    expect(css).toMatch(/\.dialog-panel \.dialog-footer \{[^}]*background: hsl\(var\(--card\)\)/);
    expect(css).toMatch(/\.dialog-panel \[data-sticky-form-footer\] \{[^}]*background: hsl\(var\(--card\)\)/);
  });
});

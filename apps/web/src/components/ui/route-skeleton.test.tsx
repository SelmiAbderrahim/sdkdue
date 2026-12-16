import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { reactI18nextMock } from "@/test/i18n-mock";
import { AppShellSkeleton, RouteSkeleton, routeSkeletonShape } from "./route-skeleton";

vi.mock("react-i18next", () => reactI18nextMock());
describe("route skeletons", () => {
  it("picks a shape that resembles each dashboard destination", () => {
    expect(routeSkeletonShape("/dashboard/channels")).toBe("list");
    expect(routeSkeletonShape("/dashboard/channels/")).toBe("list");
    expect(routeSkeletonShape("/dashboard/api-keys")).toBe("list");
    expect(routeSkeletonShape("/dashboard")).toBe("page");
    expect(routeSkeletonShape("/dashboard/")).toBe("page");
    expect(routeSkeletonShape("/dashboard/billing")).toBe("page");
    expect(routeSkeletonShape("/")).toBe("page");
  });
  it("announces loading without showing a blank page", () => {
    const { container } = render(<RouteSkeleton pathname="/dashboard/channels" />);
    expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
    expect(container.querySelector("[data-route-skeleton='list']")).not.toBeNull();
    expect(container.querySelectorAll(".animate-pulse").length).toBeGreaterThan(2);
  });
  it("draws the header, sidebar and content skeleton before the session resolves", () => {
    const { container } = render(<AppShellSkeleton pathname="/dashboard" />);
    expect(container.querySelector("header")).not.toBeNull();
    expect(container.querySelector("aside")).not.toBeNull();
    expect(container.querySelector("[data-route-skeleton='page']")).not.toBeNull();
  });
  it("keeps the skip link as the first focusable element while the shell loads", () => {
    const { container } = render(<AppShellSkeleton pathname="/dashboard" />);
    const first = container.querySelector("a[href], button, input, [tabindex]:not([tabindex='-1'])");
    expect(first).toHaveAttribute("href", "#app-main");
    expect(container.querySelector("main#app-main")).toHaveAttribute("tabindex", "-1");
  });
});

import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { SessionQueryBoundary } from "./session-query-boundary";
const state = vi.hoisted(() => ({ data: { user: { id: "owner-a" } } as { user: { id: string } } | null, isPending: false, error: null as { status: number } | null }));
vi.mock("@/lib/auth-client", () => ({ useSession: () => state }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
function PrivateDraft() {
  const [value, setValue] = useState("");
  const client = useQueryClient();
  return <><input aria-label="Private draft" value={value} onChange={event => setValue(event.target.value)} /><p>{client.getQueryData<string>(["private-channel"]) ?? "No cached channel"}</p></>;
}
describe("confirmed session ownership", () => {
  it("draws the app shell skeleton, not a blank page, while the first session loads on an app page", () => {
    Object.assign(state, { data: null, isPending: true, error: null });
    window.history.pushState({}, "", "/dashboard/channels");
    document.documentElement.dataset.localePending = "";
    try {
      const { container } = render(<QueryClientProvider client={new QueryClient()}><SessionQueryBoundary><p>Private route</p></SessionQueryBoundary></QueryClientProvider>);
      expect(container.querySelector("[data-app-shell-skeleton] header")).not.toBeNull();
      expect(container.querySelector("[data-route-skeleton='list']")).not.toBeNull();
      expect(screen.queryByText("Private route")).toBeNull();
      expect(document.documentElement.dataset.localePending).toBeUndefined();
    } finally { window.history.pushState({}, "", "/"); }
  });
  it("keeps a prerendered public page mounted while the first session loads, and through sign-in detection", () => {
    Object.assign(state, { data: null, isPending: true, error: null });
    document.documentElement.setAttribute("data-prerendered", "");
    try {
      const client = new QueryClient();
      const app = () => <QueryClientProvider client={client}><SessionQueryBoundary><h1>Public page</h1></SessionQueryBoundary></QueryClientProvider>;
      const view = render(app());
      expect(screen.getByRole("heading", { name: "Public page" })).toBeInTheDocument();
      Object.assign(state, { data: null, isPending: false });
      view.rerender(app());
      expect(screen.getByRole("heading", { name: "Public page" })).toBeInTheDocument();
      client.setQueryData(["anonymous"], "cached");
      Object.assign(state, { data: { user: { id: "owner-a" } } });
      view.rerender(app());
      expect(screen.getByRole("heading", { name: "Public page" })).toBeInTheDocument();
      expect(client.getQueryData(["anonymous"])).toBeUndefined();
    } finally { document.documentElement.removeAttribute("data-prerendered"); }
  });
  it("renders the router on an initial session outage instead of leaving public routes blank", () => {
    Object.assign(state,{data:null,isPending:false,error:{status:503}});
    const client=new QueryClient();
    render(<QueryClientProvider client={client}><SessionQueryBoundary><p>Public route</p></SessionQueryBoundary></QueryClientProvider>);
    expect(screen.getByText("Public route")).toBeInTheDocument();
  });
  it("retains drafts/cache on temporary failure and clears both before another owner renders", () => {
    Object.assign(state, { data: { user: { id: "owner-a" } }, isPending: false, error: null });
    const client = new QueryClient();
    const app = <QueryClientProvider client={client}><SessionQueryBoundary><PrivateDraft /></SessionQueryBoundary></QueryClientProvider>;
    const view = render(app);
    fireEvent.change(screen.getByLabelText("Private draft"), { target: { value: "Owner A private draft" } });
    client.setQueryData(["private-channel"], "Owner A private channel");
    Object.assign(state, { data: null, error: { status: 503 } });
    view.rerender(<QueryClientProvider client={client}><SessionQueryBoundary><PrivateDraft /></SessionQueryBoundary></QueryClientProvider>);
    expect(screen.getByLabelText("Private draft")).toHaveValue("Owner A private draft");
    expect(client.getQueryData(["private-channel"])).toBe("Owner A private channel");
    Object.assign(state, { data: { user: { id: "owner-b" } }, error: null });
    view.rerender(<QueryClientProvider client={client}><SessionQueryBoundary><PrivateDraft /></SessionQueryBoundary></QueryClientProvider>);
    expect(screen.getByLabelText("Private draft")).toHaveValue("");
    expect(screen.queryByText("Owner A private channel")).not.toBeInTheDocument();
    expect(client.getQueryData(["private-channel"])).toBeUndefined();
    client.setQueryData(["private-channel"], "Owner B private channel");
    Object.assign(state, { data: null, error: { status: 401 } });
    view.rerender(<QueryClientProvider client={client}><SessionQueryBoundary><PrivateDraft /></SessionQueryBoundary></QueryClientProvider>);
    expect(client.getQueryData(["private-channel"])).toBeUndefined();
  });
});

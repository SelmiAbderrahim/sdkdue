import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { reactI18nextMock } from "@/test/i18n-mock";
import { ForgotPasswordPage } from "@/components/auth/forgot-password-page";
import { Route as LoginRoute } from "./login";
import { Route as SignupRoute } from "./signup";
const request = vi.hoisted(() => vi.fn());
const success = vi.hoisted(() => vi.fn());
const search = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock("react-i18next", () => reactI18nextMock());
vi.mock("@/lib/auth-client", () => ({ authClient: { requestPasswordReset: request }, useSession: () => ({ data: null, isPending: false }) }));
vi.mock("@/lib/toast", () => ({ toast: { success } }));
vi.mock("react-helmet-async", () => ({ Helmet: () => null }));
vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (config: { component: () => ReactNode }) => ({ options: config, useSearch: () => search.current }), Link: ({ children }: { children: ReactNode }) => <a>{children}</a>, useNavigate: () => vi.fn() }));
describe("privacy-aware recovery", () => {
  it("keeps the email and exposes a returned transport error without a false success", async () => {
    request.mockResolvedValueOnce({ error: { status: 503, message: "private provider details" } });
    render(<ForgotPasswordPage />);
    fireEvent.change(screen.getByLabelText("auth:fields.email"), { target: { value: "fixture@example.invalid" } });
    fireEvent.submit(document.querySelector("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent("auth:forgot.error");
    expect(screen.getByLabelText("auth:fields.email")).toHaveValue("fixture@example.invalid");
    expect(document.body).not.toHaveTextContent("private provider details");
    expect(success).not.toHaveBeenCalled();
    request.mockResolvedValueOnce({ data: { status: true }, error: null });
    fireEvent.submit(document.querySelector("form")!);
    await waitFor(() => expect(success).toHaveBeenCalledWith("auth:forgot.success"));
  });
  it("names a rate limit instead of a generic failure", async () => {
    request.mockResolvedValueOnce({ error: { status: 429 } });
    render(<ForgotPasswordPage />);
    fireEvent.change(screen.getByLabelText("auth:fields.email"), { target: { value: "fixture@example.invalid" } });
    fireEvent.submit(document.querySelector("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent("auth:ux.rateLimited");
  });
});
describe("sign-in and sign-up for SDKDue", () => {
  const pages = [["login", LoginRoute], ["signup", SignupRoute]] as const;
  it.each(pages)("%s shows one h1, the value panel after the form in the DOM", (page, route) => {
    search.current = {};
    const Page = route.options.component!;
    render(<Page />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(`auth:${page}.title`);
    const aside = screen.getByRole("complementary", { hidden: true });
    expect(aside).toHaveTextContent(`auth:${page}.valueTitle`);
    expect(document.querySelector("form")!.compareDocumentPosition(aside) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

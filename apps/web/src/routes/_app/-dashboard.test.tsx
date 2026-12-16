import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const navigate = vi.hoisted(() => vi.fn());
const search = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
const captured = vi.hoisted(() => ({
	options: undefined as undefined | { validateSearch: (value: Record<string, unknown>) => Record<string, unknown>; component: () => JSX.Element; loader: () => unknown },
}));
vi.mock("@tanstack/react-router", () => ({
	createFileRoute: () => (options: NonNullable<typeof captured.options>) => {
		captured.options = options;
		return { useSearch: () => search.value, options };
	},
	useNavigate: () => navigate,
}));
const loadRouteNamespaces = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("@/lib/route-namespaces", () => ({ loadRouteNamespaces }));
const pageProps = vi.hoisted(() => ({ value: undefined as undefined | { search: Record<string, unknown>; onSearchChange: (next: Record<string, unknown>) => void } }));
vi.mock("@/components/portfolio/portfolio-page", () => ({
	PortfolioPage: (props: NonNullable<typeof pageProps.value>) => {
		pageProps.value = props;
		return <p>portfolio page</p>;
	},
}));

await import("./dashboard");
beforeEach(() => navigate.mockClear());

describe("/dashboard route", () => {
	it("loads the portfolio namespace before rendering", async () => {
		await captured.options!.loader();
		expect(loadRouteNamespaces).toHaveBeenCalledWith(["portfolio"]);
	});

	it("validates the URL and writes every change with replace, defaults left out", () => {
		expect(captured.options!.validateSearch({ sort: "status", page: "2", status: ["due"] })).toMatchObject({ sort: undefined, page: 2, status: ["due"] });
		search.value = { q: "notes" };
		const Page = captured.options!.component;
		render(<Page />);
		expect(screen.getByText("portfolio page")).toBeInTheDocument();
		expect(pageProps.value!.search).toEqual({ q: "notes" });
		pageProps.value!.onSearchChange({ q: "notes", sort: "status", dir: "desc", page: 1 });
		expect(navigate).toHaveBeenLastCalledWith({ to: "/dashboard", search: expect.objectContaining({ q: "notes", sort: undefined, dir: "desc", page: undefined }), replace: true, resetScroll: false });
	});
});

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const { captured, loadRouteNamespaces, navigate } = vi.hoisted(() => ({
	navigate: vi.fn(),
	captured: [] as { path: string; loader: () => unknown; component: () => JSX.Element }[],
	loadRouteNamespaces: vi.fn(async () => undefined),
}));
vi.mock("@tanstack/react-router", () => ({
	createFileRoute: (path: string) => (options: { loader: () => unknown; component: () => JSX.Element }) => {
		captured.push({ path, ...options });
		return { useParams: () => ({ topic: "csv" }), useSearch: () => ({ q: "csv" }), options };
	},
	useNavigate: () => navigate,
}));
vi.mock("@/lib/route-namespaces", () => ({ loadRouteNamespaces }));
vi.mock("@/components/help/help-index", () => ({
	HelpIndexPage: ({ q, onQueryChange }: { q?: string; onQueryChange: (value: string) => void }) => (
		<button type="button" onClick={() => onQueryChange("  ")}>help index {q}</button>
	),
}));
vi.mock("@/components/help/help-topic-page", () => ({ HelpTopicPage: ({ topic }: { topic: string }) => <p>topic {topic}</p> }));

await import("./dashboard_.help");
await import("./dashboard_.help_.$topic");

describe("help routes", () => {
	it("loads the help words and renders the index", async () => {
		const index = captured.find((route) => route.path === "/_app/dashboard_/help")!;
		await index.loader();
		expect(loadRouteNamespaces).toHaveBeenCalledWith(["help"]);
		const Index = index.component;
		render(<Index />);
		// `?q=` reaches the page, and an empty term leaves the URL clean, replacing the entry.
		screen.getByRole("button", { name: "help index csv" }).click();
		expect(navigate).toHaveBeenCalledWith({ to: "/dashboard/help", search: {}, replace: true, resetScroll: false });
		const options = (index as unknown as { validateSearch: (search: Record<string, unknown>) => unknown }).validateSearch;
		expect(options({ q: " rules " })).toEqual({ q: "rules" });
	});

	it("passes the topic from the URL and loads the CI words too", async () => {
		const topic = captured.find((route) => route.path === "/_app/dashboard_/help_/$topic")!;
		await topic.loader();
		expect(loadRouteNamespaces).toHaveBeenLastCalledWith(["help", "apiKeys"]);
		const Topic = topic.component;
		render(<Topic />);
		expect(screen.getByText("topic csv")).toBeInTheDocument();
	});
});

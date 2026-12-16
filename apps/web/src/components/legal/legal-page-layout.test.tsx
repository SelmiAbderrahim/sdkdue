import type { ReactNode } from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LegalPageLayout } from "./legal-page-layout";

vi.mock("react-helmet-async", () => ({
	Helmet: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/public/public-layout", () => ({
	PublicLayout: ({ hero, children }: { hero?: ReactNode; children?: ReactNode }) => <main>{hero}{children}</main>,
}));
vi.mock("@/components/public/masthead", () => ({
	Masthead: () => <header data-testid="header" />,
}));
vi.mock("@/components/landing/primitives", () => ({
	Container: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));
vi.mock("./legal-section", () => ({
	LegalSection: ({ children }: { children?: ReactNode }) => (
		<section>{children}</section>
	),
}));

afterEach(cleanup);

describe("LegalPageLayout", () => {
	it("emits a self-canonical, OG tags, and BreadcrumbList JSON-LD", () => {
		render(
			<LegalPageLayout
				slug="cookies"
				title="Cookie Policy"
				metaTitle="Cookie Policy"
				metaDescription="How SDKDue uses cookies."
				tocLabel="Contents"
				sections={[{ id: "intro", title: "Intro", body: <p>Body</p> }]}
			/>,
		);

		expect(document.querySelector('link[rel="canonical"]')).toHaveAttribute(
			"href",
			"http://localhost:3620/cookies",
		);
		expect(document.querySelector('meta[property="og:title"]')).toHaveAttribute(
			"content",
			"Cookie Policy | SDKDue",
		);

		const breadcrumb = Array.from(
			document.querySelectorAll('script[type="application/ld+json"]'),
		)
			.map((s) => JSON.parse(s.textContent ?? "{}") as Record<string, any>)
			.flatMap((b) => (b["@graph"] as Record<string, any>[] | undefined) ?? [b])
			.find((b) => b["@type"] === "BreadcrumbList");
		expect(breadcrumb?.itemListElement[1].name).toBe("Cookie Policy");
		expect(breadcrumb?.itemListElement[1].item).toBe("http://localhost:3620/cookies");
	});
});

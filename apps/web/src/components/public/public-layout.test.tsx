import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { reactI18nextMock } from "@/test/i18n-mock";
import { PublicLayout } from "./public-layout";

vi.mock("react-i18next", () => reactI18nextMock());
vi.mock("react-helmet-async", () => ({ Helmet: () => null }));
vi.mock("./use-public-reveal", () => ({ usePublicReveal: () => undefined }));
vi.mock("./public-footer", () => ({ PublicFooter: () => <footer><a href="/privacy">Privacy</a></footer> }));
vi.mock("./masthead", () => ({ Masthead: () => <header><a href="/">Home</a><a href="/guide">Guide</a></header> }));

afterEach(() => { document.documentElement.dir = "ltr"; });

describe.each(["ltr", "rtl"])("public skip link (%s)", dir => {
	it("is the first tab stop, before the masthead", async () => {
		document.documentElement.dir = dir;
		render(<PublicLayout><h1>Title</h1></PublicLayout>);
		await userEvent.tab();
		const skip = screen.getByRole("link", { name: "nav.skip" });
		expect(skip).toHaveFocus();
		expect(skip).toHaveAttribute("href", "#main");
	});

	it("points at a focusable main landmark that holds the page content", () => {
		document.documentElement.dir = dir;
		render(<PublicLayout hero={<section>Hero</section>}><h1>Title</h1></PublicLayout>);
		const main = screen.getByRole("main");
		expect(main).toHaveAttribute("id", "main");
		expect(main).toHaveAttribute("tabindex", "-1");
		expect(main).toHaveTextContent("Hero");
		expect(main).toHaveTextContent("Title");
		expect(document.querySelectorAll("a.pp-skip")).toHaveLength(1);
	});
});

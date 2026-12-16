import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SidebarScroll, edgeStyle, nearestScrollTop } from "./sidebar-scroll";

describe("nearestScrollTop", () => {
	const frame = { top: 100, bottom: 600, scrollTop: 0 };
	it("leaves a fully visible link where it is, so the first heading stays in view", () => {
		expect(nearestScrollTop(frame, { top: 120, bottom: 164 })).toBeNull();
		expect(nearestScrollTop(frame, { top: 556, bottom: 600 })).toBeNull();
	});
	it("moves the least distance to show a link below or above", () => {
		expect(nearestScrollTop(frame, { top: 590, bottom: 634 })).toBe(34);
		expect(nearestScrollTop({ ...frame, scrollTop: 200 }, { top: 80, bottom: 124 })).toBe(180);
	});
	it("never pushes a link taller than the frame past its top", () => {
		expect(nearestScrollTop(frame, { top: 300, bottom: 900 })).toBe(200);
	});
});

describe("edgeStyle", () => {
	it("draws a static hairline on each side with more links, and none when the list fits", () => {
		expect(edgeStyle({ above: false, below: false })).toEqual({});
		expect(edgeStyle({ above: true, below: false }).boxShadow).toBe("inset 0 1px 0 hsl(var(--input))");
		expect(edgeStyle({ above: true, below: true }).boxShadow).toBe("inset 0 1px 0 hsl(var(--input)), inset 0 -1px 0 hsl(var(--input))");
	});
});

describe("SidebarScroll", () => {
	it("marks the sides with more content and nothing when the list fits", () => {
		const { container } = render(<SidebarScroll active="/dashboard"><p>links</p></SidebarScroll>);
		const scroll = container.querySelector("[data-sidebar-scroll]")!;
		expect(scroll).not.toHaveAttribute("data-more-above");
		expect(scroll).not.toHaveAttribute("data-more-below");
	});
});

import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PackageName } from "./package-name";

describe("PackageName", () => {
	it("offers a line break only after each dot and keeps the copied text exact", () => {
		const { container } = render(<PackageName value="com.sdkdue.two" />);
		const name = container.querySelector("[data-package-name]")!;
		expect(name.textContent).toBe("com.sdkdue.two");
		expect(name.querySelectorAll("wbr")).toHaveLength(2);
		expect(name.innerHTML).toBe("com.<wbr>sdkdue.<wbr>two");
		expect(name).toHaveAttribute("dir", "ltr");
		expect(name).toHaveClass("data", "break-words");
		expect(name).not.toHaveClass("break-all");
	});
	it("draws a name without dots as it is", () => {
		const { container } = render(<PackageName value="localonly" />);
		expect(container.querySelector("[data-package-name]")!.innerHTML).toBe("localonly");
	});
});

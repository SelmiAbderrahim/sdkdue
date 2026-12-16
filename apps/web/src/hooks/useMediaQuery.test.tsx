import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useMediaQuery } from "./useMediaQuery";

afterEach(() => vi.unstubAllGlobals());

describe("useMediaQuery", () => {
	it("follows the query and stops listening on unmount", () => {
		let matches = false;
		let change = () => {};
		const removeEventListener = vi.fn();
		vi.stubGlobal("matchMedia", () => ({ get matches() { return matches; }, addEventListener: (_: string, listener: () => void) => { change = listener; }, removeEventListener }));
		const { result, unmount } = renderHook(() => useMediaQuery("(min-width: 1px)"));
		expect(result.current).toBe(false);
		act(() => {
			matches = true;
			change();
		});
		expect(result.current).toBe(true);
		unmount();
		expect(removeEventListener).toHaveBeenCalled();
	});

	it("is false where the browser cannot match media", () => {
		vi.stubGlobal("matchMedia", undefined);
		const { result, unmount } = renderHook(() => useMediaQuery("(min-width: 1px)"));
		expect(result.current).toBe(false);
		unmount();
	});
});

import { renderHook } from "@testing-library/react";
import { expect, it } from "vitest";

import { pageTitle, usePageTitle } from "./useDocumentTitle";

it("joins a page and its view with an em dash and leaves a page without views alone", () => {
	expect(pageTitle("Billing", "Overview")).toBe("Billing — Overview");
	expect(pageTitle("Channels")).toBe("Channels");
	expect(pageTitle(undefined, "Overview")).toBeUndefined();
});

it("sets the document title through the one helper", () => {
	const { rerender } = renderHook(({ view }) => usePageTitle("Acme App", view), { initialProps: { view: "Overview" } });
	expect(document.title).toBe("Acme App — Overview | SDKDue");
	rerender({ view: "History" });
	expect(document.title).toBe("Acme App — History | SDKDue");
});

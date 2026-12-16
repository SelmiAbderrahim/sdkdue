// The shell skeleton's group sizes are the navigation's own, so the two cannot drift.
import { expect, it } from "vitest";

import { ACCOUNT_NAV, PRODUCT_NAV } from "./app-navigation";
import { NAVIGATION_SHAPE } from "./app-navigation-shape";

it("equals the product groups and the account links that always stand", () => {
	expect(NAVIGATION_SHAPE).toEqual([...PRODUCT_NAV.map(({ items }) => items.length), ACCOUNT_NAV.filter((item) => item.always).length]);
});

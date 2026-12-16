import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import { removeCachedRows } from "./optimistic-cache";

describe("removeCachedRows", () => {
	it("hides the matching rows and restores only those", async () => {
		const client = new QueryClient();
		client.setQueryData(["rows"], [{ id: 1 }, { id: 2 }]);
		const undo = await removeCachedRows<{ id: number }>(client, ["rows"], (row) => row.id === 1);
		expect(client.getQueryData(["rows"])).toEqual([{ id: 2 }]);
		client.setQueryData(["rows"], [{ id: 2 }, { id: 3 }]);
		undo();
		expect(client.getQueryData(["rows"])).toEqual([{ id: 2 }, { id: 3 }, { id: 1 }]);
	});

	it("does nothing to restore when the list was never loaded", async () => {
		const client = new QueryClient();
		const undo = await removeCachedRows<{ id: number }>(client, ["rows"], () => true);
		undo();
		expect(client.getQueryData(["rows"])).toBeUndefined();
	});

	it("puts the earlier list back when the cache was dropped meanwhile", async () => {
		const client = new QueryClient();
		client.setQueryData(["rows"], [{ id: 1 }, { id: 2 }]);
		const undo = await removeCachedRows<{ id: number }>(client, ["rows"], (row) => row.id === 1);
		client.removeQueries({ queryKey: ["rows"] });
		undo();
		expect(client.getQueryData(["rows"])).toEqual([{ id: 1 }, { id: 2 }]);
	});
});

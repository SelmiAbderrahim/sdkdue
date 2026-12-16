import type { QueryClient, QueryKey } from "@tanstack/react-query";

/** Cancel stale reads before hiding rows; the returned undo restores only this operation's rows. */
export async function removeCachedRows<T>(client: QueryClient, key: QueryKey, matches: (row: T) => boolean) {
	await client.cancelQueries({ queryKey: key });
	const previous = client.getQueryData<T[]>(key);
	client.setQueryData<T[]>(key, (rows) => rows?.filter((row) => !matches(row)));
	return () => {
		if (!previous) return;
		client.setQueryData<T[]>(key, (rows) => (rows ? [...rows.filter((row) => !matches(row)), ...previous.filter(matches)] : previous));
	};
}

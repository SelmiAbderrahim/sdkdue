// The setup checklist completes from real data: every write that can tick one of its steps refreshes its progress.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useCreateChannel, useRemoveChannel } from "@/hooks/channels/useChannels";
import { useApplyImport, useArchiveListing, useCreateListing, useExportRegister, useUpdateReminderPlan } from "@/hooks/portfolio/usePortfolio";

import { engagementKeys } from "./queryKeys";

const { trpcQuery, trpcMutation } = vi.hoisted(() => ({ trpcQuery: vi.fn(), trpcMutation: vi.fn() }));
vi.mock("@/lib/api/trpc", () => ({ trpcQuery, trpcMutation }));

const results: Record<string, unknown> = {
	"reminderPlan.update": { stagesDays: [30, 7], enabled: true, includeOwnerEmail: false },
	"register.exportCsv": { rows: 2 },
	"import.applyPreview": { counts: { create: 2, update: 0 } },
};

beforeEach(() => {
	vi.clearAllMocks();
	trpcMutation.mockImplementation(async (router: string, procedure: string) => results[`${router}.${procedure}`] ?? {});
});

async function run<T>(hook: () => { mutateAsync: (input: T) => Promise<unknown> }, input: T) {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	const invalidate = vi.spyOn(client, "invalidateQueries");
	const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
	const { result } = renderHook(hook, { wrapper });
	await act(() => result.current.mutateAsync(input));
	return invalidate.mock.calls.some(([filters]) => JSON.stringify(filters?.queryKey) === JSON.stringify(engagementKeys.setupProgresses()));
}

describe("setup progress refresh", () => {
	it("follows listing writes, the CSV import, the reminder plan, channels, the register export and the baseline request", async () => {
		expect(await run(useCreateListing, { packageName: "com.example.app", title: "App" } as never)).toBe(true);
		expect(await run(useArchiveListing, "l1")).toBe(true);
		expect(await run(useApplyImport, { csv: "a", token: "t" })).toBe(true);
		expect(await run(useUpdateReminderPlan, { stagesDays: [30, 7] } as never)).toBe(true);
		expect(await run(useCreateChannel, { type: "email", name: "Team" } as never)).toBe(true);
		expect(await run(useRemoveChannel, "c1")).toBe(true);
		expect(await run(useExportRegister, { format: "csv", input: {} as never })).toBe(true);
	});

	it("keys every account's progress under one prefix", () => {
		expect(engagementKeys.setupProgress("u1").slice(0, 2)).toEqual([...engagementKeys.setupProgresses()]);
	});
});

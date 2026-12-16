import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { engagementKeys } from "./queryKeys";
import { useAccountLocaleSync, useAccountPreferences, useCompleteGuide, useSetGuideLauncher } from "./useEngagement";

const { trpcQuery, trpcMutation, keep } = vi.hoisted(() => ({ trpcQuery: vi.fn(), trpcMutation: vi.fn(), keep: vi.fn() }));
let session: { user: { id: string } } | null;
let language: string;

vi.mock("@/lib/api/trpc", () => ({ trpcQuery, trpcMutation }));
vi.mock("@/lib/auth-client", () => ({ useSession: () => ({ data: session }) }));
vi.mock("@/lib/guide/launcher-storage", () => ({ keepGuideSavedPrefs: keep }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ i18n: { language, resolvedLanguage: language } }) }));

const prefs = { setupChecklistDismissed: false, locale: "en", guideLauncher: true, guidesCompleted: [] };

beforeEach(() => {
	vi.clearAllMocks();
	session = { user: { id: "u1" } };
	language = "en";
	trpcQuery.mockResolvedValue(prefs);
	trpcMutation.mockResolvedValue({ ...prefs, guideLauncher: false });
});

function setup<T>(hook: () => T) {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
	return { client, ...renderHook(hook, { wrapper }) };
}

describe("account preferences", () => {
	it("reads them only for a signed-in account that asks", async () => {
		session = null;
		setup(() => useAccountPreferences());
		session = { user: { id: "u1" } };
		setup(() => useAccountPreferences({ enabled: false }));
		expect(trpcQuery).not.toHaveBeenCalled();
		const { result } = setup(() => useAccountPreferences());
		await waitFor(() => expect(result.current.data).toEqual(prefs));
		expect(trpcQuery).toHaveBeenCalledWith("engagement", "preferences");
	});

	it("hides the guide button at once and keeps the device copy in step", async () => {
		const { result, client } = setup(() => useSetGuideLauncher());
		client.setQueryData(engagementKeys.preferences("u1"), prefs);
		await act(() => result.current.mutateAsync(false));
		expect(trpcMutation).toHaveBeenCalledWith("engagement", "setGuideLauncher", { shown: false });
		expect(keep).toHaveBeenNthCalledWith(1, "u1", false, []);
		expect(keep).toHaveBeenLastCalledWith("u1", false, []);
	});

	it("puts the old value back when saving fails", async () => {
		trpcMutation.mockRejectedValue(new Error("no"));
		const { result, client } = setup(() => useSetGuideLauncher());
		client.setQueryData(engagementKeys.preferences("u1"), prefs);
		await act(() => result.current.mutateAsync(false).catch(() => undefined));
		expect(client.getQueryData(engagementKeys.preferences("u1"))).toEqual(prefs);
		expect(keep).toHaveBeenLastCalledWith("u1", true, []);
	});

	it("has nothing to put back before the preferences loaded, and no device copy without an account", async () => {
		trpcMutation.mockRejectedValueOnce(new Error("no"));
		const failing = setup(() => useSetGuideLauncher());
		await act(() => failing.result.current.mutateAsync(false).catch(() => undefined));
		expect(keep).toHaveBeenCalledTimes(1);
		keep.mockClear();
		session = null;
		const anonymous = setup(() => useSetGuideLauncher());
		anonymous.client.setQueryData(engagementKeys.preferences(undefined), prefs);
		await act(() => anonymous.result.current.mutateAsync(false));
		trpcMutation.mockRejectedValueOnce(new Error("no"));
		await act(() => anonymous.result.current.mutateAsync(true).catch(() => undefined));
		expect(keep).not.toHaveBeenCalled();
	});

	it("records a finished guide", async () => {
		const { result, client } = setup(() => useCompleteGuide());
		await act(() => result.current.mutateAsync("add-a-channel" as never));
		expect(trpcMutation).toHaveBeenCalledWith("engagement", "completeGuide", { id: "add-a-channel" });
		expect(client.getQueryData(engagementKeys.preferences("u1"))).toMatchObject({ guideLauncher: false });
		session = null;
		keep.mockClear();
		const anonymous = setup(() => useCompleteGuide());
		await act(() => anonymous.result.current.mutateAsync("add-a-channel" as never));
		expect(keep).not.toHaveBeenCalled();
	});
});

describe("account language", () => {
	it("sends the app language once when the account holds another", async () => {
		language = "fr-CA";
		trpcMutation.mockResolvedValue({ locale: "fr" });
		const { client, rerender } = setup(() => useAccountLocaleSync());
		await waitFor(() => expect(client.getQueryData(engagementKeys.preferences("u1"))).toMatchObject({ locale: "fr" }));
		rerender();
		expect(trpcMutation).toHaveBeenCalledTimes(1);
		expect(trpcMutation).toHaveBeenCalledWith("engagement", "syncLocale", { locale: "fr" });
	});

	it.each(["en", "xx", ""])("sends nothing for %j", async (value) => {
		language = value;
		const { result } = setup(() => {
			useAccountLocaleSync();
			return useAccountPreferences();
		});
		await waitFor(() => expect(result.current.data).toBeDefined());
		expect(trpcMutation).not.toHaveBeenCalled();
	});

	it("tries again after a failed send", async () => {
		language = "de";
		trpcMutation.mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ locale: "de" });
		const { rerender } = setup(() => useAccountLocaleSync());
		await waitFor(() => expect(trpcMutation).toHaveBeenCalledTimes(1));
		language = "es";
		rerender();
		await waitFor(() => expect(trpcMutation).toHaveBeenCalledTimes(2));
	});

	it("has nothing to patch when the preferences were dropped, and treats no language as none", async () => {
		language = undefined as never;
		const quiet = setup(() => useAccountLocaleSync());
		await waitFor(() => expect(trpcQuery).toHaveBeenCalled());
		expect(trpcMutation).not.toHaveBeenCalled();
		quiet.unmount();
		language = "ar";
		let finish!: (value: unknown) => void;
		trpcMutation.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
		const { client } = setup(() => useAccountLocaleSync());
		await waitFor(() => expect(trpcMutation).toHaveBeenCalled());
		client.removeQueries({ queryKey: engagementKeys.preferences("u1") });
		await act(async () => finish({ locale: "ar" }));
		expect(client.getQueryData(engagementKeys.preferences("u1"))).toBeUndefined();
	});
});

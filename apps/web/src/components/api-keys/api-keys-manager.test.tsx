import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { reactI18nextMock } from "@/test/i18n-mock";
import type { ApiKey } from "@/types/apiKey";

import { ApiKeysManager } from "./api-keys-manager";

vi.mock("react-i18next", () => reactI18nextMock());

vi.mock("@tanstack/react-router", () => ({
	Link: ({ children, to, params, ...rest }: { children?: React.ReactNode; to: string; params?: unknown }) => {
		void params;
		return <a href={to} {...rest}>{children}</a>;
	},
}));

const keysResult = {
	data: undefined as ApiKey[] | undefined,
	isLoading: false,
	error: null as Error | null,
	refetch: vi.fn(),
};
const removal = { mutate: vi.fn(), isPending: false, error: null as Error | null };

vi.mock("@/hooks/apiKeys/useApiKeys", () => ({
	useApiKeys: () => keysResult,
  useRemoveApiKey: () => removal,
}));

vi.mock("./create-api-key-dialog", () => ({
	CreateApiKeyDialog: ({ open }: { open: boolean }) =>
		open ? <div data-testid="create-dialog">create-open</div> : null,
}));

vi.mock("./revoke-api-key-dialog", () => ({
	RevokeApiKeyDialog: ({
		open,
		apiKey,
		onOpenChange,
	}: {
		open: boolean;
		apiKey: ApiKey | null;
		onOpenChange: (open: boolean) => void;
	}) =>
		open ? (
			<div data-testid="revoke-dialog">
				{apiKey?.name}
				<button type="button" onClick={() => onOpenChange(false)}>
					close-revoke
				</button>
			</div>
		) : null,
}));

const key = (id: string, overrides: Partial<ApiKey> = {}): ApiKey => ({
	apiKeyId: id,
	name: `Key ${id}`,
	scope: "full", keyPrefix: "sdk_abcd",
	lastUsedAt: null,
	expiresAt: null,
	revokedAt: null,
	createdAt: "2026-06-01T00:00:00.000Z",
	...overrides,
});

beforeEach(() => {
	vi.clearAllMocks();
	keysResult.data = undefined;
	keysResult.isLoading = false;
	keysResult.error = null;
	removal.error = null;
});

describe("ApiKeysManager — page", () => {
	it("shows the heading, the create action and the way to the documentation for every account", () => {
		keysResult.data = [];
		render(<ApiKeysManager />);
		expect(screen.getByRole("heading", { level: 1, name: "title" })).toBeInTheDocument();
		expect(screen.getAllByRole("button", { name: /create\.button/ }).length).toBeGreaterThan(0);
		expect(screen.getByText("list.empty")).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "docsLink" })).toHaveAttribute("href", "/dashboard/api-docs");
		expect(document.querySelector('[data-help-link="ci"]')).not.toBeNull();
	});
});

describe("ApiKeysManager — manager", () => {
	it("shows revoked keys with removal instead of revocation", () => {
		keysResult.data = [key("revoked", { revokedAt: "2026-10-16T12:00:00Z" }), key("expired", { expiresAt: "2020-01-01T00:00:00Z" }), key("active")];
		render(<ApiKeysManager />);
		expect(screen.getByText("Key revoked")).toBeInTheDocument();
		expect(screen.getByText("revoked")).toBeInTheDocument();
		expect(screen.getByText("expired")).toBeInTheDocument();
		expect(screen.getAllByRole("button", { name: /^revoke\.button / })).toHaveLength(1);
		expect(screen.getByRole("button", { name: "revoke.button Key active" })).toBeInTheDocument();
		expect(screen.getAllByRole("row")[1]).toHaveTextContent("Key active");
		expect(screen.getByRole("button", { name: /^remove / })).toBeInTheDocument();
		expect(screen.getAllByRole("button", { name: /create\.button/ })).toHaveLength(1);
	});

	it("never says a revoked key has no expiry", () => {
		keysResult.data = [key("revoked", { revokedAt: "2026-10-16T12:00:00Z" }), key("active")];
		render(<ApiKeysManager />);
		const revokedRow = screen.getAllByRole("row").find((row) => row.textContent?.includes("Key revoked"))!;
		expect(revokedRow).not.toHaveTextContent("permissions.noExpiry");
		expect(revokedRow.querySelector("[data-key-expiry]")).toBeNull();
		const activeRow = screen.getAllByRole("row").find((row) => row.textContent?.includes("Key active"))!;
		expect(activeRow).toHaveTextContent("permissions.noExpiry");
	});

	it("renders the ruled keys table with the key prefix in mono and a never-used date", () => {
		keysResult.data = [key("k1", { name: "CI" }), key("k2", { name: "Deploy", lastUsedAt: "2026-06-02T00:00:00.000Z" })];
		render(<ApiKeysManager />);
		expect(screen.getByRole("table", { name: "title" })).toHaveClass("ledger-table");
		expect(screen.getByText("CI")).toBeInTheDocument();
		expect(screen.getAllByText("list.never")).toHaveLength(1);
		expect(screen.getAllByText("sdk_abcd…")[0]).toHaveAttribute("dir", "ltr");
	});

	it("renders the empty state when there are no keys", () => {
		keysResult.data = [];
		render(<ApiKeysManager />);
		expect(screen.getByText("list.empty")).toBeInTheDocument();
	});

	it("shows skeletons while the keys list loads", () => {
		keysResult.isLoading = true;
		render(<ApiKeysManager />);
		expect(screen.queryByText("list.empty")).not.toBeInTheDocument();
		expect(document.querySelector("[data-keys-loading]")).not.toBeNull();
	});

	it("opens the create dialog", async () => {
		const user = userEvent.setup();
		keysResult.data = [];
		render(<ApiKeysManager />);
		await user.click(screen.getAllByRole("button", { name: /create\.button/ })[0]!);
		expect(screen.getByTestId("create-dialog")).toBeInTheDocument();
	});

	it("opens the revoke dialog for a row", async () => {
		const user = userEvent.setup();
		keysResult.data = [key("k1", { name: "Prod" })];
		render(<ApiKeysManager />);
		await user.click(screen.getByRole("button", { name: /^revoke\.button / }));
		expect(screen.getByTestId("revoke-dialog")).toHaveTextContent("Prod");
	});

	it("clears the selected key when the revoke dialog closes", async () => {
		const user = userEvent.setup();
		keysResult.data = [key("k1", { name: "Prod" })];
		render(<ApiKeysManager />);
		await user.click(screen.getByRole("button", { name: /^revoke\.button / }));
		await user.click(screen.getByRole("button", { name: "close-revoke" }));
		expect(screen.queryByTestId("revoke-dialog")).not.toBeInTheDocument();
	});
});

it("offers only the empty-state Create action when no keys exist", async () => {
	keysResult.data = [];
	render(<ApiKeysManager />);
	const header = screen.getByRole("heading", { name: "title" }).closest("header")!;
	expect(within(header).queryByRole("button", { name: "create.button" })).not.toBeInTheDocument();
	const empty = screen.getByText("list.empty").parentElement!;
	await userEvent.click(within(empty).getByRole("button", { name: "create.button" }));
	expect(screen.getByTestId("create-dialog")).toBeInTheDocument();
});

it("removes a revoked key and reports a failed removal", async () => {
	keysResult.data = [key("gone", { revokedAt: "2026-10-16T12:00:00Z" })];
	removal.error = new Error("no");
	render(<ApiKeysManager />);
	expect(screen.getByRole("alert")).toHaveTextContent("removeError");
	await userEvent.click(screen.getByRole("button", { name: "remove Key gone" }));
	expect(removal.mutate).toHaveBeenCalledWith("gone");
});

it("offers Retry after a failed load and reloads the keys", async () => {
	keysResult.error = new Error("down");
	render(<ApiKeysManager />);
	expect(screen.getByRole("alert")).toHaveTextContent("loadError");
	expect(screen.queryByText("list.empty")).not.toBeInTheDocument();
	await userEvent.click(screen.getByRole("button", { name: "common:actions.retry" }));
	expect(keysResult.refetch).toHaveBeenCalled();
});

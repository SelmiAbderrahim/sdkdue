import type { NextFunction, Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import type { ResolvedApiKey } from "../services/api-keys/api-key-service";
import { apiKeyAuth, requireApiAccess } from "./middleware";

function mockRes() {
	const state = {
		statusCode: 0,
		body: undefined as unknown,
		headers: {} as Record<string, string>,
	};
	const res = {
		setHeader(name: string, value: string) {
			state.headers[name] = value;
		},
		status(code: number) {
			state.statusCode = code;
			return res;
		},
		json(body: unknown) {
			state.body = body;
			return res;
		},
	} as unknown as Response;
	return { res, state };
}

function mockReq(overrides: Partial<Request> = {}): Request {
	return { headers: {}, ...overrides } as unknown as Request;
}

const resolveOk: ResolvedApiKey = {
	ok: true,
	user: { id: "user_1" },
	apiAccess: "full",
	apiKeyId: "key_1",
};

/** No Bearer token: how to send one. */
const MISSING_KEY = { error: { code: "unauthorized", message: "Add your API key to the Authorization header: Bearer sdk_…." } };

describe("apiKeyAuth", () => {
	it("401s when the Authorization header is missing", async () => {
		const { res, state } = mockRes();
		const next = vi.fn();
		const resolve = vi.fn();
		await apiKeyAuth({ resolve })(mockReq(), res, next as NextFunction);
		expect(state.statusCode).toBe(401);
		expect((state.body as { error: { code: string } }).error.code).toBe(
			"unauthorized",
		);
		expect((state.body as { error: { message: string } }).error.message).toMatch(/^Add your API key/);
		expect(next).not.toHaveBeenCalled();
		expect(resolve).not.toHaveBeenCalled();
	});

	it("401s when the scheme is not Bearer", async () => {
		const { res, state } = mockRes();
		const next = vi.fn();
		await apiKeyAuth({ resolve: vi.fn() })(
			mockReq({ headers: { authorization: "Basic abc" } as never }),
			res,
			next as NextFunction,
		);
		expect(state.statusCode).toBe(401);
		expect(state.body).toEqual(MISSING_KEY);
		expect(next).not.toHaveBeenCalled();
	});

	it.each(["bearer sdk_abc", "BEARER sdk_abc", "Bearer \t sdk_abc "])("accepts the scheme case-insensitively: %j", async (authorization) => {
		const { res } = mockRes();
		const next = vi.fn();
		const resolve = vi.fn().mockResolvedValue({ ok: true, user: { id: "u" }, apiAccess: "full", apiKeyId: "k" });
		await apiKeyAuth({ resolve })(mockReq({ headers: { authorization } as never }), res, next as NextFunction);
		expect(resolve).toHaveBeenCalledWith("sdk_abc");
		expect(next).toHaveBeenCalled();
	});

	it("401s when the Authorization header carries more than one token", async () => {
		const { res, state } = mockRes();
		const next = vi.fn();
		await apiKeyAuth({ resolve: vi.fn() })(mockReq({ headers: { authorization: "Bearer sdk_a sdk_b" } as never }), res, next as NextFunction);
		expect(state.statusCode).toBe(401);
		expect(state.body).toEqual(MISSING_KEY);
		expect(next).not.toHaveBeenCalled();
	});

	it("401s when the Bearer token is empty", async () => {
		const { res, state } = mockRes();
		const next = vi.fn();
		await apiKeyAuth({ resolve: vi.fn() })(
			mockReq({ headers: { authorization: "Bearer    " } as never }),
			res,
			next as NextFunction,
		);
		expect(state.statusCode).toBe(401);
		expect(state.body).toEqual(MISSING_KEY);
		expect(next).not.toHaveBeenCalled();
	});

	it("401s with the invalid message when resolution fails", async () => {
		const { res, state } = mockRes();
		const next = vi.fn();
		const resolve = vi
			.fn()
			.mockResolvedValue({ ok: false, reason: "invalid" } as ResolvedApiKey);
		await apiKeyAuth({ resolve })(
			mockReq({ headers: { authorization: "Bearer sdk_bad" } as never }),
			res,
			next as NextFunction,
		);
		expect(state.statusCode).toBe(401);
		expect((state.body as { error: { message: string } }).error.message).toBe(
			"The provided API key is invalid.",
		);
		expect(next).not.toHaveBeenCalled();
	});

	it("401s with the revoked message when the key is revoked", async () => {
		const { res, state } = mockRes();
		const next = vi.fn();
		const resolve = vi
			.fn()
			.mockResolvedValue({ ok: false, reason: "revoked" } as ResolvedApiKey);
		await apiKeyAuth({ resolve })(
			mockReq({ headers: { authorization: "Bearer sdk_revoked" } as never }),
			res,
			next as NextFunction,
		);
		expect(state.statusCode).toBe(401);
		expect((state.body as { error: { message: string } }).error.message).toBe(
			"This API key has been revoked.",
		);
	});

	it("attaches the user/access/key and calls next on success", async () => {
		const { res } = mockRes();
		const next = vi.fn();
		const resolve = vi.fn().mockResolvedValue(resolveOk);
		const req = mockReq({
			headers: { authorization: "Bearer sdk_good" } as never,
		});
		await apiKeyAuth({ resolve })(req, res, next as NextFunction);
		expect(next).toHaveBeenCalledOnce();
		expect(req.apiUser).toEqual({ id: "user_1" });
		expect(req.apiAccess).toBe("full");
		expect(req.apiKeyId).toBe("key_1");
		expect(req.apiTranslator).toBeTypeOf("function");
	});

	it("uses the real resolver by default (no deps)", async () => {
		const { res, state } = mockRes();
		const next = vi.fn();
		// Garbage token → real resolveApiKey returns invalid without a DB hit.
		await apiKeyAuth()(
			mockReq({ headers: { authorization: "Bearer not-a-sdkdue-key" } as never }),
			res,
			next as NextFunction,
		);
		expect(state.statusCode).toBe(401);
		expect(next).not.toHaveBeenCalled();
	});
});

describe("requireApiAccess", () => {
	it("403s when the caller has no access level", () => {
		const { res, state } = mockRes();
		const next = vi.fn();
		requireApiAccess("limited")(mockReq(), res, next as NextFunction);
		expect(state.statusCode).toBe(403);
		expect((state.body as { error: { code: string } }).error.code).toBe(
			"forbidden",
		);
		expect(next).not.toHaveBeenCalled();
	});

	it("403s for insufficient key or account access without blaming the hosting plan", () => {
		const { res, state } = mockRes();
		const next = vi.fn();
		requireApiAccess("full")(
			mockReq({ apiAccess: "limited" } as Partial<Request>),
			res,
			next as NextFunction,
		);
		expect(state.statusCode).toBe(403);
    expect((state.body as { error: { message: string } }).error.message).toBe("This API key or account does not permit this operation.");
		expect(next).not.toHaveBeenCalled();
	});

	it("calls next when the level is sufficient (reuses a set translator)", () => {
		const { res } = mockRes();
		const next = vi.fn();
		const t = vi.fn((k: string) => k);
		requireApiAccess("limited")(
			mockReq({ apiAccess: "full", apiTranslator: t } as Partial<Request>),
			res,
			next as NextFunction,
		);
		expect(next).toHaveBeenCalledOnce();
		expect(t).not.toHaveBeenCalled();
	});

	it("allows an exact level match", () => {
		const { res } = mockRes();
		const next = vi.fn();
		requireApiAccess("limited")(
			mockReq({ apiAccess: "limited" } as Partial<Request>),
			res,
			next as NextFunction,
		);
		expect(next).toHaveBeenCalledOnce();
	});
});

describe("apiKeyAuth — refused authentications per client", () => {
	it("answers 429 before any lookup once a client used up its failures, and keeps other clients apart", async () => {
		const resolve = vi.fn().mockResolvedValue({ ok: false, reason: "invalid" });
		const auth = apiKeyAuth({ resolve, failures: { limit: 2, windowMs: 60_000 } });
		const attempt = async (ip: string, authorization?: string) => {
			const { res, state } = mockRes();
			await auth(mockReq({ ip, headers: authorization ? { authorization } : {} } as never), res, vi.fn() as NextFunction);
			return state;
		};
		expect((await attempt("203.0.113.7", "Bearer sdk_guess1")).statusCode).toBe(401);
		expect((await attempt("203.0.113.7")).statusCode).toBe(401);
		const blocked = await attempt("203.0.113.7", "Bearer sdk_guess3");
		expect(blocked.statusCode).toBe(429);
		expect(blocked.headers["Retry-After"]).toBe("60");
		expect(resolve).toHaveBeenCalledTimes(1);
		// Another address still gets its own allowance.
		expect((await attempt("198.51.100.9", "Bearer sdk_guess4")).statusCode).toBe(401);
	});

	it("does not count successful authentications", async () => {
		const resolve = vi.fn().mockResolvedValue(resolveOk);
		const auth = apiKeyAuth({ resolve, failures: { limit: 1, windowMs: 60_000 } });
		for (let i = 0; i < 3; i += 1) {
			const next = vi.fn();
			await auth(mockReq({ ip: "203.0.113.8", headers: { authorization: "Bearer sdk_valid" } } as never), mockRes().res, next as NextFunction);
			expect(next).toHaveBeenCalledOnce();
		}
	});
});

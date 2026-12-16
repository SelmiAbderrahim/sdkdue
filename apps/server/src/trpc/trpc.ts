import { randomUUID } from "node:crypto";
import type { Database } from "@sdkdue/db";
import { db } from "@sdkdue/db";
import { initTRPC, TRPCError } from "@trpc/server";
import type { Request, Response } from "express";
import superjson from "superjson";
import { formatApiError } from "./validation-errors";
import { auth } from "../auth/auth";
import {
	getEffectiveLanguage,
	getTranslator,
	type SupportedLanguage,
	type Translator,
} from "../lib/i18n";

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

type SessionResult = Awaited<ReturnType<typeof auth.api.getSession>>;
type AuthUser = NonNullable<SessionResult>["user"];
type AuthSession = NonNullable<SessionResult>["session"];

export interface Context {
	requestId?: string;
	db: Database;
	user: AuthUser | null;
	session: AuthSession | null;
	t: Translator;
	language: SupportedLanguage;
}

/** Build a WHATWG Headers object from Express request headers. */
export function toHeaders(req: Request): Headers {
	const headers = new Headers();
	for (const [key, value] of Object.entries(req.headers)) {
		if (value === undefined) continue;
		if (Array.isArray(value)) {
			for (const v of value) headers.append(key, v);
		} else {
			headers.set(key, value);
		}
	}
	return headers;
}

export async function createContext({
	req,
	res,
}: {
	req: Request;
	res: Response;
}): Promise<Context> {
	const requestId = randomUUID();
	res.setHeader("X-Request-Id", requestId);
	const headers = toHeaders(req);

	let sessionResult: SessionResult = null;
	try {
		sessionResult = await auth.api.getSession({ headers });
	} catch {
		sessionResult = null;
	}

	const acceptLanguage = req.headers["accept-language"];
	const language = getEffectiveLanguage({
		acceptLanguage: Array.isArray(acceptLanguage)
			? acceptLanguage[0]
			: acceptLanguage,
	});
	const t = getTranslator(language);

	return {
		requestId,
		db,
		user: sessionResult?.user ?? null,
		session: sessionResult?.session ?? null,
		t,
		language,
	};
}

export type AppContext = Context;

// ---------------------------------------------------------------------------
// tRPC init
// ---------------------------------------------------------------------------

const t = initTRPC.context<Context>().create({
	transformer: superjson,
	errorFormatter({ shape, error, ctx }) {
		return formatApiError(shape, error, ctx?.t, ctx?.requestId);
	},
});

export const router = t.router;
export const middleware = t.middleware;
export const publicProcedure = t.procedure;
// Exposed for tests: lets the test harness build a type-safe caller around the
// app router with a fabricated Context (no HTTP / better-auth round-trip).
export const createCallerFactory = t.createCallerFactory;

const enforceAuthed = t.middleware(({ ctx, next }) => {
	if (!ctx.user || !ctx.session) {
		throw new TRPCError({
			code: "UNAUTHORIZED",
			message: ctx.t("errors.unauthorized"),
		});
	}
	return next({
		ctx: {
			...ctx,
			// Narrow the types so downstream procedures see non-null user/session.
			user: ctx.user,
			session: ctx.session,
		},
	});
});

export const protectedProcedure = t.procedure.use(enforceAuthed);

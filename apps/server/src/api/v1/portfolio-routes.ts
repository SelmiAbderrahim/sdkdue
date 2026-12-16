// The portfolio over REST: what a CI job needs to push a release and read the
// result. Same services as the dashboard, scoped to the key's owner.

import {
	apiRestEmptyQuery,
	apiRestListingsQuery,
	apiRestRegisterQuery,
	apiRestTargetBody,
	apiRestTargetPath,
} from "@sdkdue/db";
import { TRPCError } from "@trpc/server";
import { type NextFunction, type Request, type Response, Router } from "express";
import { randomUUID } from "node:crypto";
import { type ZodTypeAny, type z } from "zod";
import { ListingLimitError } from "../../services/listings/account";
import { pushTarget } from "../../services/listings/listing-service";
import { type ListingView, loadPortfolio, matches } from "../../services/listings/portfolio";
import { buildRegister } from "../../services/listings/register";
import { currentRules, toPublicRule } from "../../services/policy/policy-service";
import { FieldValidationError, issueMessage } from "../../trpc/validation-errors";
import { type ApiErrorCode, getRequestTranslator, sendApiError, sendApiErrorMessage } from "../http";
import { requireApiAccess } from "../middleware";
import "../types";

class InvalidRequest extends Error {
	constructor(readonly issues: z.ZodIssue[]) {
		super("Invalid request");
	}
}

function parse<S extends ZodTypeAny>(schema: S, value: unknown): z.output<S> {
	const result = schema.safeParse(value);
	if (!result.success) throw new InvalidRequest(result.error.issues);
	return result.data as z.output<S>;
}

const TRPC_CODES: Partial<Record<TRPCError["code"], ApiErrorCode>> = { NOT_FOUND: "not_found", BAD_REQUEST: "validation_error", CONFLICT: "validation_error" };

/** Known failures keep their localized message; anything else is logged by reference only. */
function sendFailure(error: unknown, req: Request, res: Response): void {
	const t = req.apiTranslator ?? getRequestTranslator(req);
	if (error instanceof InvalidRequest) {
		sendApiErrorMessage(res, "validation_error", t("errors.badRequest"), error.issues.map((issue) => ({ field: issue.path.join("."), message: issueMessage(issue, t) })));
		return;
	}
	if (error instanceof ListingLimitError) {
		sendApiErrorMessage(res, "limit_reached", error.message);
		return;
	}
	const code = error instanceof TRPCError ? TRPC_CODES[error.code] : undefined;
	if (code && error instanceof TRPCError && error.cause instanceof FieldValidationError) {
		// A service rule tied to one field: the same shape as a refused body, with the field named.
		const message = t(error.cause.translationKey, error.cause.vars);
		sendApiErrorMessage(res, code, t("errors.badRequest"), [{ field: error.cause.field, message }]);
		return;
	}
	if (code) {
		sendApiErrorMessage(res, code, (error as TRPCError).message);
		return;
	}
	const requestId = randomUUID();
	console.error(JSON.stringify({ event: "api.v1.failed", requestId, error: error instanceof Error ? error.name : "unknown" }));
	sendApiError(res, t, "internal", "errors.requestFailed", { vars: { requestId } });
}

const handle = (route: (req: Request, res: Response) => Promise<void>) => (req: Request, res: Response, _next: NextFunction) => {
	res.setHeader("Cache-Control", "no-store");
	route(req, res).catch((error: unknown) => sendFailure(error, req, res));
};

/** The public shape: package names instead of internal ids. */
function toRestListing(listing: ListingView) {
	return {
		packageName: listing.packageName,
		title: listing.title,
		client: listing.clientName,
		owner: listing.ownerName,
		developerAccount: listing.developerAccount,
		archived: listing.archivedAt !== null,
		status: listing.status,
		needsConfirmation: listing.unverifiedCount,
		targets: listing.targets.map((target) => ({
			formFactor: target.formFactor,
			targetSdk: target.targetSdk,
			versionCode: target.versionCode,
			versionName: target.versionName,
			bundleDate: target.bundleDate,
			source: target.source,
			updatedAt: target.sourceUpdatedAt,
			status: target.deadline.status,
			reason: target.deadline.reason,
			countsAs: target.deadline.underlying?.status ?? null,
			requiredSdk: target.deadline.newUpdateMinApi,
			existingMinSdk: target.deadline.existingMinApi,
			governingDate: target.deadline.governingDate,
			days: target.deadline.days,
			rule: target.deadline.ruleCycle === null ? null : { cycle: target.deadline.ruleCycle, version: target.deadline.ruleVersion },
		})),
	};
}

export function createPortfolioRouter(): Router {
	const router = Router();
	const read = requireApiAccess("limited");
	const userId = (req: Request) => req.apiUser!.id;

	router.get("/listings", read, handle(async (req, res) => {
		const query = parse(apiRestListingsQuery, req.query);
		const { today, listings } = await loadPortfolio(userId(req), { archived: false });
		const found = listings.filter((listing) => matches(listing, { formFactor: query.formFactor, clientName: query.client, developerAccountId: query.developerAccountId }) && (!query.status || listing.status === query.status));
		res.json({ data: { date: today, total: found.length, limit: query.limit, offset: query.offset, items: found.slice(query.offset, query.offset + query.limit).map(toRestListing) } });
	}));

	router.get("/listings/:packageName", read, handle(async (req, res) => {
		parse(apiRestEmptyQuery, req.query);
		const { packageName } = parse(apiRestTargetPath.pick({ packageName: true }), req.params);
		const [listing] = (await loadPortfolio(userId(req), { packageName })).listings;
		if (!listing) throw new TRPCError({ code: "NOT_FOUND", message: req.apiTranslator!("errors.listingNotFound") });
		res.json({ data: toRestListing(listing) });
	}));

	router.put("/listings/:packageName/targets/:formFactor", requireApiAccess("full"), handle(async (req, res) => {
		parse(apiRestEmptyQuery, req.query);
		const { packageName, formFactor } = parse(apiRestTargetPath, req.params);
		const body = parse(apiRestTargetBody, req.body);
		const { created, changed } = await pushTarget({ userId: userId(req), type: "api_key", label: "api_key" }, packageName, formFactor, body, req.apiTranslator!);
		const [listing] = (await loadPortfolio(userId(req), { packageName })).listings;
		res.status(created ? 201 : 200).json({ data: { created, changed, listing: toRestListing(listing!) } });
	}));

	router.get("/policy-rules", read, handle(async (req, res) => {
		parse(apiRestEmptyQuery, req.query);
		res.json({ data: (await currentRules()).map((rule) => ({ version: rule.version, ...toPublicRule(rule) })) });
	}));

	router.get("/register", read, handle(async (req, res) => {
		res.json({ data: await buildRegister(userId(req), parse(apiRestRegisterQuery, req.query)) });
	}));

	// Express raises this for a malformed `%` escape in the path.
	router.use((error: unknown, req: Request, res: Response, next: NextFunction) => {
		if (!(error instanceof URIError)) return next(error);
		sendApiError(res, req.apiTranslator ?? getRequestTranslator(req), "validation_error", "errors.badRequest");
	});
	return router;
}

import { authRateLimitResponse } from "./auth/rate-limit-response";
import { TRUSTED_CLIENT_IP_HEADER } from "./auth/rate-limit-store";
import { parseTrustProxyHops } from "./lib/trust-proxy";
import { apiJsonErrorHandler } from "./api/json-body";
import { apiNotFoundHandler } from "./api/not-found";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import cors from "cors";
import { OriginNotAllowedError, originDeniedHandler } from "./lib/origin-denied";
import express from "express";
import { toNodeHandler } from "better-auth/node";
import { cancelLeaderJobs, stopAllJobs } from "./lib/job-runner";
import { registerLeaderJobs } from "./lib/jobs";
import { startSchedulerLeadership } from "./lib/leader-election";
import { auth } from "./auth/auth";
import { createContext } from "./trpc/trpc";
import { appRouter } from "./trpc/router";
import { closeDb } from "@sdkdue/db";
import { PUBLIC_WEB_URL } from "./lib/auth-config";
import { missingMailSetting } from "./lib/platform-mail";
import { createV1Router } from "./api/v1/router";
import { createChannelConfirmRouter } from "./api/channel-confirm-route";
import { createOwnerConfirmRouter } from "./api/owner-confirm-route";

// ---------------------------------------------------------------------------
// Express bootstrap. Env comes from the process / docker compose (no dotenv).
// ---------------------------------------------------------------------------

const PORT = Number(process.env.SERVER_PORT ?? 4000);
// The public REST API can be disabled with API_V1_ENABLED=false.
const API_V1_ENABLED = process.env.API_V1_ENABLED !== "false";

function splitOrigins(value: string | undefined): string[] {
	return (value ?? "")
		.split(",")
		.map((origin) => origin.trim())
		.filter((origin): origin is string => origin.length > 0);
}

function localLoopbackAliases(origin: string): string[] {
	try {
		const url = new URL(origin);
		if (url.hostname === "localhost") {
			url.hostname = "127.0.0.1";
			return [url.toString().replace(/\/$/, "")];
		}
		if (url.hostname === "127.0.0.1") {
			url.hostname = "localhost";
			return [url.toString().replace(/\/$/, "")];
		}
	} catch {
		return [];
	}
	return [];
}

const allowedOrigins = new Set(
	[PUBLIC_WEB_URL, ...splitOrigins(process.env.TRUSTED_ORIGINS)]
		.filter((origin): origin is string => Boolean(origin))
		.flatMap((origin) => [origin, ...localLoopbackAliases(origin)])
		.map((origin) => origin.replace(/\/$/, "")),
);

const app = express();
const importBody = express.json({ limit: "3mb" });
// Per-IP limits on public routes need the real client IP behind the nginx proxy.
app.set("trust proxy", parseTrustProxyHops(process.env.TRUST_PROXY_HOPS));
// One-time confirmation link for an extra email recipient; no session, no CORS.
app.use("/api/channels", createChannelConfirmRouter());
// One-time confirmation and stop links for listing owners; no session, no CORS.
app.use("/api/owners", createOwnerConfirmRouter());

app.use(
	cors({
		origin(origin, callback) {
			if (!origin || allowedOrigins.has(origin)) {
				callback(null, true);
				return;
			}
			callback(new OriginNotAllowedError());
		},
		credentials: true,
	}),
);
app.use(originDeniedHandler);

// better-auth keys its throttle (and session ipAddress) on the address Express
// resolved through the trusted proxy hops; a client-sent copy is overwritten.
app.use("/api/auth", (req, _res, next) => {
	req.headers[TRUSTED_CLIENT_IP_HEADER] = req.ip ?? req.socket.remoteAddress ?? "";
	next();
});
// better-auth handler MUST be mounted BEFORE any body parser.
app.all("/api/auth/*", toNodeHandler(async (request: Request) => authRateLimitResponse(request, await auth.handler(request))));

// A CSV import carries up to 1 MB of text, which JSON escaping can grow. Only this
// path gets the larger limit; the size of the file itself is checked by the service.
app.use("/api/trpc", (req, res, next) => (req.path.startsWith("/import.") ? importBody(req, res, next) : next()));

// Body parser for everything else (tRPC reads JSON bodies).
app.use(express.json());

// Public REST API (Bearer API-key auth). Mounted AFTER `express.json()` and
// BEFORE `/api/trpc`; its own CORS allows `Authorization` independently of the
// credentialed cookie CORS above.
if (API_V1_ENABLED) {
	app.use("/api/v1", createV1Router());
	app.use("/api/v1", apiJsonErrorHandler);
}

// tRPC
app.use(
	"/api/trpc",
	createExpressMiddleware({
		router: appRouter,
		createContext,
	}),
);

// After the last `/api` mount: an unknown address is a JSON 404.
app.use("/api", apiNotFoundHandler);

app.get("/health", (_req, res) => {
	res.json({ status: "ok" });
});

// Jobs only the elected scheduler leader runs are registered in lib/jobs.ts.
// Every other recurring job must be replica-safe (row locks, SKIP LOCKED,
// leases) and belongs in `startWorkers()`.

// SERVER_ROLE (set by src/cluster.ts): `all` (one process, the default) serves HTTP
// and runs every job; with SERVER_WORKERS ≥ 2, `api` workers only serve HTTP and
// one `scheduler` worker runs the election and jobs without a port.
const ROLE = process.env.SERVER_ROLE === "api" || process.env.SERVER_ROLE === "scheduler" ? process.env.SERVER_ROLE : "all";
const runsJobs = ROLE !== "api";

// Nothing is scheduled until this process wins the election (a few ms when it is the
// only replica; a restarting replica waits for the previous process to release the lock).
const leadership = runsJobs
	? startSchedulerLeadership({ onElected: registerLeaderJobs, onLost: cancelLeaderJobs })
	: { isLeader: () => false, stop: async () => undefined };

const server = ROLE === "scheduler" ? null : app.listen(PORT, () => {
	console.info(`[server] SDKDue server listening on :${PORT}${ROLE === "api" ? " (API worker)" : ""}`);
	const missing = missingMailSetting();
	if (missing) console.warn(`[server] ${missing} is not set: no email is sent (verification, password reset, reminders by email)`);
});
if (ROLE === "scheduler") {
	console.info("[server] SDKDue scheduler worker started (no HTTP port)");
}
if (server) {
	// The bundled nginx keeps upstream connections for 60 s; outlive it so a reused
	// connection is never closed under a request. Headers and whole requests are
	// bounded so slow clients cannot pin sockets.
	server.keepAliveTimeout = 65_000;
	server.headersTimeout = 66_000;
	server.requestTimeout = 120_000;
}

// ---------------------------------------------------------------------------
// Graceful shutdown & global safety nets
//
// On SIGTERM/SIGINT (every container redeploy) we stop accepting new HTTP,
// cancel scheduled jobs, drain running ones, and close the DB pool so no
// task is orphaned mid-write. uncaughtException/unhandledRejection are logged;
// an uncaught exception leaves the process in an undefined state, so we shut
// down and let the supervisor (`restart: unless-stopped`) start a clean one.
// ---------------------------------------------------------------------------

let shuttingDown = false;

async function gracefulShutdown(signal: string, exitCode = 0): Promise<void> {
	if (shuttingDown) {
		return;
	}
	shuttingDown = true;
	console.info(`[server] ${signal} received — shutting down gracefully`);

	// Force-exit if shutdown hangs (e.g. a stuck connection close).
	const forceExit = setTimeout(() => {
		console.error("[server] Graceful shutdown timed out — forcing exit");
		process.exit(1);
	}, 15000);
	forceExit.unref();

	try {
		if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
		await leadership.stop();
		await stopAllJobs();
		await closeDb();
		console.info("[server] Shutdown complete");
		clearTimeout(forceExit);
		process.exit(exitCode);
	} catch (err) {
		console.error("[server] Error during shutdown:", err);
		clearTimeout(forceExit);
		process.exit(1);
	}
}

process.on("SIGTERM", () => void gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => void gracefulShutdown("SIGINT"));

process.on("unhandledRejection", (reason) => {
	console.error("[server] Unhandled promise rejection:", reason);
});

process.on("uncaughtException", (err) => {
	console.error("[server] Uncaught exception:", err);
	void gracefulShutdown("uncaughtException", 1);
});

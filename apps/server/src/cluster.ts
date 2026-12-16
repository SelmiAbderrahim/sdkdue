/**
 * Process entry. `SERVER_WORKERS` (default 1) sets how many server processes run
 * on this machine. One Node process runs JavaScript on one core.
 *
 *  - 1: a single process serves HTTP and runs every job (`SERVER_ROLE=all`).
 *  - N ≥ 2: N − 1 HTTP workers (`SERVER_ROLE=api`) share the port, and one
 *    scheduler worker (`SERVER_ROLE=scheduler`, no port) competes for the leader
 *    lock and runs every recurring job, so jobs never compete with requests for
 *    the same event loop.
 *
 * Every worker follows the multi-replica contract (ARCHITECTURE.md): in-memory
 * limits and caches are per worker. The primary only supervises: it restarts an
 * exiting worker in the same role (at most 5 restarts a minute, then every 10 s)
 * and forwards SIGTERM/SIGINT so each worker drains.
 */
import cluster from "node:cluster";
import { envInt } from "@sdkdue/db/env-int";

const WORKERS = envInt(process.env.SERVER_WORKERS, 1, { min: 1, max: 32 });
type Role = "api" | "scheduler";

if (WORKERS === 1 || !cluster.isPrimary) {
	await import("./index");
} else {
	let stopping = false;
	const restarts: number[] = [];
	const roles = new Map<number, Role>();
	const fork = (role: Role) => {
		const worker = cluster.fork({ SERVER_ROLE: role });
		roles.set(worker.id, role);
		return worker;
	};
	console.info(`[cluster] Starting ${WORKERS - 1} API worker(s) and 1 scheduler worker`);
	fork("scheduler");
	for (let index = 1; index < WORKERS; index++) fork("api");
	cluster.on("exit", (worker, code, signal) => {
		const role = roles.get(worker.id) ?? "api";
		roles.delete(worker.id);
		if (stopping) {
			if (Object.keys(cluster.workers ?? {}).length === 0) process.exit(0);
			return;
		}
		// A crash loop must not spin: at most 5 restarts per minute, then back off.
		const now = Date.now();
		while (restarts.length && now - restarts[0]! > 60_000) restarts.shift();
		restarts.push(now);
		const delay = restarts.length > 5 ? 10_000 : 0;
		console.error(`[cluster] ${role} worker ${worker.process.pid} exited (${signal ?? code}); restarting${delay ? " in 10 s" : ""}`);
		// Not unref()ed: the primary must stay alive to replace a worker even if none is left.
		setTimeout(() => fork(role), delay);
	});
	const stop = (signal: NodeJS.Signals) => {
		if (stopping) return;
		stopping = true;
		console.info(`[cluster] ${signal} received — draining workers`);
		for (const worker of Object.values(cluster.workers ?? {})) worker?.process.kill(signal);
		// Workers force-exit after 15 s themselves; the primary never outlives them by much.
		setTimeout(() => process.exit(1), 20_000).unref();
	};
	process.on("SIGTERM", () => stop("SIGTERM"));
	process.on("SIGINT", () => stop("SIGINT"));
}

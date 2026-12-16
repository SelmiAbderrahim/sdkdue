import { db, user } from "@sdkdue/db";
import { eq } from "drizzle-orm";
import { auth } from "./auth/auth";
import { isLocalAddress, PUBLIC_WEB_URL } from "./lib/auth-config";
import { seedDemoPortfolio } from "./services/listings/demo-portfolio";
import { ensurePolicyRules } from "./services/policy/policy-seed";

// ---------------------------------------------------------------------------
// Idempotent seed: one demo user with a small portfolio. Refused on any site that
// others can reach, because the demo password is in the repository.
// ---------------------------------------------------------------------------

const DEMO_EMAIL = "demo@example.com";
const DEMO_PASSWORD = "sdkdue-demo-1234";
const DEMO_NAME = "Demo";

async function ensureDemoUser(): Promise<string> {
	try {
		await auth.api.signUpEmail({
			body: {
				email: DEMO_EMAIL,
				password: DEMO_PASSWORD,
				name: DEMO_NAME,
			},
		});
		console.info(`[seed] Created demo user ${DEMO_EMAIL}`);
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		// better-auth throws when the user already exists — that's fine.
		if (/exist/i.test(message)) {
			console.info(`[seed] Demo user ${DEMO_EMAIL} already exists`);
		} else {
			console.warn(`[seed] signUpEmail returned: ${message}`);
		}
	}

	const row = await db.query.user.findFirst({
		where: eq(user.email, DEMO_EMAIL),
	});

	if (!row) {
		throw new Error(
			`[seed] Could not find demo user ${DEMO_EMAIL} after sign-up`,
		);
	}

	return row.id;
}

async function main(): Promise<void> {
	if (!isLocalAddress(PUBLIC_WEB_URL)) {
		throw new Error(`PUBLIC_WEB_URL is ${PUBLIC_WEB_URL}. The demo account has a public password, so it is created only on a local address such as http://localhost:3620.`);
	}
	const userId = await ensureDemoUser();
	await ensurePolicyRules(db);
	console.info(`[seed] Added ${await seedDemoPortfolio({ userId, type: "user", label: DEMO_EMAIL })} demo listings`);

	console.info("\n[seed] Done. Demo account ready:");
	console.info(`[seed]   email:    ${DEMO_EMAIL}`);
	console.info(`[seed]   password: ${DEMO_PASSWORD}`);
}

main()
	.then(() => process.exit(0))
	.catch((err) => {
		console.error("[seed] Failed:", err instanceof Error ? err.message : err);
		process.exit(1);
	});

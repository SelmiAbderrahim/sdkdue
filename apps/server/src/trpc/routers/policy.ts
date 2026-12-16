// ---------------------------------------------------------------------------
// policy.*: the global rule table, read only. `policy.public.rules` is the one
// public procedure of the app: no input, global data only, and a field list
// written by hand (`toPublicRule`).
// ---------------------------------------------------------------------------

import { currentRules, toPublicRule, toRule } from "../../services/policy/policy-service";
import { protectedProcedure, publicProcedure, router } from "../trpc";

export const policyRouter = router({
	rules: protectedProcedure.query(async () => (await currentRules()).map(toRule)),
	public: router({
		rules: publicProcedure.query(async () => (await currentRules()).map(toPublicRule)),
	}),
});

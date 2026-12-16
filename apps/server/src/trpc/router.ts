import { router } from "./trpc";
import { channelRouter } from "./routers/channel";
import { developerAccountRouter, importRouter, listingRouter, reminderPlanRouter } from "./routers/listing";
import { policyRouter } from "./routers/policy";
import { configRouter } from "./routers/config";
import { engagementRouter } from "./routers/engagement";
import { supportRouter } from "./routers/support";
import { apiKeyRouter } from "./routers/api-key";
import { registerRouter } from "./routers/register";

export const appRouter = router({
	listing: listingRouter,
	developerAccount: developerAccountRouter,
	reminderPlan: reminderPlanRouter,
	import: importRouter,
	register: registerRouter,
	policy: policyRouter,
	channel: channelRouter,
	config: configRouter,
	engagement: engagementRouter,
	support: supportRouter,
	apiKey: apiKeyRouter,
});

export type AppRouter = typeof appRouter;

// Targets only the fixture guides use, added to the real ones. Tests mock the targets module with them:
// `vi.mock("@/lib/guide/targets", async (original) => mockTargets(await original()))`.
import type * as Targets from "@/lib/guide/targets";
import type { LiveGuideTarget } from "@/lib/guide/targets";
import type { LiveGuideTargetKind } from "@/lib/guide/types";

export const FIXTURE_TARGETS: Readonly<Record<string, LiveGuideTargetKind>> = {
	"items.add": "open",
	"items.list": "region",
	"items.row-link": "nav",
	"items.counters": "region",
	"items.toolbar": "region",
	"items.trends": "region",
	"items.checklist": "region",
	"item-form.url": "field",
	"item-form.test": "region",
	"item-form.name": "field",
	"item-form.advanced": "open",
	"item-form.expected": "field",
	"item-form.submit": "commit",
	"item-settings.switch": "field",
	"item-settings.save": "commit",
	"item.more": "open",
	"item.delete": "commit",
	"item.tabs-menu": "open",
	"item.tab.alerts": "tab",
	"item.tab.settings": "tab",
	"item.header": "region",
	"item.overview": "region",
	"item-alerts.add": "open",
	"item-badge.enable": "commit",
	"item-badge.on": "region",
	"filters.open": "open",
	"filters.panel": "region",
	"views.manage": "open",
	"views.save-new": "open",
	"settings.tab.defaults": "tab",
	"settings.add-default": "open",
	"channel-form.type": "field",
	"channel-form.submit": "commit",
	"nav.tickets": "nav",
	"tickets.view-closed": "open",
	"tickets.none": "region",
	"tickets.row-open": "open",
	"ticket.timeline": "region",
	"ticket.escalation": "open",
	"ticket.escalation-controls": "region",
	"ticket.closed": "region",
	"ticket.confirm": "commit",
	"ticket.confirmed": "region",
	"nav.sites": "nav",
	"sites.manage": "nav",
	"site-domain.input": "field",
	"site-domain.attach": "commit",
	"site-domain.panel": "region",
	"site-domain.attached": "region",
	"site.badge": "region",
	"share.link": "region",
	// Shell and account controls SDKDue's own guides do not point at (the registry holds only targets a guide uses).
	"nav.plans": "nav",
	"nav.help": "nav",
	"nav.support": "open",
	"account.menu": "open",
	"account.preferences": "open",
	"shell.theme": "open",
	"preferences.language": "field",
	"preferences.timezone": "field",
	"preferences.save": "commit",
	"plans.view": "open",
};

const SUCCESS = ["ticket.confirmed", "item-badge.on"];

/** A fixture or real target name, typed as the runtime takes it. */
export const target = (name: string) => name as LiveGuideTarget;
export const targets = (...names: string[]) => new Set(names.map(target));

export function mockTargets(actual: typeof Targets) {
	const all: Record<string, LiveGuideTargetKind> = { ...actual.LIVE_GUIDE_TARGETS, ...FIXTURE_TARGETS };
	const success = [...actual.LIVE_GUIDE_SUCCESS_TARGETS, ...SUCCESS];
	const known = (name: unknown): boolean => typeof name === "string" && Object.prototype.hasOwnProperty.call(all, name);
	return {
		...actual,
		LIVE_GUIDE_TARGETS: all,
		LIVE_GUIDE_SUCCESS_TARGETS: success,
		isLiveGuideTarget: known,
		isLiveGuideSuccessTarget: (name: unknown) => (success as readonly unknown[]).includes(name),
		liveGuideTargetKind: (name: string) => all[name],
	};
}

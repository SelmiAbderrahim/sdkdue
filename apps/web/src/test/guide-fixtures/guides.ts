// Neutral guides that exercise every feature of the engine and the runtime. Their targets are in `./targets`.
import type { LiveGuide } from "@/lib/guide/types";

const guide = (definition: Record<string, unknown>) => definition as unknown as LiveGuide;

/** The reference guide: it opens a dialog, has field steps, an optional act and a commit step that ends on a signal. */
export const addAnItem = guide({
	id: "add-an-item",
	keywords: ["website", "url", "create"],
	next: "set-a-default-channel",
	steps: [
		{ id: "open", topicStep: "open", target: "items.add", route: "/dashboard", advanceOn: { type: "appear", target: "item-form.url" }, nextAction: "click-target" },
		{ id: "url", topicStep: "url", target: "item-form.url", advanceOn: { type: "value", valid: "filled" } },
		{ id: "test", topicStep: "test", target: "item-form.test", advanceOn: { type: "click" }, optional: true },
		{ id: "name", topicStep: "name", target: "item-form.name", advanceOn: { type: "value", valid: "filled" }, optional: true },
		{ id: "advanced", topicStep: "advanced", target: "item-form.advanced", advanceOn: { type: "appear", target: "item-form.expected" }, nextAction: "click-target", optional: true },
		{ id: "expected", topicStep: "advanced", target: "item-form.expected", advanceOn: { type: "manual" }, needs: ["advanced"] },
		{ id: "create", topicStep: "create", target: "item-form.submit", commit: true, advanceOn: { type: "done", signal: "api-key-created" }, needs: ["url"] },
		{ id: "result", topicStep: "result", target: "items.list", route: "/dashboard", advanceOn: { type: "manual" }, needs: ["create"] },
	],
});

export const setADefaultChannel = guide({
	id: "set-a-default-channel",
	keywords: ["default", "channel", "alerts"],
	next: "post-an-update",
	steps: [
		{ id: "open", topicStep: "open", target: "nav.channels", advanceOn: { type: "route", match: "/dashboard?panel=settings" }, nextAction: "click-target" },
		{ id: "defaults-tab", topicStep: "defaults", target: "settings.tab.defaults", route: "/dashboard?panel=settings", advanceOn: { type: "appear", target: "settings.add-default" }, nextAction: "click-target" },
		{ id: "defaults-add", topicStep: "defaults", target: "settings.add-default", advanceOn: { type: "appear", target: "channel-form.type" }, nextAction: "click-target" },
		{ id: "defaults-save", topicStep: "defaults", target: "channel-form.submit", commit: true, advanceOn: { type: "done", signal: "preferences-saved" } },
		{ id: "item", topicStep: "item", target: "items.row-link", route: "/dashboard", advanceOn: { type: "route", match: "/dashboard/items/:itemId" }, nextAction: "click-target" },
		{ id: "alerts-tab", topicStep: "alerts-tab", target: "item.tab.alerts", opener: "item.tabs-menu", route: "/dashboard/items/:itemId", advanceOn: { type: "route", match: "/dashboard/items/:itemId?tab=alerts" }, nextAction: "click-target" },
		{ id: "alerts-add", topicStep: "alerts-tab", target: "item-alerts.add", route: "/dashboard/items/:itemId?tab=alerts", advanceOn: { type: "manual" } },
	],
});

/** A navigation item in the drawer on a phone. */
export const connectAChannel = guide({
	id: "connect-a-channel",
	keywords: ["chat", "alerts"],
	next: "set-a-default-channel",
	steps: [
		{ id: "open", topicStep: "open", target: "nav.channels", advanceOn: { type: "route", match: "/dashboard/channels" }, nextAction: "click-target" },
		{ id: "add", topicStep: "add", target: "settings.add-default", route: "/dashboard/channels", advanceOn: { type: "appear", target: "channel-form.type" }, nextAction: "click-target" },
	],
});

/** Read-only unless the person confirms an open ticket: passes what is absent and ends on an empty list. */
export const closeATicket = guide({
	id: "close-a-ticket",
	keywords: ["ticket", "confirm"],
	next: "read-an-item",
	steps: [
		{ id: "open", topicStep: "open", target: "nav.tickets", advanceOn: { type: "route", match: "/dashboard/tickets" }, nextAction: "click-target" },
		{ id: "resolved", topicStep: "open", target: "tickets.view-closed", route: "/dashboard/tickets", advanceOn: { type: "click" }, nextAction: "click-target", passWhenAbsent: true },
		{ id: "none", topicStep: "open", target: "tickets.none", route: "/dashboard/tickets", advanceOn: { type: "manual" }, passWhenAbsent: true, endsWhenShown: true },
		{ id: "choose", topicStep: "choose", target: "tickets.row-open", route: "/dashboard/tickets", advanceOn: { type: "appear", target: "ticket.timeline" }, nextAction: "click-target" },
		{ id: "escalation-open", topicStep: "escalation", target: "ticket.escalation", route: "/dashboard/tickets", advanceOn: { type: "appear", target: "ticket.escalation-controls" }, nextAction: "click-target" },
		{ id: "escalation", topicStep: "escalation", target: "ticket.escalation-controls", route: "/dashboard/tickets", advanceOn: { type: "manual" }, needs: ["escalation-open"] },
		{ id: "closed", topicStep: "confirm", target: "ticket.closed", route: "/dashboard/tickets", advanceOn: { type: "manual" }, passWhenAbsent: true },
		{ id: "confirm", topicStep: "confirm", target: "ticket.confirm", route: "/dashboard/tickets", commit: true, advanceOn: { type: "appear", target: "ticket.confirmed" }, passWhenAbsent: true },
		{ id: "timeline", topicStep: "timeline", target: "ticket.timeline", route: "/dashboard/tickets", advanceOn: { type: "manual" } },
	],
});

/** Steps whose work may already show (`doneWhen`). */
export const useYourOwnDomain = guide({
	id: "use-your-own-domain",
	keywords: ["custom-domain", "dns"],
	next: "add-a-badge",
	steps: [
		{ id: "open", topicStep: "open", target: "nav.sites", advanceOn: { type: "route", match: "/dashboard?panel=sites" }, nextAction: "click-target" },
		{ id: "page", topicStep: "page", target: "sites.manage", route: "/dashboard?panel=sites", advanceOn: { type: "route", match: "/dashboard/sites/:siteId" }, nextAction: "click-target" },
		{ id: "domain", topicStep: "domain", target: "site-domain.input", doneWhen: "site-domain.attached", advanceOn: { type: "value", valid: "filled" } },
		{ id: "attach", topicStep: "domain", target: "site-domain.attach", commit: true, doneWhen: "site-domain.attached", advanceOn: { type: "done", signal: "preferences-saved" }, needs: ["domain"] },
		{ id: "dns", topicStep: "dns", target: "site-domain.panel", advanceOn: { type: "manual" }, needs: ["attach"] },
		{ id: "verify", topicStep: "verify", target: "site-domain.panel", advanceOn: { type: "manual" }, needs: ["attach"] },
	],
});

export const addABadge = guide({
	id: "add-a-badge",
	keywords: ["badge", "embed"],
	next: "post-an-update",
	steps: [
		{ id: "open", topicStep: "open", target: "nav.sites", advanceOn: { type: "route", match: "/dashboard?panel=sites" }, nextAction: "click-target" },
		{ id: "page", topicStep: "page", target: "sites.manage", route: "/dashboard?panel=sites", advanceOn: { type: "route", match: "/dashboard/sites/:siteId" }, nextAction: "click-target" },
		{ id: "badge", topicStep: "badge", target: "site.badge", route: "/dashboard/sites/:siteId", advanceOn: { type: "manual" }, passWhenAbsent: true },
		{ id: "items", topicStep: "item-badge", target: "nav.portfolio", advanceOn: { type: "route", match: "/dashboard" }, nextAction: "click-target" },
		{ id: "item", topicStep: "item-badge", target: "items.row-link", advanceOn: { type: "route", match: "/dashboard/items/:itemId" }, nextAction: "click-target" },
		{ id: "settings", topicStep: "item-badge", target: "item.tab.settings", opener: "item.tabs-menu", advanceOn: { type: "route", match: "/dashboard/items/:itemId?tab=settings" }, nextAction: "click-target" },
		{ id: "enable", topicStep: "item-badge", target: "item-badge.enable", commit: true, advanceOn: { type: "appear", target: "item-badge.on" } },
	],
});

/** Its later steps stand on one item's page: "Continue from step N" needs the address it kept. */
export const readAnItem = guide({
	id: "read-an-item",
	keywords: ["overview", "tabs"],
	next: "tour-the-items-page",
	steps: [
		{ id: "open", topicStep: "open", target: "items.row-link", route: "/dashboard", advanceOn: { type: "route", match: "/dashboard/items/:itemId" }, nextAction: "click-target" },
		{ id: "header", topicStep: "header", target: "item.header", route: "/dashboard/items/:itemId", advanceOn: { type: "manual" } },
		{ id: "overview", topicStep: "overview", target: "item.overview", route: "/dashboard/items/:itemId", advanceOn: { type: "manual" } },
	],
});

export const tourTheItemsPage = guide({
	id: "tour-the-items-page",
	keywords: ["overview", "counters", "list"],
	next: "change-your-language",
	steps: [
		{ id: "counters", topicStep: "counters", target: "items.counters", route: "/dashboard", advanceOn: { type: "manual" } },
		{ id: "list", topicStep: "list", target: "items.list", route: "/dashboard", advanceOn: { type: "manual" } },
		{ id: "trends", topicStep: "trends", target: "items.trends", route: "/dashboard", advanceOn: { type: "manual" } },
		{ id: "toolbar", topicStep: "toolbar", target: "items.toolbar", route: "/dashboard", advanceOn: { type: "manual" }, variants: { present: "filters.open" } },
		{ id: "checklist", topicStep: "checklist", target: "items.checklist", route: "/dashboard", advanceOn: { type: "manual" }, passWhenAbsent: true },
	],
});

/** Real targets of the shell and Preferences. */
export const changeYourLanguage = guide({
	id: "change-your-language",
	keywords: ["language", "time-zone", "dark-mode"],
	next: "post-an-update",
	steps: [
		{ id: "theme", topicStep: "theme", target: "shell.theme", advanceOn: { type: "manual" } },
		{ id: "open", topicStep: "open", target: "account.preferences", opener: "account.menu", advanceOn: { type: "appear", target: "preferences.language" }, nextAction: "click-target" },
		{ id: "language", topicStep: "language", target: "preferences.language", advanceOn: { type: "manual" }, allowOutside: true },
		{ id: "time-zone", topicStep: "time-zone", target: "preferences.timezone", advanceOn: { type: "manual" }, allowOutside: true },
		{ id: "save", topicStep: "time-zone", target: "preferences.save", commit: true, advanceOn: { type: "done", signal: "preferences-saved" } },
	],
});

export const postAnUpdate = guide({ id: "post-an-update", keywords: ["update"], next: "subscribe-to-updates", steps: [{ id: "read", topicStep: "read", target: "items.list", advanceOn: { type: "manual" } }] });
export const subscribeToUpdates = guide({ id: "subscribe-to-updates", keywords: ["subscribe"], next: "change-a-plan", steps: [{ id: "read", topicStep: "read", target: "items.list", advanceOn: { type: "manual" } }] });
export const changeAPlan = guide({ id: "change-a-plan", keywords: ["plan"], steps: [{ id: "open", topicStep: "open", target: "plans.view", advanceOn: { type: "manual" } }] });

export const FIXTURE_GUIDES: Readonly<Record<string, LiveGuide>> = Object.fromEntries(
	[addAnItem, setADefaultChannel, connectAChannel, closeATicket, useYourOwnDomain, addABadge, readAnItem, tourTheItemsPage, changeYourLanguage, postAnUpdate, subscribeToUpdates, changeAPlan].map((definition) => [definition.id, definition]),
);

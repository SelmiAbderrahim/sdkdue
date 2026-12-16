// Where a step happens: a dashboard path plus, at most, the `panel` and `tab` search parameters. No other
// search parameter is ever read into the guide's state, its storage or its analytics: a filter, a search text or a
// token never travels through the guide. Pure; small enough for the entry chunk.

/** What the guide reads of the current location. */
export interface GuideLocation {
	pathname: string;
	/** The dashboard's open panel (`?panel=`), validated by its route. */
	panel: string | null;
	/** The page's open tab (`?tab=`), validated by its route (its default included). */
	tab: string | null;
}

/** The only search parameters a step's route may name. */
export const GUIDE_LOCATION_PARAMS = ["panel", "tab"] as const;
type LocationParam = (typeof GUIDE_LOCATION_PARAMS)[number];

const VALUE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/i;

interface Template {
	path: string[];
	params: Partial<Record<LocationParam, string>>;
	/** A parameter other than `panel`/`tab`, or a malformed one. */
	malformed: boolean;
}

function parseTemplate(template: string): Template {
	const [path = "", query = ""] = template.split("?", 2);
	const params: Partial<Record<LocationParam, string>> = {};
	let malformed = false;
	for (const pair of query ? query.split("&") : []) {
		const [key, value = ""] = pair.split("=", 2);
		if ((key === "panel" || key === "tab") && VALUE.test(value) && params[key] === undefined) params[key] = value;
		else malformed = true;
	}
	return { path: path.split("/").filter(Boolean), params, malformed };
}

function pathMatches(want: readonly string[], pathname: string): boolean {
	const have = pathname.split("/").filter(Boolean);
	for (const [index, part] of want.entries()) {
		if (part === "*") return true;
		const segment = have[index];
		if (segment === undefined) return false;
		if (!part.startsWith(":") && part !== segment) return false;
	}
	return want.length === have.length;
}

/**
 * Whether a route template takes a location: its path matches, and each parameter it names has that value. A template
 * that names no panel matches only while no panel is open (a panel is a screen over the page); a template that names
 * no tab matches any tab.
 */
export function guideRouteMatches(template: string, location: GuideLocation): boolean {
	const parsed = parseTemplate(template);
	if (parsed.malformed || !pathMatches(parsed.path, location.pathname || "/")) return false;
	if ((parsed.params.panel ?? null) !== (location.panel ?? null)) return false;
	return parsed.params.tab === undefined || parsed.params.tab === location.tab;
}

/** Whether a template is a valid step route: a dashboard path, and only `panel`/`tab` parameters. */
export function guideRouteIsValid(template: string): boolean {
	return template.startsWith("/dashboard") && !parseTemplate(template).malformed;
}

/** Whether a route template has no parameter to fill, so a link can lead there ("Take me there", "Do it for me"). */
export function guideRouteIsAddress(template: string): boolean {
	return !parseTemplate(template).path.some((part) => part.startsWith(":") || part === "*");
}

/** The address of a location as the guide keeps it: the path, then only `panel` and `tab`. */
export function guideAddressOf(location: GuideLocation): string {
	const query = new URLSearchParams();
	if (location.panel) query.set("panel", location.panel);
	if (location.tab) query.set("tab", location.tab);
	const search = query.toString();
	return search ? `${location.pathname}?${search}` : location.pathname;
}

/** Whether a kept address is one the guide may lead to: a dashboard path with at most `panel` and `tab`. */
export function guideAddressIsSafe(address: string): boolean {
	if (address.length > 300 || !address.startsWith("/dashboard") || address.startsWith("//") || /[\s\\#]/.test(address)) return false;
	const [path = "", query = ""] = address.split("?", 2);
	if (!/^\/dashboard(?:\/[A-Za-z0-9._~%-]+)*$/.test(path)) return false;
	return !query || query.split("&").every((pair) => {
		const [key, value = ""] = pair.split("=", 2);
		return (key === "panel" || key === "tab") && VALUE.test(value);
	});
}

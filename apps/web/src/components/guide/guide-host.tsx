// The live guide's lazy chunk: loaded by `GuideMount` on the first request (the launcher, a deep link, a stored run).
// It loads the guide's words, joins the runtime to the router, the account's saved preferences and the cached facts
// the picker suggests from, and draws the picker.
import { useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { LiveGuideId } from "@sdkdue/db/guide-ids";
import { portfolioKeys } from "@/hooks/portfolio/queryKeys";
import type { ListingList } from "@/types/portfolio";
import { useAccountPreferences, useCompleteGuide } from "@/hooks/engagement/useEngagement";
import { requestGuide } from "@/lib/guide/bridge";
import { publicGuideHref } from "@/lib/guide/public";
import { LIVE_GUIDES as guides } from "@/lib/guide/catalogue";
import { guideIsPast, stepFactHolds, suggestGuides, type GuideFacts } from "@/lib/guide/facts";
import { readGuidePrefs, readGuideStopped, readGuideStoppedAddresses, takePendingGuide, writeGuideStopped } from "@/lib/guide/storage";
import { guideTopicById, GUIDE_TOPICS } from "@/lib/guide/topics";
import { guideGroupName, guideResultLine, guideScreenName, guideSearchOptions, guideStepWords, guideTopicKeywords, guideTopicTitle, guideWordsLoaded, loadGuideWords } from "@/lib/guide/words";
import type { GuideLocation } from "@/lib/guide/location";
import { loadGuidePageWords } from "@/lib/guide/page-words";
import { GuidePicker, type GuidePickerRow } from "./guide-picker";
import { GuideRuntime, type GuideApi, type GuideText } from "./guide-runtime";
import { liveGuideCanResume, liveGuideNumbering } from "@/lib/guide/engine";
import type { LiveGuide } from "@/lib/guide/types";
import { PortfolioService } from "@/services/portfolio/portfolioService";

const VALUE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/i;

export { publicGuideHref } from "@/lib/guide/public";

/** Loads the guide's words ahead of the first press: the launcher calls it on pointer-over and focus. */
export function warmGuideWords(i18n: Parameters<typeof loadGuideWords>[0]): Promise<void> {
	return guideWordsLoaded(i18n) ? Promise.resolve() : loadGuideWords(i18n);
}

export interface GuideHostProps {
	userId: string;
}

export default function GuideHost({ userId }: GuideHostProps) {
	const { t, i18n } = useTranslation("guide");
	const client = useQueryClient();
	const routerLocation = useLocation();
	const navigate = useNavigate();
	const preferences = useAccountPreferences();
	const complete = useCompleteGuide();
	const [ready, setReady] = useState(() => guideWordsLoaded(i18n));
	// The namespaces the steps' control markers name (`<ui>listing:tabs.evidence</ui>`) load with the guide's words, so a
	// card names a control of another page (a step's opener, the away card) by its label; drawn again once they are here.
	const [, setMarkerWords] = useState(0);
	const language = i18n.resolvedLanguage ?? i18n.language ?? "en";

	useEffect(() => {
		let live = true;
		void loadGuidePageWords(i18n).catch(() => undefined).then(() => {
			if (!live) return;
			setReady(true);
			setMarkerWords((count) => count + 1);
		});
		return () => { live = false; };
	}, [i18n, language]);

	// A deep link's guide, kept for the visit while the person signed in: started once the words are here.
	useEffect(() => {
		if (!ready) return;
		const pending = takePendingGuide();
		if (pending && guides[pending]) requestGuide(pending, "deep_link");
	}, [ready]);

	const search = routerLocation.search as Record<string, unknown>;
	const panel = typeof search.panel === "string" && VALUE.test(search.panel) ? search.panel : null;
	const tab = typeof search.tab === "string" && VALUE.test(search.tab) ? search.tab : null;
	const location = useMemo<GuideLocation>(() => ({ pathname: routerLocation.pathname, panel, tab }), [routerLocation.pathname, panel, tab]);

	const text = useMemo<GuideText>(() => ({
		title: (id) => guideTopicTitle(t, id),
		result: (id) => guideResultLine(t, i18n, id),
		step: (id, step, variant) => guideStepWords(t, i18n, id, step, variant),
		screen: guideScreenName,
	}), [t, i18n]);

	const go = useCallback((to: string) => { void navigate({ href: to }); }, [navigate]);
	const completed: readonly LiveGuideId[] = preferences.data?.guidesCompleted ?? readGuidePrefs(userId).completed;
	const searchOptions = useMemo(() => guideSearchOptions(t), [t]);
	const completedKey = completed.join(",");
	// Repaired on read with no migration: a guide the account finished keeps no stored "in progress" place.
	useEffect(() => {
		const stopped = readGuideStopped(userId);
		for (const id of completedKey ? (completedKey.split(",") as LiveGuideId[]) : []) if (stopped[id] !== undefined) writeGuideStopped(userId, id, null);
	}, [completedKey, userId]);

	// Cached data only: the active count of the portfolio list read last. A listing write refreshes only
	// the list on screen; one read before it (another filter, the dashboard behind the import page) stays in the cache
	// with its old count, so the first list found is not enough.
	const cachedFacts = useCallback((): GuideFacts => {
		const listings = client.getQueryCache().findAll({ queryKey: portfolioKeys.listings() })
			.sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)
			.map((query) => (query.state.data as ListingList | undefined)?.usage?.active)
			.find((value) => value !== undefined);
		return listings === undefined ? {} : { listings };
	}, [client]);

	// The facts a guide's steps follow (an empty portfolio) are loaded once before the first
	// guide can start, from the same query the dashboard reads; a failed read leaves them unknown.
	const [factsReady, setFactsReady] = useState(false);
	useEffect(() => {
		let live = true;
		const facts = cachedFacts();
		const loads: Promise<unknown>[] = [];
		if (facts.listings === undefined) loads.push(client.ensureQueryData({ queryKey: portfolioKeys.list({ limit: 1 }), queryFn: ({ signal }) => PortfolioService.listListings({ limit: 1 }, signal) }));
		void Promise.allSettled(loads).then(() => { if (live) setFactsReady(true); });
		return () => { live = false; };
		// Once per mount: later reads keep the cache fresh by themselves.
	}, []);
	/** "Step N of M" for a run of this guide, from the facts as they stand now (frozen by the runtime at the start). */
	const numbering = useCallback((guide: LiveGuide) => {
		const facts = cachedFacts();
		return liveGuideNumbering(guide, (fact) => stepFactHolds(fact, facts));
	}, [cachedFacts]);

	const picker = useCallback((api: GuideApi) => {
		const facts = cachedFacts();
		const stopped = readGuideStopped(userId);
		const rows: GuidePickerRow[] = [];
		for (const [id, guide] of Object.entries(guides) as [LiveGuideId, NonNullable<(typeof guides)[LiveGuideId]>][]) {
			const topic = guideTopicById(id);
			if (!topic) continue;
			const numbers = liveGuideNumbering(guide, (fact) => stepFactHolds(fact, facts));
			rows.push({
				id,
				title: guideTopicTitle(t, id),
				keywords: [...guideTopicKeywords(t, id), ...guide.keywords.map((key) => t(`keywords.${key}`))],
				group: topic.group,
				groupName: guideGroupName(t, topic.group),
				steps: numbers.total,
				length: guide.steps.length,
				resumeNumber: stopped[id] === undefined ? null : (numbers.numbers[stopped[id]!] ?? null),
				// Done comes from the saved list only and wins; a stored place past the guide's end is ignored.
				resumeAt: completed.includes(id) || (stopped[id] ?? guide.steps.length) >= guide.steps.length ? null : stopped[id]!,
				resumable: stopped[id] !== undefined && stopped[id]! < guide.steps.length && liveGuideCanResume(guide, stopped[id]!, readGuideStoppedAddresses(userId, id)),
				done: completed.includes(id),
			});
		}
		// The index's order: the topics' order, which the registry holds.
		const order = new Map(GUIDE_TOPICS.map((topic, at) => [topic.id, at]));
		rows.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
		return (
			<GuidePicker
				rows={rows}
				suggested={suggestGuides(facts, guides, completed, location)}
				onStart={(id, options) => api.startGuide(id, { source: options.source, fromStep: options.fromStep })}
				onClose={api.closePicker}
				readAllHref={publicGuideHref(language)}
				search={searchOptions}
			/>
		);
	}, [userId, t, completed, language, location, searchOptions, cachedFacts]);

	if (!ready || !factsReady) return null;
	return (
		<GuideRuntime
			guides={guides}
			text={text}
			userId={userId}
			location={location}
			navigate={go}
			fullGuideHref={(id) => publicGuideHref(language, id)}
			completed={completed}
			isPast={(id) => guideIsPast(id, cachedFacts())}
			numbering={numbering}
			onCompleted={(id) => complete.mutate(id)}
			picker={picker}
			pageBusy={() => client.isFetching() > 0}
		/>
	);
}

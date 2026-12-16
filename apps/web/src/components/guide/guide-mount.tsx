// The live guide's part of the dashboard's entry chunk: the "Guide me" button, the deep link, and the
// lazy load of everything else. It reads only the bridge and the device's small records; the runtime, the guides,
// the topics and the words load with `guide-host` on the first request, a stored run or a kept deep link. With no live
// guide in the registry there is no button.
import { useNavigate } from "@tanstack/react-router";
import { Component, lazy, Suspense, useEffect, useState, type ComponentType, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useAccountPreferences, useCompleteGuide } from "@/hooks/engagement/useEngagement";
import { LIVE_GUIDE_IDS } from "@sdkdue/db/guide-ids";
import { requestGuidePicker, setGuideWarmer, stopGuideTypeAhead, takeGuideRequest, useGuideBusy, useGuideLauncherHidden, useGuideRequest } from "@/lib/guide/bridge";
import { GUIDE_LINK_PARAM, guideLinkValue, listenToGuideSignalsOffTour } from "@/lib/guide/entry";
import { guidesFinishedBy } from "@/lib/guide/final-signals";
import { guideIsPending, guideRunIsStored, keepPendingGuide, readGuideLauncherShown } from "@/lib/guide/launcher-storage";
import { guideLauncherHiddenOn, useGuideLauncherZone } from "@/lib/guide/launcher-zone";
import { GuideLauncher } from "./guide-launcher";

const loadHost = () => import("./guide-host");
type HostComponent = ComponentType<{ userId: string }>;

export interface GuideMountProps {
	userId: string;
	pathname: string;
	search: Record<string, unknown>;
}

export function GuideMount({ userId, pathname, search }: GuideMountProps) {
	const { t, i18n } = useTranslation("common");
	const navigate = useNavigate();
	const preferences = useAccountPreferences();
	const request = useGuideRequest();
	const busy = useGuideBusy();
	const hidden = useGuideLauncherHidden();
	const [wanted, setWanted] = useState(() => guideRunIsStored(userId) || guideIsPending());
	// `lazy` keeps a failed import: after a failure the next request loads through a fresh one.
	const [Host, setHost] = useState<HostComponent>(() => lazy(loadHost));

	// `/dashboard?guide=<id>`: kept for the visit by its shape, taken out of the address, and started by the runtime.
	const linked = guideLinkValue(search[GUIDE_LINK_PARAM]);
	useEffect(() => {
		if (!linked) return;
		keepPendingGuide(linked);
		setWanted(true);
		const rest = { ...search };
		delete rest[GUIDE_LINK_PARAM];
		void navigate({ to: pathname, search: rest as never, replace: true, resetScroll: false });
	}, [linked, pathname, search, navigate]);

	useEffect(() => {
		if (request) setWanted(true);
	}, [request]);

	// The picker opened about a second after the press: its chunk and words start loading as soon as the pointer
	// is over the button or it has the focus. The import stays dynamic, so nothing moves into the entry chunk.
	const warm = () => {
		void loadHost().then((host) => host.warmGuideWords(i18n)).catch(() => undefined);
	};
	useEffect(() => {
		setGuideWarmer(() => {
			void loadHost().then((host) => host.warmGuideWords(i18n)).catch(() => undefined);
		});
		return () => setGuideWarmer(null);
	}, [i18n]);
	// A guide's last step done outside the tour: when its final commit signal comes while the guide has a stored
	// "in progress" place but is not the one running, it is recorded complete and the place is cleared. A guide never
	// started (no stored place) is not recorded.
	const { mutate: completeGuide } = useCompleteGuide();
	const completedList = preferences.data?.guidesCompleted;
	useEffect(() => {
		listenToGuideSignalsOffTour((signal) => {
			const ids = guidesFinishedBy(signal);
			if (!ids.length) return;
			// The storage module stays out of the entry chunk: it loads on the first such signal.
			void import("@/lib/guide/storage").then(({ readGuideRun, readGuideStopped, writeGuideStopped }) => {
				const running = readGuideRun(userId)?.guide;
				const stopped = readGuideStopped(userId);
				for (const id of ids) {
					if (id === running || stopped[id] === undefined) continue;
					writeGuideStopped(userId, id, null);
					if (!completedList?.includes(id)) completeGuide(id);
				}
			}).catch(() => undefined);
		});
		return () => listenToGuideSignalsOffTour(null);
	}, [userId, completedList, completeGuide]);
	const shown = LIVE_GUIDE_IDS.length > 0 && (preferences.data?.guideLauncher ?? readGuideLauncherShown(userId)) && !guideLauncherHiddenOn(pathname);
	useGuideLauncherZone(shown);
	return (
		<>
			{shown && !busy && !hidden && <GuideLauncher label={t("guideLauncher.label")} name={t("guideLauncher.open")} onOpen={requestGuidePicker} onWarm={warm} route={pathname} />}
			{wanted && (
				<GuideLoadBoundary onFail={() => { takeGuideRequest(); setWanted(false); setHost(() => lazy(loadHost)); }}>
					<Suspense fallback={null}>
						<Host userId={userId} />
					</Suspense>
				</GuideLoadBoundary>
			)}
		</>
	);
}

/** The chunk failed to load (offline, a new deploy): the guide is not drawn and the next press loads it again. */
class GuideLoadBoundary extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
	override state = { failed: false };
	static getDerivedStateFromError(): { failed: boolean } {
		return { failed: true };
	}
	override componentDidCatch(): void {
		stopGuideTypeAhead();
		this.props.onFail();
	}
	override render(): ReactNode {
		return this.state.failed ? null : this.props.children;
	}
}

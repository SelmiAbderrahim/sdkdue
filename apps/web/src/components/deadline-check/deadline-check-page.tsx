/**
 * `/deadline-check` — the free deadline check: up to three apps, each
 * with a form factor and a target API level, answered at once from Google Play's published rules, with a way to
 * keep the apps in a free account.
 *
 * Router-free and without React Query, so the prerender renders it in every language. The first paint holds no
 * result (the rows start empty), so the build-time date never shows.
 *
 * @module components/deadline-check/deadline-check-page
 */

import { useTranslation } from "react-i18next";

import { Container } from "@/components/landing/primitives";
import { MarketingSeo } from "@/components/marketing/marketing-seo";
import { PageHero } from "@/components/public/page-hero";
import { PublicLayout } from "@/components/public/public-layout";

import { DeadlineCalculator } from "./deadline-calculator";

export const DEADLINE_CHECK_PATH = "/deadline-check";

export function DeadlineCheckPage({ navigate }: { /** Tests only: where "save" goes instead of a page load. */ navigate?: (href: string) => void } = {}) {
	const { t } = useTranslation("deadlineCheck");
	return (
		<>
			<MarketingSeo
				path={DEADLINE_CHECK_PATH}
				title={t("meta.title")}
				description={t("meta.description")}
				breadcrumbs={[
					{ name: t("breadcrumb.home"), path: "/" },
					{ name: t("breadcrumb.page"), path: DEADLINE_CHECK_PATH },
				]}
			/>
			<PublicLayout hero={<PageHero eyebrow={t("hero.eyebrow")} title={t("hero.title")} subtitle={t("hero.lede")} />}>
				<section className="pb-16 pt-6 sm:pb-24">
					<Container>
						<DeadlineCalculator navigate={navigate} />
					</Container>
				</section>
			</PublicLayout>
		</>
	);
}

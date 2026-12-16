/**
 * The public how-to guide's index — `/guide`.
 *
 * Every topic of this build, by group, with its title and summary. The full grouped list is in the prerendered HTML:
 * the filter only hides rows once the app runs, and a no-match line links back to the groups. A plain grouped list,
 * no card grid. Router-free and query-free, so it prerenders in every language (`prerender/routes`).
 *
 * @module components/marketing/guide/guide-index-page
 */
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { Container } from "@/components/landing/primitives";
import { MarketingSeo } from "@/components/marketing/marketing-seo";
import { PageHero } from "@/components/public/page-hero";
import { PublicLayout } from "@/components/public/public-layout";
import { GUIDE_INDEX_PATH, guideTopicMatches, guideTopicPath } from "@/lib/guide/public";
import { guideSearchIgnoreList } from "@/lib/guide/search";
import { GUIDE_GROUPS, GUIDE_TOPICS } from "@/lib/guide/topics";
import { localizedPageUrl, useLocalizedHref, usePageLanguage } from "@/lib/seo";

import { GUIDE_H2, GUIDE_LINK, GuideBreadcrumbs } from "./guide-parts";

export function GuideIndexPage() {
	const { t } = useTranslation("guide");
	const localize = useLocalizedHref();
	const language = usePageLanguage();
	const [query, setQuery] = useState("");
	const filterId = useId();
	const topics = GUIDE_TOPICS;
	const ignore = guideSearchIgnoreList(t("search.ignore"));
	const shown = new Set(
		topics
			.filter((topic) => guideTopicMatches(query, t(`topics.${topic.id}.title`), [t(`topics.${topic.id}.summary`), t(`topics.${topic.id}.keywords`)], { ignore }))
			.map((topic) => topic.id),
	);
	const groups = GUIDE_GROUPS.filter((group) => topics.some((topic) => topic.group === group));
	const breadcrumbs = [
		{ name: t("page.home"), path: "/" },
		{ name: t("page.breadcrumb"), path: GUIDE_INDEX_PATH },
	];

	const itemList = {
		"@type": "ItemList",
		"@id": `${localizedPageUrl(GUIDE_INDEX_PATH, language)}#topics`,
		name: t("page.index.h1"),
		itemListElement: topics.map((topic, index) => ({
			"@type": "ListItem",
			position: index + 1,
			name: t(`topics.${topic.id}.title`),
			url: localizedPageUrl(guideTopicPath(topic.id), language),
		})),
	};

	return (
		<>
			<MarketingSeo
				path={GUIDE_INDEX_PATH}
				title={t("page.index.metaTitle")}
				description={t("page.index.metaDescription")}
				breadcrumbs={breadcrumbs}
				pageType="CollectionPage"
				nodes={[itemList]}
			/>
			<PublicLayout
				hero={
					<>
						<GuideBreadcrumbs items={breadcrumbs} />
						<PageHero eyebrow={t("page.index.eyebrow")} title={t("page.index.h1")} subtitle={t("page.index.intro")} />
					</>
				}
			>
				<Container className="max-w-3xl pb-16">
					<div data-guide-index>
						<div className="grid gap-2 pb-6" role="search">
							<label htmlFor={filterId} className="text-sm font-medium text-foreground">{t("page.index.filter")}</label>
							<input
								id={filterId}
								type="search"
								value={query}
								onChange={(event) => setQuery(event.target.value)}
								aria-describedby={`${filterId}-hint`}
								autoComplete="off"
								className="min-h-11 w-full rounded-md border bg-background px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
							/>
							<p id={`${filterId}-hint`} className="text-sm text-muted-foreground">{t("page.index.filterHint")}</p>
						</div>
						<nav id="guide-groups" aria-label={t("page.index.groups")} className="flex scroll-mt-20 flex-wrap gap-x-4 gap-y-1 pb-6 text-sm">
							{groups.map((group) => (
								<a key={group} href={`#${group}`} className={`${GUIDE_LINK} min-w-11 justify-center`}>
									{t(`groups.${group}`)}
								</a>
							))}
						</nav>
						<p role="status" className="text-sm text-foreground empty:hidden">
							{shown.size === 0 ? (
								<>
									{t("page.index.noMatch", { query })}{" "}
									<a href="#guide-groups" className={GUIDE_LINK}>{t("page.index.browse")}</a>
								</>
							) : null}
						</p>
						{groups.map((group) => {
							const inGroup = topics.filter((topic) => topic.group === group);
							const visible = inGroup.filter((topic) => shown.has(topic.id));
							return (
								<section key={group} id={group} aria-labelledby={`${group}-title`} className="scroll-mt-20 border-t py-6" hidden={visible.length === 0}>
									<h2 id={`${group}-title`} className={GUIDE_H2}>{t(`groups.${group}`)}</h2>
									<ul className="mt-3 grid">
										{inGroup.map((topic) => (
											<li key={topic.id} hidden={!shown.has(topic.id)} className="border-b last:border-b-0">
												<a href={localize(guideTopicPath(topic.id))} className="grid gap-1 rounded-md px-2 py-3 transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
													<span className="font-medium text-primary underline underline-offset-4 dark:text-foreground">{t(`topics.${topic.id}.title`)}</span>
													<span className="text-sm text-muted-foreground">{t(`topics.${topic.id}.summary`)}</span>
												</a>
											</li>
										))}
									</ul>
								</section>
							);
						})}
					</div>
				</Container>
			</PublicLayout>
		</>
	);
}

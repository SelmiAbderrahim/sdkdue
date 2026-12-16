/**
 * A public how-to guide topic — `/guide/<slug>`.
 *
 * Top to bottom: the breadcrumb trail, title and intro; "Before you start"; the steps as an ordered list with
 * `#step-<id>` anchors, controls named by the label they print in the reader's language, and a picture where the
 * screenshot manifest holds one; "What happens next"; "If something does not work"; related guides; the actions
 * ("Show me in the app", "Open {page} in the app", "No account yet? Create one"); the date it was last checked. The
 * `HowTo` node's steps are exactly the steps on the page. The non-affiliation notice comes with the public layout.
 * Router-free and query-free, so it prerenders in every language.
 *
 * @module components/marketing/guide/guide-topic-page
 */
import { useTranslation } from "react-i18next";

import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/landing/primitives";
import { MarketingSeo } from "@/components/marketing/marketing-seo";
import { PageHero } from "@/components/public/page-hero";
import { PublicLayout } from "@/components/public/public-layout";
import { formatDate } from "@/lib/date-format";
import { GUIDE_INDEX_PATH, guideShowMeHref, guideStartPageKey, guideTopicPath, guideTroubleParts } from "@/lib/guide/public";
import { guideShot } from "@/lib/guide/shots";
import { guidePlainText } from "@/lib/guide/text";
import { guideTopicById, type GuideTopic } from "@/lib/guide/topics";
import { localizedPageUrl, useLocalizedHref, usePageLanguage } from "@/lib/seo";
import { cn } from "@/lib/utils";

import { GUIDE_H2, GUIDE_LINK, GuideBreadcrumbs } from "./guide-parts";
import { GuideRichText } from "./guide-rich-text";

export function GuideTopicPage({ topic }: { topic: GuideTopic }) {
	const { t } = useTranslation(["guideTopics", "guide", "common"]);
	const localize = useLocalizedHref();
	const language = usePageLanguage();
	const path = guideTopicPath(topic.id);
	const base = `guideTopics:${topic.id}`;
	const title = t(`guide:topics.${topic.id}.title`);
	const label = (key: string) => t(key);
	const before = t(`${base}.before`, { defaultValue: "" });
	const trouble = t(`${base}.trouble`, { defaultValue: "" });
	const troubleParts = trouble ? guideTroubleParts(trouble) : null;
	const linked = (ids: readonly string[]) => ids.map((id) => guideTopicById(id)).filter((other): other is GuideTopic => Boolean(other));
	const showMe = guideShowMeHref(topic.id);
	const startKey = guideStartPageKey(topic.start);
	const readNext = linked(topic.related)[0];
	// The marked steps' pictures in this language; the first one loads at once, the others when scrolled to.
	const shots = new Map(topic.steps.filter((step) => step.shot).map((step) => [step.id, guideShot(language, topic.id, step.id)] as const));
	const firstShot = topic.steps.find((step) => shots.get(step.id))?.id;
	const breadcrumbs = [
		{ name: t("guide:page.home"), path: "/" },
		{ name: t("guide:page.breadcrumb"), path: GUIDE_INDEX_PATH },
		{ name: title, path },
	];

	const howTo = {
		"@type": "HowTo",
		"@id": `${localizedPageUrl(path, language)}#howto`,
		name: title,
		description: guidePlainText(t(`${base}.intro`), label),
		inLanguage: language,
		step: topic.steps.map((step, index) => ({
			"@type": "HowToStep",
			position: index + 1,
			name: t(`${base}.steps.${step.id}.title`),
			text: guidePlainText(t(`${base}.steps.${step.id}.text`), label),
			url: `${localizedPageUrl(path, language)}#step-${step.id}`,
		})),
	};

	return (
		<>
			<MarketingSeo
				path={path}
				title={t(`${base}.metaTitle`)}
				description={t(`${base}.metaDescription`)}
				breadcrumbs={breadcrumbs}
				ogType="article"
				nodes={[howTo]}
			/>
			<PublicLayout
				hero={
					<>
						<GuideBreadcrumbs items={breadcrumbs} />
						<PageHero eyebrow={t(`guide:groups.${topic.group}`)} title={title} subtitle={<GuideRichText text={t(`${base}.intro`)} />} />
					</>
				}
			>
				<Container className="max-w-3xl pb-16">
					<article className="grid grid-cols-[minmax(0,1fr)] gap-10" data-guide-topic={topic.id}>
						{(before || topic.before.length > 0) && (
							<section aria-labelledby="guide-before" className="grid gap-3">
								<h2 id="guide-before" className={GUIDE_H2}>{t("guide:page.topic.before")}</h2>
								{before && <p className="leading-relaxed text-foreground"><GuideRichText text={before} /></p>}
								{topic.before.length > 0 && (
									<ul className="grid">
										{linked(topic.before).map((other) => (
											<li key={other.id}><a href={localize(guideTopicPath(other.id))} className={GUIDE_LINK}>{t(`guide:topics.${other.id}.title`)}</a></li>
										))}
									</ul>
								)}
							</section>
						)}

						<section aria-labelledby="guide-steps" className="grid gap-4">
							<h2 id="guide-steps" className={GUIDE_H2}>{t("guide:page.topic.steps")}</h2>
							<ol className="grid gap-6">
								{topic.steps.map((step, index) => {
									const shot = shots.get(step.id);
									const stepTitle = t(`${base}.steps.${step.id}.title`);
									return (
										<li key={step.id} id={`step-${step.id}`} className="grid scroll-mt-24 grid-cols-[auto_1fr] gap-x-4 gap-y-2">
											<span aria-hidden="true" className="grid size-8 place-items-center rounded-md border bg-muted text-sm font-semibold tabular-nums text-foreground">{index + 1}</span>
											<div className="grid min-w-0 gap-2">
												<h3 className="text-lg font-semibold text-foreground">{stepTitle}</h3>
												<p className="leading-relaxed text-foreground"><GuideRichText text={t(`${base}.steps.${step.id}.text`)} /></p>
												{shot ? (
													<figure className="mt-2 grid gap-2" data-guide-shot={step.id}>
														<a href={shot.src} className="block overflow-hidden rounded-lg border bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
															<img
																src={shot.src}
																width={shot.width}
																height={shot.height}
																alt={t("guide:page.topic.shotAlt", { step: index + 1, title: stepTitle })}
																loading={step.id === firstShot ? "eager" : "lazy"}
																decoding="async"
																className="h-auto w-full"
															/>
														</a>
														<figcaption className="text-sm text-muted-foreground">
															{t("guide:page.topic.shotCaption", { step: index + 1, title: stepTitle })}{" "}
															<a href={shot.src} className={GUIDE_LINK}>{t("guide:page.topic.fullSize")}</a>
														</figcaption>
													</figure>
												) : null}
											</div>
										</li>
									);
								})}
							</ol>
						</section>

						<section aria-labelledby="guide-next" className="grid gap-3">
							<h2 id="guide-next" className={GUIDE_H2}>{t("guide:page.topic.next")}</h2>
							<p className="leading-relaxed text-foreground"><GuideRichText text={t(`${base}.result`)} /></p>
							{readNext && (
								<p><a href={localize(guideTopicPath(readNext.id))} className={GUIDE_LINK}>{t("guide:page.topic.readNext", { title: t(`guide:topics.${readNext.id}.title`) })}</a></p>
							)}
						</section>

						{trouble && (
							<section aria-labelledby="guide-trouble" className="grid gap-3">
								<h2 id="guide-trouble" className={GUIDE_H2}>{t("guide:page.topic.trouble")}</h2>
								{troubleParts ? (
									<dl className="grid gap-1 rounded-lg border p-4">
										<dt className="font-medium text-foreground"><GuideRichText text={troubleParts.problem} /></dt>
										<dd className="leading-relaxed text-muted-foreground"><GuideRichText text={troubleParts.fix} /></dd>
									</dl>
								) : (
									<p className="leading-relaxed text-foreground"><GuideRichText text={trouble} /></p>
								)}
							</section>
						)}

						{topic.related.length > 0 && (
							<section aria-labelledby="guide-related" className="grid gap-3">
								<h2 id="guide-related" className={GUIDE_H2}>{t("guide:page.topic.related")}</h2>
								<ul className="grid">
									{linked(topic.related).map((other) => (
										<li key={other.id}><a href={localize(guideTopicPath(other.id))} className={GUIDE_LINK}>{t(`guide:topics.${other.id}.title`)}</a></li>
									))}
								</ul>
							</section>
						)}

						<section aria-labelledby="guide-actions" className="grid gap-3 rounded-lg border p-4">
							<h2 id="guide-actions" className="sr-only">{t("guide:page.topic.actions")}</h2>
							<div className="flex flex-wrap gap-3">
								{showMe && (
									<a href={showMe} className={cn(buttonVariants({ variant: "default" }), "min-h-11 max-w-full whitespace-normal text-center")} data-guide-show-me>
										{t("guide:page.topic.showMe")}
									</a>
								)}
								{topic.start.startsWith("/dashboard") && (
									<a href={topic.start} className={cn(buttonVariants({ variant: "outline" }), "min-h-11 max-w-full whitespace-normal text-center")}>
										{startKey ? t("guide:page.topic.openPage", { page: t(startKey) }) : t("guide:page.topic.openApp")}
									</a>
								)}
							</div>
							<p className="text-sm text-foreground">
								{t("guide:page.topic.noAccount")}{" "}
								<a href="/signup" className={GUIDE_LINK}>{t("guide:page.topic.createOne")}</a>
							</p>
						</section>

						<p className="text-sm text-muted-foreground">
							{t("guide:page.topic.updated", { date: formatDate(`${topic.updatedOn}T12:00:00Z`, language, "UTC", { dateStyle: "long" }) })}
						</p>
					</article>
				</Container>
			</PublicLayout>
		</>
	);
}

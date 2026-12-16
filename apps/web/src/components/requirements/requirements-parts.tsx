/**
 * Pieces shared by the requirement hub and the form-factor pages: the visible breadcrumb trail (the same trail
 * `MarketingSeo` publishes as `BreadcrumbList`), a plain page block and the call to action to the deadline check
 * and to sign-up.
 *
 * @module components/requirements/requirements-parts
 */

import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Container, SectionHeading } from "@/components/landing/primitives";
import type { MarketingBreadcrumb } from "@/components/marketing/marketing-seo";
import { useLocalizedHref } from "@/lib/seo";
import { cn } from "@/lib/utils";

/** Canonical path of the requirement hub. */
export const REQUIREMENTS_PATH = "/requirements";

/** The trail as links, the last entry as the current page. */
export function RequirementsBreadcrumbs({ items }: { items: MarketingBreadcrumb[] }) {
	const { t } = useTranslation("requirements");
	const localize = useLocalizedHref();
	return (
		<Container className="pt-6">
			<nav aria-label={t("breadcrumb.label")}>
				<ol className="flex flex-wrap items-center gap-x-1 text-sm text-muted-foreground">
					{items.map((item, index) => {
						const last = index === items.length - 1;
						return (
							<li key={item.path} className="inline-flex items-center gap-1">
								{index > 0 ? <ChevronRight className="h-3.5 w-3.5 rtl:scale-x-[-1]" aria-hidden="true" /> : null}
								{last ? (
									<span aria-current="page" className="text-foreground">{item.name}</span>
								) : (
									<a href={localize(item.path)} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md underline-offset-4 transition-colors duration-150 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
										{item.name}
									</a>
								)}
							</li>
						);
					})}
				</ol>
			</nav>
		</Container>
	);
}

/** A page section without its own analytics id (the page's main section carries `requirements`). */
export function Block({ children, className, labelledBy }: { children: ReactNode; className?: string; labelledBy?: string }) {
	return (
		<section aria-labelledby={labelledBy} className={cn("scroll-mt-20 py-10 sm:py-14", className)}>
			<Container>{children}</Container>
		</section>
	);
}

/** "Check your apps" band: the calculator first, then a free account. */
export function RequirementsCta() {
	const { t } = useTranslation("requirements");
	const localize = useLocalizedHref();
	return (
		<Block labelledBy="requirements-cta-title">
			<div className="pp-card flex flex-col items-start gap-6 p-6 sm:p-8">
				<SectionHeading align="start" id="requirements-cta-title" title={t("cta.title")} subtitle={t("cta.body")} />
				<div className="flex flex-wrap items-center gap-3">
					<a href={localize("/deadline-check")} className="pp-cta">
						{t("cta.check")}
					</a>
					<a href="/signup" className="pp-btn">
						{t("cta.signup")}
					</a>
				</div>
			</div>
		</Block>
	);
}

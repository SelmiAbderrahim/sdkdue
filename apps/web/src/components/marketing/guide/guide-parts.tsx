/**
 * Pieces shared by the public guide's index and topic pages: the visible breadcrumb trail (the same trail
 * `MarketingSeo` publishes as `BreadcrumbList`) and the shared link and heading classes. Router-free.
 *
 * @module components/marketing/guide/guide-parts
 */
import { ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Container } from "@/components/landing/primitives";
import type { MarketingBreadcrumb } from "@/components/marketing/marketing-seo";
import { useLocalizedHref } from "@/lib/seo";

/** A link in running guide text that is also a target of its own: 44 px tall. */
export const GUIDE_LINK = "inline-flex min-h-11 items-center rounded-md text-primary underline underline-offset-4 transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-foreground";
export const GUIDE_H2 = "text-xl font-semibold tracking-tight text-foreground";

export function GuideBreadcrumbs({ items }: { items: MarketingBreadcrumb[] }) {
	const { t } = useTranslation("guide");
	const localize = useLocalizedHref();
	return (
		<Container className="pt-6">
			<nav aria-label={t("page.breadcrumbLabel")}>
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

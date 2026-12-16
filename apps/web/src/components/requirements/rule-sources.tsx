/**
 * Google's pages the target API rules are read from: `RULE_SOURCES` first, then each rule's own `sourceUrl`,
 * without repeats. Shown with the host so a reader sees where a link goes before following it. Shown even when
 * the rule table is empty.
 *
 * @module components/requirements/rule-sources
 */

import { ExternalLink } from "lucide-react";
import { useTranslation } from "react-i18next";

import { RULE_SOURCES, type PublicRule } from "@/lib/public-rules";
import { cn } from "@/lib/utils";

/** `RULE_SOURCES` followed by every rule's source, each once, in first-seen order. */
export function ruleSourceUrls(rules: readonly PublicRule[]): string[] {
	return [...new Set<string>([...RULE_SOURCES, ...rules.map((rule) => rule.sourceUrl)])];
}

/** Host and the rest of a source URL, for display (`https://` dropped). */
export function splitSourceUrl(url: string): { host: string; rest: string } {
	try {
		const parsed = new URL(url);
		return { host: parsed.host, rest: `${parsed.pathname === "/" ? "" : parsed.pathname}${parsed.search}` };
	} catch {
		return { host: url, rest: "" };
	}
}

export function RuleSources({ rules, className }: { rules: readonly PublicRule[]; className?: string }) {
	const { t } = useTranslation("requirements");
	return (
		<ul className={cn("flex flex-col gap-1", className)} data-rule-sources>
			{ruleSourceUrls(rules).map((url) => {
				const { host, rest } = splitSourceUrl(url);
				return (
					<li key={url} className="min-w-0">
						<a
							href={url}
							target="_blank"
							rel="noopener noreferrer"
							className="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-md text-sm underline-offset-4 transition-colors duration-150 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
						>
							<span dir="ltr" className="min-w-0 break-all">
								<span className="font-medium text-foreground">{host}</span>
								<span className="text-muted-foreground">{rest}</span>
							</span>
							<ExternalLink className="h-3.5 w-3.5 flex-none text-muted-foreground rtl:scale-x-[-1]" aria-hidden="true" />
							<span className="sr-only">{t("sources.newTab")}</span>
						</a>
					</li>
				);
			})}
		</ul>
	);
}

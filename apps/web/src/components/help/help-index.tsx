/**
 * The help index (`/dashboard/help`): a filter over the topics (`?q=`), one link per topic of
 * `HELP_TOPICS`, then, where the deployment has a support inbox, the
 * way to reach support, and where it names its repository, the source code.
 *
 * @module components/help/help-index
 */

import { Link } from "@tanstack/react-router";
import { ChevronRight, LifeBuoy, SearchX, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { ContactSupportDialog } from "@/components/support/contact-support-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSupportInfo } from "@/hooks/support/useSupport";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { HELP_TOPICS } from "@/lib/help-topics";
import { SOURCE_REPOSITORY_URL } from "@/lib/operator";

import { topicBodyText } from "./help-body-text";
import { HELP_QUERY_MAX, matchesHelpQuery } from "./help-search";

export function HelpIndexPage({ q, onQueryChange }: { q?: string; onQueryChange?: (q: string) => void } = {}) {
	const { t } = useTranslation("help");
	const [supportOpen, setSupportOpen] = useState(false);
	const supportAvailable = useSupportInfo().data?.available === true;
	useDocumentTitle(t("common:nav.help"));
	// The field keeps exactly what is typed; the URL keeps the trimmed term.
	const [typed, setTyped] = useState(q ?? "");
	const query = typed.trim() || undefined;
	// Title, summary and the page's own words, in the reader's language.
	const topics = HELP_TOPICS.filter((topic) => matchesHelpQuery(`${t(`common:helpTopics.${topic}`)} ${t(`index.summary.${topic}`)} ${topicBodyText(t(topic, { returnObjects: true }))}`, query));
	const change = (value: string) => {
		setTyped(value);
		onQueryChange?.(value);
	};

	return (
		<div className="flex app-page flex-col gap-6">
			<header>
				<h1 className="app-title">{t("common:nav.help")}</h1>
				<p className="text-sm text-muted-foreground">{t("index.description")}</p>
			</header>

			<section aria-labelledby="help-topics-heading" className="flex flex-col gap-3">
				<h2 id="help-topics-heading" className="text-lg font-semibold">{t("index.topicsHeading")}</h2>
				<div className="form-field max-w-md">
					<Label htmlFor="help-filter">{t("index.filterLabel")}</Label>
					{/* Our own clear button, present whenever the field holds text, a load with `?q=` included; the
					    browser's own search cancel is hidden so there is one. */}
					<div className="relative">
						<Input id="help-filter" type="search" value={typed} maxLength={HELP_QUERY_MAX} autoComplete="off" onChange={(event) => change(event.target.value)} aria-describedby="help-filter-count" className={typed ? "pe-12 [&::-webkit-search-cancel-button]:hidden" : "[&::-webkit-search-cancel-button]:hidden"} />
						{typed && (
							<Button
								type="button"
								variant="ghost"
								size="icon"
								className="absolute end-0 top-1/2 h-11 w-11 -translate-y-1/2"
								aria-label={t("index.clearFilter")}
								data-help-filter-clear
								onClick={() => {
									change("");
									document.getElementById("help-filter")?.focus();
								}}
							>
								<X className="h-4 w-4" aria-hidden="true" />
							</Button>
						)}
					</div>
				</div>
				<p id="help-filter-count" role="status" className="sr-only">{query ? t("index.results", { count: topics.length }) : ""}</p>
				{topics.length === 0 ? (
					<div className="flex flex-col items-center gap-3 rounded-lg border border-dashed bg-card px-4 py-8 text-center" data-help-no-match>
						<SearchX className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
						<p className="text-sm">{t("index.noMatch")}</p>
						<Button variant="outline" className="min-h-11" onClick={() => change("")}>{t("index.clearFilter")}</Button>
					</div>
				) : (
				<ul className="flex flex-col divide-y rounded-lg border bg-card text-card-foreground">
					{topics.map((topic) => (
						<li key={topic}>
							<Link
								to="/dashboard/help/$topic"
								params={{ topic }}
								data-help-topic={topic}
								className="flex min-h-11 items-center gap-3 px-4 py-3 transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
							>
								<span className="flex min-w-0 flex-1 flex-col gap-0.5">
									<span className="font-medium text-primary dark:text-foreground">{t(`common:helpTopics.${topic}`)}</span>
									<span className="text-sm text-muted-foreground">{t(`index.summary.${topic}`)}</span>
								</span>
								<ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground rtl:scale-x-[-1]" aria-hidden="true" />
							</Link>
						</li>
					))}
				</ul>
				)}
			</section>

			{supportAvailable && (
				<>
					<section aria-labelledby="help-support-heading" className="flex flex-col items-start gap-3 rounded-lg border bg-card p-4 text-card-foreground shadow-sm">
						<h2 id="help-support-heading" className="text-base font-semibold">{t("common:help.supportTitle")}</h2>
						<p className="text-sm text-muted-foreground">{t("common:help.supportBody")}</p>
						<Button className="min-h-11" onClick={() => setSupportOpen(true)}>
							<LifeBuoy className="h-4 w-4" aria-hidden="true" />
							{t("common:support.entryLabel")}
						</Button>
					</section>
					<ContactSupportDialog open={supportOpen} onOpenChange={setSupportOpen} />
				</>
			)}

			{SOURCE_REPOSITORY_URL && (
				<a href={SOURCE_REPOSITORY_URL} target="_blank" rel="noreferrer" data-source-code className="inline-flex min-h-11 items-center self-start text-sm text-primary underline-offset-4 hover:underline dark:text-foreground">
					{t("common:sourceCode")}
				</a>
			)}
		</div>
	);
}

/**
 * Not-found state for unknown pages.
 *
 * Public misses get the Ledger treatment: a ruled list of the ways back (home, the deadline check, the
 * requirements, each in the page language) and the non-affiliation notice. Dashboard misses keep the compact
 * empty state with the dashboard and help links. Router-free (plain anchors), it sets a `noindex` head so
 * stray URLs are not indexed, and never imports the public stylesheet (the app shell renders it too).
 *
 * @module components/marketing/marketing-not-found
 */

import { Helmet } from "react-helmet-async";
import { ArrowRight, SearchX } from "lucide-react";
import { useTranslation } from "react-i18next";

import { useSession } from "@/lib/auth-client";
import { useLocalizedHref } from "@/lib/seo";

export function MarketingNotFound() {
	const { data: session } = useSession();
	const dashboard = typeof window !== "undefined" && window.location.pathname.startsWith("/dashboard");
	const signedIn = dashboard || Boolean(session?.user);
	return <PageNotFound dashboard={dashboard} signedIn={signedIn} />;
}

/** The public ways back from a missing page; labels from the masthead's own words. */
export const NOT_FOUND_LINKS = [
	{ href: "/", key: "notFound.home" },
	{ href: "/deadline-check", key: "landing:nav.deadlineCheck" },
	{ href: "/requirements", key: "landing:nav.requirements" },
] as const;

/** Shared missing-page composition for router misses and absent dashboard entities. */
export function PageNotFound({ dashboard = false, signedIn = false, title, description }: { dashboard?: boolean; signedIn?: boolean; title?: string; description?: string }) {
	const { t } = useTranslation(["common", "landing"]);
	const localize = useLocalizedHref();
	const heading = title ?? t("notFound.title", "Page not found");
	const head = (
		<Helmet>
			<title>{`${heading} | SDKDue`}</title>
			<meta name="robots" content="noindex, follow" />
		</Helmet>
	);

	if (dashboard) {
		return (
			<section className="flex min-h-[60dvh] flex-col items-center justify-center gap-4 bg-background px-4 text-center text-foreground">
				{head}
				<SearchX aria-hidden="true" className="size-10 text-muted-foreground" />
				<h1 className="text-2xl font-semibold">{heading}</h1>
				<p className="max-w-md text-sm text-muted-foreground">{description ?? t("notFound.description")}</p>
				<NotFoundAppLinks className="justify-center" />
			</section>
		);
	}

	return (
		<main className="flex min-h-dvh flex-col bg-background px-4 py-12 text-foreground" data-not-found>
			{head}
			<div className="m-auto w-full max-w-xl">
				<p className="data text-xs font-semibold uppercase tracking-wider text-muted-foreground" aria-hidden="true">404</p>
				<h1 className="font-display mt-2 text-3xl font-medium sm:text-4xl">{heading}</h1>
				<p className="mt-3 text-muted-foreground">{description ?? t("notFound.description")}</p>
				{signedIn ? <div className="mt-6"><NotFoundAppLinks className="justify-start" /></div> : null}
				<nav aria-label={t("nav.navigation")} className="mt-8">
					<ul className="divide-y divide-border border-y border-border">
						{NOT_FOUND_LINKS.map((link) => (
							<li key={link.href}>
								<a
									href={localize(link.href)}
									className="flex min-h-12 items-center justify-between gap-4 px-1 py-3 font-medium transition-colors duration-150 hover:bg-muted/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
								>
									{t(link.key)}
									<ArrowRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:scale-x-[-1]" />
								</a>
							</li>
						))}
					</ul>
				</nav>
				<p className="mt-10 text-xs text-muted-foreground" data-non-affiliation>{t("landing:footer.nonAffiliation")}</p>
			</div>
		</main>
	);
}

function NotFoundAppLinks({ className }: { className: string }) {
	const { t } = useTranslation("common");
	return (
		<div className={`flex flex-wrap items-center gap-3 ${className}`}>
			<a href="/dashboard" className="inline-flex h-11 items-center rounded-md bg-primary px-6 font-medium text-primary-foreground transition-colors duration-150 hover:bg-primary/90">
				{t("notFound.dashboard", "Back to Portfolio")}
			</a>
			<a href="/dashboard/help" className="inline-flex min-h-11 items-center px-3 text-sm text-primary underline underline-offset-4">
				{t("notFound.help")}
			</a>
		</div>
	);
}

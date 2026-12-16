/**
 * `/dashboard/api-docs`: the SDKDue REST API (`/api/v1`), its authentication, every route with its parameters and
 * response, the listing fields, the errors, and the CI step.
 *
 * Navigation: an "On this page" list beside the reference from 1024 px and a jump menu above
 * it below; every section has an anchor link, and an address with a section's hash opens at that section. Below
 * 640 px the parameter, field and error tables are stacked definition lists.
 *
 * @module components/api-docs/api-docs-page
 */

import { Link } from "@tanstack/react-router";
import { KeyRound, Link2 } from "lucide-react";
import type { ExampleContext } from "@sdkdue/db/api-examples";
import { calendarDate } from "@sdkdue/db/deadline-status";
import { API_LEVEL_MAX, API_LEVEL_MIN } from "@sdkdue/db/listing-constants";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useAccountTimezone } from "@/components/account-timezone";
import { HelpLink } from "@/components/help/help-link";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ScrollableTable } from "@/components/ui/scrollable-table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { usePolicyRules } from "@/hooks/portfolio/usePortfolio";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { guideTarget } from "@/lib/guide/entry";

import "./api-docs.css";
import { API_DOC_SECTION_IDS, API_ERRORS, API_ROUTES, API_V1_BASE, FIELD_VALUES, LISTING_FIELDS, PARAM_VALUES, TARGET_FIELDS, apiErrorExample, routeExample, routeSectionId, type ApiRoute } from "./api-reference";
import { CiPushSection } from "./ci-push-section";
import { CodeBlock, CopyButton } from "./code-block";
import { ValueChips } from "./value-chips";

const AUTH_HEADER = "Authorization: Bearer $SDKDUE_API_KEY";
/** Tables from 640 px; stacked definition lists below. */
const WIDE = "(min-width: 640px)";

/** Scrolls a section into view (least movement for the reader: its top under the sticky header) and moves focus to its heading. */
export function goToSection(id: string, { focus = true }: { focus?: boolean } = {}) {
	const section = document.getElementById(id);
	if (!section || !API_DOC_SECTION_IDS.includes(id)) return;
	section.scrollIntoView({ block: "start" });
	if (focus) section.querySelector<HTMLElement>("[data-section-heading]")?.focus({ preventScroll: true });
	// Replace, keeping the router's own history state: a jump is not a new page.
	window.history.replaceState(window.history.state, "", `#${id}`);
}

export function ApiDocsPage() {
	const { t } = useTranslation("apiKeys");
	useDocumentTitle(t("docs.title"));
	// Samples carry the reader's rule set and today, so their levels, dates and statuses are real.
	const rules = usePolicyRules();
	const timezone = useAccountTimezone();
	const context = useMemo<ExampleContext>(() => ({ today: calendarDate(Date.now(), timezone), rules: rules.data ?? [] }), [rules.data, timezone]);
	const [jump, setJump] = useState("");

	const sections: { id: string; label: string; code?: boolean }[] = [
		{ id: "base-url", label: t("docs.base.heading") },
		{ id: "push-from-ci", label: t("docs.ci.heading") },
		...API_ROUTES.map((route) => ({ id: routeSectionId(route.id), label: `${route.method} ${route.path}`, code: true })),
		{ id: "listing-fields", label: t("docs.fields.heading") },
		{ id: "errors", label: t("docs.errors.heading") },
	];

	// An address with a section's hash opens at that section (the page renders after the browser looked for it).
	useEffect(() => {
		const id = decodeURIComponent(window.location.hash.slice(1));
		if (API_DOC_SECTION_IDS.includes(id)) goToSection(id, { focus: false });
	}, []);

	return (
		<div className="flex app-page flex-col gap-8">
			<header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
				<div className="min-w-0">
					<h1 className="app-title">{t("docs.title")}</h1>
					<p className="text-sm text-muted-foreground">{t("docs.description")}</p>
				</div>
				<div className="flex shrink-0 flex-wrap items-center gap-2">
					<HelpLink topic="ci" />
					<Button asChild variant="outline" className="min-h-11">
						<Link to="/dashboard/api-keys">
							<KeyRound className="h-4 w-4" aria-hidden="true" />
							{t("docs.keysLink")}
						</Link>
					</Button>
				</div>
			</header>

			<div className="api-docs-layout">
				<div className="api-docs-jump" data-api-jump>
					<Label htmlFor="api-docs-jump">{t("docs.toc.jump")}</Label>
					<Select
						value={jump}
						onValueChange={(id) => {
							setJump(id);
							goToSection(id);
						}}
					>
						<SelectTrigger id="api-docs-jump"><SelectValue placeholder={t("docs.toc.heading")} /></SelectTrigger>
						<SelectContent>
							{sections.map((section) => (
								<SelectItem key={section.id} value={section.id}>
									{section.code ? <span dir="ltr" className="data">{section.label}</span> : section.label}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>

				<nav aria-labelledby="api-toc-heading" className="api-docs-toc" data-api-toc>
					<h2 id="api-toc-heading" className="px-2 text-sm font-semibold">{t("docs.toc.heading")}</h2>
					<ul className="flex flex-col">
						{sections.map((section) => (
							<li key={section.id}>
								<a
									href={`#${section.id}`}
									onClick={(event) => {
										event.preventDefault();
										goToSection(section.id);
									}}
								>
									{section.code ? <span dir="ltr" className="data">{section.label}</span> : section.label}
								</a>
							</li>
						))}
					</ul>
				</nav>

				<div className="api-docs-main">
					<section id="base-url" aria-labelledby="api-auth-heading" className="api-docs-section flex min-w-0 flex-col gap-3 rounded-lg border bg-card p-4 text-card-foreground shadow-sm sm:p-6">
						<SectionHeading id="api-auth-heading" section="base-url" label={t("docs.base.heading")}>{t("docs.base.heading")}</SectionHeading>
						<dl className="grid gap-3 text-sm">
							<div className="grid gap-1">
								<dt className="font-medium">{t("docs.base.baseUrl")}</dt>
								<dd className="flex flex-wrap items-center gap-2">
									<code dir="ltr" className="data break-all" data-api-base>{API_V1_BASE}</code>
									<CopyButton value={API_V1_BASE} label={t("docs.base.baseUrl")} />
								</dd>
							</div>
							<div className="grid gap-1">
								<dt className="font-medium">{t("docs.base.authLabel")}</dt>
								<dd className="flex flex-col gap-1">
									<span className="flex flex-wrap items-center gap-2">
										<code dir="ltr" className="data break-all">{AUTH_HEADER}</code>
										<CopyButton value={AUTH_HEADER} label={t("docs.base.authLabel")} />
									</span>
									<span className="text-muted-foreground">{t("docs.base.auth")}</span>
								</dd>
							</div>
						</dl>
						<ul className="flex list-disc flex-col gap-1 ps-5 text-sm text-muted-foreground">
							<li>{t("docs.base.scopes")}</li>
							<li>{t("docs.base.envelope")}</li>
							<li>{t("docs.base.language")}</li>
							<li>{t("docs.base.rateLimit")}</li>
						</ul>
					</section>

					<div id="push-from-ci" className="api-docs-section rounded-lg border bg-card p-4 text-card-foreground shadow-sm sm:p-6" {...guideTarget("api-docs.ci-push")}>
						<CiPushSection anchor={<AnchorLink section="push-from-ci" label={t("docs.ci.heading")} />} />
					</div>

					<section aria-labelledby="api-routes-heading" className="flex min-w-0 flex-col gap-4">
						<h2 id="api-routes-heading" className="text-lg font-semibold">{t("docs.routesHeading")}</h2>
						{API_ROUTES.map((route) => <RouteCard key={route.id} route={route} context={context} />)}
					</section>

					<section id="listing-fields" aria-labelledby="api-fields-heading" className="api-docs-section flex min-w-0 flex-col gap-3">
						<SectionHeading id="api-fields-heading" section="listing-fields" label={t("docs.fields.heading")}>{t("docs.fields.heading")}</SectionHeading>
						<p className="text-sm text-muted-foreground">{t("docs.fields.body")}</p>
						<FieldTable caption={t("docs.fields.listing")} fields={LISTING_FIELDS} prefix="listingFields" />
						<FieldTable caption={t("docs.fields.target")} fields={TARGET_FIELDS} prefix="targetFields" />
					</section>

					<section id="errors" aria-labelledby="api-errors-heading" className="api-docs-section flex min-w-0 flex-col gap-3">
						<SectionHeading id="api-errors-heading" section="errors" label={t("docs.errors.heading")}>{t("docs.errors.heading")}</SectionHeading>
						<p className="text-sm text-muted-foreground">{t("docs.errors.body")}</p>
						<CodeBlock code={apiErrorExample({ message: t("docs.errors.sample.message"), field: t("docs.errors.sample.field", { min: API_LEVEL_MIN, max: API_LEVEL_MAX }) })} label={t("docs.errors.shapeLabel")} />
						<ErrorTable />
					</section>
				</div>
			</div>
		</div>
	);
}

/** A section heading that takes focus on a jump, with its anchor link. */
function SectionHeading({ id, section, label, level = "h2", children }: { id: string; section: string; label: string; level?: "h2" | "h3"; children: ReactNode }) {
	const Heading = level;
	return (
		<div className="api-docs-heading">
			<Heading id={id} tabIndex={-1} className={level === "h2" ? "text-lg font-semibold" : "min-w-0 text-base font-semibold"} data-section-heading>
				{children}
			</Heading>
			<AnchorLink section={section} label={label} />
		</div>
	);
}

function AnchorLink({ section, label }: { section: string; label: string }) {
	const { t } = useTranslation("apiKeys");
	return (
		<a
			href={`#${section}`}
			className="api-docs-anchor"
			aria-label={t("docs.toc.anchor", { section: label })}
			onClick={(event) => {
				event.preventDefault();
				goToSection(section);
			}}
			data-section-anchor={section}
		>
			<Link2 className="h-4 w-4" aria-hidden="true" />
		</a>
	);
}

function RouteCard({ route, context }: { route: ApiRoute; context: ExampleContext }) {
	const { t } = useTranslation("apiKeys");
	const wide = useMediaQuery(WIDE);
	const section = routeSectionId(route.id);
	const headingId = `api-route-${route.id}`;
	const name = `${route.method} ${route.path}`;
	return (
		<article id={section} aria-labelledby={headingId} className="api-docs-section flex min-w-0 flex-col gap-3 rounded-lg border bg-card p-4 text-card-foreground shadow-sm sm:p-6" data-api-route={route.id}>
			<SectionHeading id={headingId} section={section} label={name} level="h3">
				<span dir="ltr" className="flex min-w-0 flex-wrap items-center gap-2">
					<span className="data rounded-chip border border-primary px-2 py-0.5 text-xs font-semibold text-primary">{route.method}</span>
					<code className="data break-all">{route.path}</code>
				</span>
			</SectionHeading>
			<p className="text-sm">{t(`docs.routes.${route.id}`)}</p>
			<p className="text-sm text-muted-foreground">{t(route.access === "full" ? "docs.access.full" : "docs.access.read")}</p>
			{route.params.length > 0 &&
				(wide ? (
					<ScrollableTable className="rounded-md border">
						<table className="ledger-table min-w-[480px]">
							<caption className="sr-only">{t("docs.paramsCaption", { path: route.path })}</caption>
							<thead>
								<tr>
									<th scope="col">{t("docs.param")}</th>
									<th scope="col">{t("docs.in")}</th>
									<th scope="col">{t("docs.meaning")}</th>
								</tr>
							</thead>
							<tbody>
								{route.params.map((param) => (
									<tr key={`${param.in}-${param.name}`}>
										<td>
											<code dir="ltr" className="data">{param.name}</code>
											{param.required && (
												<>
													{" "}
													<span className="rounded-chip border px-1.5 py-0.5 text-xs font-semibold" data-required>{t("docs.requiredBadge")}</span>
												</>
											)}
										</td>
										<td className="whitespace-nowrap">{t(`docs.location.${param.in}`)}</td>
										<td>
											{t(`docs.params.${param.key}`)}
											{PARAM_VALUES[param.key] && <ValueChips values={PARAM_VALUES[param.key]!} label={t("docs.fields.values")} />}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</ScrollableTable>
				) : (
					<dl className="api-docs-stack" aria-label={t("docs.paramsCaption", { path: route.path })} data-api-stack="params">
						{route.params.map((param) => (
							<div key={`${param.in}-${param.name}`}>
								<dt>
									<code dir="ltr" className="data">{param.name}</code>
									<span className="text-muted-foreground">{t(`docs.location.${param.in}`)}</span>
									{param.required && (
										<>
											{" "}
											<span className="rounded-chip border px-1.5 py-0.5 text-xs font-semibold" data-required>{t("docs.requiredBadge")}</span>
										</>
									)}
								</dt>
								<dd>
									{t(`docs.params.${param.key}`)}
									{PARAM_VALUES[param.key] && <ValueChips values={PARAM_VALUES[param.key]!} label={t("docs.fields.values")} />}
								</dd>
							</div>
						))}
					</dl>
				))}
			<CodeBlock code={routeExample(route, context)} label={t("docs.response")} name={`${t("docs.response")}: ${name}`} />
		</article>
	);
}

function FieldTable({ caption, fields, prefix }: { caption: string; fields: readonly string[]; prefix: "listingFields" | "targetFields" }) {
	const { t } = useTranslation("apiKeys");
	const wide = useMediaQuery(WIDE);
	const meaning = (field: string) => {
		const values = FIELD_VALUES[`${prefix}.${field}`];
		return (
			<>
				{t(`docs.fields.${prefix}.${field}`)}
				{values && <ValueChips values={values} label={t("docs.fields.values")} />}
			</>
		);
	};
	if (!wide) {
		return (
			<div className="flex flex-col gap-0" data-api-stack="fields">
				<p className="api-docs-stack-caption text-sm" aria-hidden="true">{caption}</p>
				<dl className="api-docs-stack" aria-label={caption}>
					{fields.map((field) => (
						<div key={field}>
							<dt><code dir="ltr" className="data">{field}</code></dt>
							<dd>{meaning(field)}</dd>
						</div>
					))}
				</dl>
			</div>
		);
	}
	return (
		<ScrollableTable className="rounded-lg border bg-card">
			<table className="ledger-table min-w-[480px]">
				<caption className="px-3.5 py-3 text-start text-sm font-semibold">{caption}</caption>
				<thead>
					<tr>
						<th scope="col">{t("docs.field")}</th>
						<th scope="col">{t("docs.meaning")}</th>
					</tr>
				</thead>
				<tbody>
					{fields.map((field) => (
						<tr key={field}>
							<td><code dir="ltr" className="data">{field}</code></td>
							<td>{meaning(field)}</td>
						</tr>
					))}
				</tbody>
			</table>
		</ScrollableTable>
	);
}

function ErrorTable() {
	const { t } = useTranslation("apiKeys");
	const wide = useMediaQuery(WIDE);
	if (!wide) {
		return (
			<dl className="api-docs-stack" aria-label={t("docs.errors.heading")} data-api-stack="errors">
				{API_ERRORS.map(([code, status]) => (
					<div key={code}>
						<dt>
							<code dir="ltr" className="data">{code}</code>
							<span className="data text-muted-foreground">{status}</span>
						</dt>
						<dd>{t(`docs.errors.codes.${code}`)}</dd>
					</div>
				))}
			</dl>
		);
	}
	return (
		<ScrollableTable className="rounded-lg border bg-card">
			<table className="ledger-table min-w-[480px]">
				<thead>
					<tr>
						<th scope="col">{t("docs.errors.status")}</th>
						<th scope="col">{t("docs.errors.code")}</th>
						<th scope="col">{t("docs.errors.meaning")}</th>
					</tr>
				</thead>
				<tbody>
					{API_ERRORS.map(([code, status]) => (
						<tr key={code}>
							<td className="data">{status}</td>
							<td><code dir="ltr" className="data">{code}</code></td>
							<td>{t(`docs.errors.codes.${code}`)}</td>
						</tr>
					))}
				</tbody>
			</table>
		</ScrollableTable>
	);
}

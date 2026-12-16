/**
 * The CI step that pushes a release's target API and version code, with what each variable is. Shown on the API
 * docs and on the "Push from CI" help page (both load the `apiKeys` namespace).
 *
 * @module components/api-docs/ci-push-section
 */

import { FORM_FACTORS } from "@sdkdue/db/listing-constants";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { CodeBlock } from "./code-block";
import { ValueChips } from "./value-chips";
import { CI_FORM_FACTOR, ciSnippet } from "./api-reference";

const VARIABLES = ["SDKDUE_API_KEY", "PACKAGE_NAME", "TARGET_SDK", "VERSION_CODE"] as const;

/** `anchor`: the section's link to itself on the API docs page, beside the heading. */
export function CiPushSection({ headingLevel: Heading = "h2", anchor }: { headingLevel?: "h2" | "h3"; anchor?: ReactNode }) {
	const { t } = useTranslation("apiKeys");
	return (
		<section aria-labelledby="ci-push-heading" className="flex min-w-0 flex-col gap-3" data-ci-push>
			{anchor ? (
				<div className="api-docs-heading">
					<Heading id="ci-push-heading" tabIndex={-1} className="text-lg font-semibold" data-section-heading>{t("docs.ci.heading")}</Heading>
					{anchor}
				</div>
			) : (
				<Heading id="ci-push-heading" className="text-lg font-semibold">{t("docs.ci.heading")}</Heading>
			)}
			<p className="text-sm text-muted-foreground">{t("docs.ci.body")}</p>
			<CodeBlock code={ciSnippet()} label={t("docs.ci.snippetLabel")} />
			<dl className="grid gap-2 text-sm sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
				{VARIABLES.map((name) => (
					<div key={name} className="contents">
						<dt><code dir="ltr" className="data break-all">{name}</code></dt>
						<dd className="text-muted-foreground">{t(`docs.ci.variables.${name}`)}</dd>
					</div>
				))}
			</dl>
			<div className="flex flex-col gap-2 text-sm text-muted-foreground">
				<p id="ci-form-factors">{t("docs.ci.formFactor", { value: CI_FORM_FACTOR })}</p>
				<ValueChips values={FORM_FACTORS} labelledBy="ci-form-factors" />
			</div>
			<p className="text-sm text-muted-foreground">{t("docs.ci.result")}</p>
		</section>
	);
}

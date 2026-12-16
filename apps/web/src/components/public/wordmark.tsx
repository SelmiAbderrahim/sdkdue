/**
 * The SDKDue brand ("Ledger" theme): a calendar sheet with two binder ticks and an upward
 * arrow (the target level going up before the date), and the wordmark `SDK` + italic `Due` with a marigold
 * underline. The sheet takes `currentColor`, the arrow and the underline `--brand`. One inline SVG each, so
 * the lock-up keeps its proportions at any height and always reads left to right, in every language.
 *
 * Do not recolour, outline, rotate or add effects.
 *
 * @module components/public/wordmark
 */

import { useTranslation } from "react-i18next";
import { useLocalizedHref } from "@/lib/seo";
import { cn } from "@/lib/utils";

const ARROW = "hsl(var(--brand))";

function MarkShapes() {
	return (
		<>
			<rect x="7" y="10" width="34" height="32" rx="5" fill="none" stroke="currentColor" strokeWidth="3" />
			<path d="M7 15a5 5 0 0 1 5-5h24a5 5 0 0 1 5 5v5H7z" fill="currentColor" />
			<path d="M16 5v8M32 5v8" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
			<path d="M24 37V26.5M18.5 31.5l5.5-5.5 5.5 5.5" fill="none" stroke={ARROW} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
		</>
	);
}

/** The mark alone (square). Decorative unless `label` is given. */
export function BrandMark({ className, label }: { className?: string; label?: string }) {
	return (
		<svg viewBox="0 0 48 48" className={className} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} focusable="false">
			<MarkShapes />
		</svg>
	);
}

/**
 * Mark + wordmark. The mark's sheet is about 1.3 × the cap height, the gap a third of its width; `textLength`
 * pins each word so the viewBox never clips while Newsreader is still loading.
 */
export function Wordmark({ className }: { className?: string }) {
	return (
		<svg viewBox="0 0 141 40" className={cn("sdkdue-wordmark", className)} aria-hidden focusable="false" style={{ direction: "ltr", unicodeBidi: "isolate" }}>
			<g transform="translate(-5.25 2) scale(0.75)">
				<MarkShapes />
			</g>
			<g fill="currentColor" fontSize="30" letterSpacing="-0.3" style={{ fontFamily: 'Newsreader, "Newsreader Fallback", Georgia, serif' }}>
				<text x="34" y="33.5" fontWeight="600" textLength="56" lengthAdjust="spacingAndGlyphs">SDK</text>
				<text x="92" y="33.5" fontWeight="500" fontStyle="italic" textLength="47" lengthAdjust="spacingAndGlyphs">Due</text>
			</g>
			<rect x="92" y="36" width="47" height="2.5" fill={ARROW} />
		</svg>
	);
}

/** Linked wordmark — the masthead / sticky bar / footer home link. */
export function WordmarkLink({ intro, className }: { intro?: boolean; className?: string }) {
	const { t } = useTranslation("landing");
	const localize = useLocalizedHref();
	return (
		<a href={localize("/")} className={className ? `pp-mark ${className}` : "pp-mark"} aria-label={t("nav.home", "SDKDue home")} data-intro={intro ? "mark" : undefined}>
			<Wordmark />
		</a>
	);
}

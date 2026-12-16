/**
 * Compact hero for public routes — the landing hero's system at page scale:
 * centered masthead, mono eyebrow, masked two-line H1, muted subhead and
 * optional actions/meta/extra content. The entrance
 * reuses `hero-intro` with timings compressed to 70%.
 *
 * @module components/public/page-hero
 */

import { useEffect, useRef, type ReactNode } from "react";

import { runHeroIntro } from "./hero-intro";
import { MaskedHeading } from "./masked-heading";

export function PageHero({
	eyebrow,
	title,
	lines,
	subtitle,
	actions,
	meta,
	children,
	variant = "default",
}: {
	eyebrow?: ReactNode;
	title: string;
	lines?: string[];
	subtitle?: ReactNode;
	actions?: ReactNode;
	meta?: ReactNode;
	/** Extra hero content under the copy (e.g. a product fragment). */
	children?: ReactNode;
	/** `legal`: tighter. */
	variant?: "default" | "legal";
}) {
	const ref = useRef<HTMLElement>(null);
	useEffect(() => {
		if (ref.current) runHeroIntro(ref.current, 0.7);
	}, []);

	return (
		<section ref={ref} className="pp-page-hero" data-variant={variant}>
			<div className="pp-copy">
				{eyebrow ? (
					<p className="pp-eyebrow" data-intro="eyebrow">
						{eyebrow}
					</p>
				) : null}
				<MaskedHeading as="h1" text={title} lines={lines} intro />
				{subtitle ? (
					<p className="pp-sub" data-intro="sub">
						{subtitle}
					</p>
				) : null}
				{actions ? (
					<div className="pp-actions" data-intro="cta">
						{actions}
					</div>
				) : null}
				{meta ? (
					<div className="pp-hero-meta" data-intro="micro">
						{meta}
					</div>
				) : null}
			</div>
			{children ? (
				<div className="pp-hero-extra" data-intro="link">
					{children}
				</div>
			) : null}
		</section>
	);
}

/**
 * Shared layout primitives for the public pages.
 *
 * `Container` centres content at a consistent max width; `Section` wraps a
 * page section and assigns an id for in-page anchors;
 * `SectionHeading` is the mono eyebrow + masked H2 + lede used by every
 * section (styles in `components/public/public.css`).
 *
 * @module components/landing/primitives
 */

import * as React from "react";
import { cn } from "@/lib/utils";
import { MaskedHeading } from "@/components/public/masked-heading";

export function Container({
	className,
	children,
}: {
	className?: string;
	children: React.ReactNode;
}) {
	return (
		<div className={cn("mx-auto w-full max-w-[var(--public-width)] px-4 sm:px-6 lg:px-8", className)}>
			{children}
		</div>
	);
}

export function Section({
	id,
	className,
	containerClassName,
	children,
}: {
	id?: string;
	className?: string;
	containerClassName?: string;
	children: React.ReactNode;
}) {
	return (
		<section
			id={id}
			className={cn("scroll-mt-20 py-12 sm:py-16 lg:py-20", className)}
		>
			<Container className={containerClassName}>{children}</Container>
		</section>
	);
}

export function SectionHeading({
	eyebrow,
	title,
	lines,
	subtitle,
	align = "center",
	className,
	id,
}: {
	eyebrow?: string;
	title: string;
	/** Optional explicit line split (from i18n); falls back to one wrapping mask. */
	lines?: string[];
	subtitle?: string;
	align?: "center" | "start";
	className?: string;
	id?: string;
}) {
	return (
		<div className={cn("pp-heading", className)} data-align={align}>
			{eyebrow ? <p className="pp-eyebrow" data-reveal>{eyebrow}</p> : null}
			<MaskedHeading as="h2" id={id} text={title} lines={lines} reveal />
			{subtitle ? <p className="pp-lede" data-reveal>{subtitle}</p> : null}
		</div>
	);
}

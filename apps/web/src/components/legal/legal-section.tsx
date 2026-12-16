/**
 * Presentational building blocks for legal pages.
 *
 * `LegalSection` renders an anchored `<section>` with a heading and a muted
 * prose column; `LegalList` renders a bullet list with RTL-safe indentation.
 * All copy is supplied by the caller (from the `legal` i18n namespace) so these
 * components stay locale-agnostic.
 *
 * @module components/legal/legal-section
 */

import type { ReactNode } from "react";

export function LegalSection({
	id,
	title,
	children,
}: {
	id: string;
	title: string;
	children: ReactNode;
}) {
	return (
		<section id={id} className="scroll-mt-24">
			<h2 className="text-xl font-semibold text-foreground">{title}</h2>
			<div className="mt-3 space-y-3 text-base leading-[1.625] text-muted-foreground">
				{children}
			</div>
		</section>
	);
}

export function LegalList({ items }: { items: string[] }) {
	return (
		<ul className="list-disc space-y-2 ps-5">
			{items.map((item) => (
				<li key={item}>{item}</li>
			))}
		</ul>
	);
}

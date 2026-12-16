/**
 * Accessible FAQ disclosure: a button (`aria-expanded`) controls a labelled
 * region. Answers stay in the DOM (collapsed via grid rows + visibility), so
 * they are present in the prerendered HTML and match the FAQPage JSON-LD.
 *
 * @module components/public/public-faq
 */

import { useId, useState } from "react";

export type FaqItem = { q: string; a: string; id?: string };

export function PublicFaq({ items, onToggle }: { items: FaqItem[]; onToggle?: (item: FaqItem, open: boolean) => void }) {
	const base = useId();
	const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set());
	return (
		<div className="pp-faq">
			{items.map((item, index) => {
				const isOpen = open.has(index);
				const buttonId = `${base}-q${index}`;
				const panelId = `${base}-a${index}`;
				return (
					<div key={item.id ?? item.q} className="pp-faq-item" data-open={isOpen}>
						<h3>
							<button
								type="button"
								id={buttonId}
								className="pp-faq-q"
								aria-expanded={isOpen}
								aria-controls={panelId}
								onClick={() => {
									setOpen((current) => {
										const next = new Set(current);
										if (next.has(index)) next.delete(index);
										else next.add(index);
										return next;
									});
									onToggle?.(item, !isOpen);
								}}
							>
								<span>{item.q}</span>
								<span className="pp-faq-glyph" aria-hidden />
							</button>
						</h3>
						<div id={panelId} role="region" aria-labelledby={buttonId} className="pp-faq-a">
							<div>
								<p>{item.a}</p>
							</div>
						</div>
					</div>
				);
			})}
		</div>
	);
}

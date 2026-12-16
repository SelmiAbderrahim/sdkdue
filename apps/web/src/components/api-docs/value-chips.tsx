/**
 * A closed list of accepted values, one inline code chip each, so the list wraps between values and never inside
 * one. Values stay left to right in Arabic.
 *
 * @module components/api-docs/value-chips
 */

import "./api-docs.css";

export function ValueChips({ values, labelledBy, label }: { values: readonly string[]; labelledBy?: string; label?: string }) {
	return (
		<ul className="api-docs-values" aria-labelledby={labelledBy} aria-label={labelledBy ? undefined : label} data-value-chips>
			{values.map((value) => (
				<li key={value}><code dir="ltr" className="data">{value}</code></li>
			))}
		</ul>
	);
}

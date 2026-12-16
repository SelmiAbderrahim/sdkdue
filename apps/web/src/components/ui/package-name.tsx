/**
 * A Play package name as data: mono, left to right inside any text direction, and breaking only after a dot
 * (`<wbr>` after each dot, not `com.sdkdu` / `e.two` under `break-all`). The copied text stays
 * exact, because `<wbr>` adds no character. A single segment longer than its box may still break (`break-words`)
 * rather than overflow.
 *
 * @module components/ui/package-name
 */

import { Fragment } from "react";

import { cn } from "@/lib/utils";

export function PackageName({ value, className }: { value: string; className?: string }) {
	const segments = value.split(".");
	return (
		<bdi dir="ltr" className={cn("data break-words", className)} data-package-name>
			{segments.map((segment, index) => (
				<Fragment key={index}>
					{segment}
					{index < segments.length - 1 && (
						<>
							.<wbr />
						</>
					)}
				</Fragment>
			))}
		</bdi>
	);
}

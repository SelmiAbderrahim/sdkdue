/**
 * The window an approval of a cycle must end in, from the same engine helper the server uses: from the earliest
 * effective date of the cycle's published rules of this form factor to their latest extension limit. Shared by the
 * Extensions tab and the Overview advice.
 *
 * @module lib/portfolio/extension-window
 */

import { extensionWindow } from "@sdkdue/db/deadline-status";

import type { ListingTarget, PolicyRule } from "@/types/portfolio";

export function windowFor(rules: PolicyRule[] | undefined, target: Pick<ListingTarget, "formFactor">, cycle: string | null | undefined) {
	if (!rules || !cycle) return null;
	return extensionWindow(cycle, rules.filter((rule) => rule.formFactor === target.formFactor).map((rule) => ({ ...rule, extensionUntil: rule.extensionUntil ?? null })));
}

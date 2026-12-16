/**
 * The landing page's questions and answers. One list feeds both the visible FAQ and the `FAQPage` JSON-LD,
 * so structured data never holds a question the page does not show.
 *
 * @module components/landing/landing-faq
 */

import type { FaqItem } from "@/components/public/public-faq";

export const LANDING_FAQ_KEYS = ["whatItDoes", "ruleData", "googleAccess", "extensions", "affiliation"] as const;
export type LandingFaqKey = (typeof LANDING_FAQ_KEYS)[number];

/** Any `t` that takes interpolation values (the page passes i18next's). */
export type Translate = (key: string, options?: Record<string, unknown>) => string;

export function landingFaq(t: Translate): (FaqItem & { id: LandingFaqKey })[] {
	return LANDING_FAQ_KEYS.map((key) => ({ id: key, q: t(`landing:faq.items.${key}.q`), a: t(`landing:faq.items.${key}.a`) }));
}

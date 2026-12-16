/**
 * A guide sentence on a public page: a control named as `<ui>ns:key</ui>` is drawn as `<strong><bdi>` with the label
 * the control itself prints, in the reader's language, never a label written as plain text.
 *
 * @module components/marketing/guide/guide-rich-text
 */
import { useTranslation } from "react-i18next";

import { parseGuideText } from "@/lib/guide/text";

export function GuideRichText({ text }: { text: string }) {
	const { t } = useTranslation();
	return (
		<>
			{parseGuideText(text).map((part, index) =>
				part.kind === "key" ? (
					<strong key={index} className="font-semibold text-foreground">
						<bdi>{t(part.key)}</bdi>
					</strong>
				) : (
					<span key={index}>{part.text}</span>
				),
			)}
		</>
	);
}

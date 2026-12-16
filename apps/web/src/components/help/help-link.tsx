/**
 * A contextual link from a screen to the help page that explains it. Its default text is the topic's title from
 * `common:helpTopics`; a 44 px target, never hidden until hover.
 *
 * @module components/help/help-link
 */

import { Link } from "@tanstack/react-router";
import { CircleHelp } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { HelpTopic } from "@/lib/help-topics";
import { cn } from "@/lib/utils";

/** `data-guide`: a live guide's target on this link (`guideTarget`), when a guide points at it. */
export function HelpLink({ topic, children, className, "data-guide": guide }: { topic: HelpTopic; children?: ReactNode; className?: string; "data-guide"?: string }) {
	const { t } = useTranslation("common");
	return (
		<Link
			to="/dashboard/help/$topic"
			params={{ topic }}
			data-help-link={topic}
			data-guide={guide}
			className={cn("inline-flex min-h-11 items-center gap-1.5 rounded-md text-sm font-medium text-primary underline-offset-4 transition-colors duration-150 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-foreground", className)}
		>
			<CircleHelp className="size-4 shrink-0" aria-hidden="true" />
			<span>{children ?? t(`helpTopics.${topic}`)}</span>
		</Link>
	);
}

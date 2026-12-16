// The "Guide me" button: one place, fixed at the bottom on the reading direction's end side,
// safe-area aware, lifted only by a bottom bar (`--bottom-bar-height`, 150 ms transform, none under reduced motion).
// Label rule, CSS only: icon only below `sm` (name in `aria-label`), icon and label from `sm` up. 44 × 44 px,
// `rounded-md`, `shadow-sm`. Hidden by CSS while a dialog, sheet, menu or listbox is open or the bulk toolbar shows
// (`globals.css`); standing aside while its box would cover a control, a message or text (`useLauncherClearance`).
import { CircleHelp } from "lucide-react";
import { forwardRef, useImperativeHandle, useRef } from "react";
import { GUIDE_LAUNCHER_ID } from "@/lib/guide/entry";
import { useLauncherClearance } from "@/lib/guide/launcher-zone";

export interface GuideLauncherProps {
	label: string;
	name: string;
	onOpen: () => void;
	/** Called when the pointer comes over the button or it takes the focus: the picker's chunk starts loading. */
	onWarm?: () => void;
	/** The current path: the page under the corner changes with it. */
	route?: string;
}

export const GuideLauncher = forwardRef<HTMLButtonElement, GuideLauncherProps>(function GuideLauncher({ label, name, onOpen, onWarm, route = "" }, ref) {
	const own = useRef<HTMLButtonElement | null>(null);
	useImperativeHandle(ref, () => own.current as HTMLButtonElement);
	useLauncherClearance(own, route);
	return (
		<button
			ref={own}
			id={GUIDE_LAUNCHER_ID}
			type="button"
			aria-label={name}
			aria-haspopup="dialog"
			onClick={onOpen}
			onPointerEnter={onWarm}
			onFocus={onWarm}
			data-guide-launcher=""
			className="fixed end-4 z-20 inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-md border bg-card px-3 text-sm font-medium text-foreground shadow-sm hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
		>
			<CircleHelp aria-hidden="true" className="size-5" />
			<span aria-hidden="true" className="hidden sm:inline" data-guide-launcher-label>{label}</span>
		</button>
	);
});

/**
 * Language links for public pages: a disclosure whose options are plain
 * `<a href>` links to the page's alternates, so every language version is
 * linked in the raw HTML (crawlers never open a combobox). Choosing a language
 * stores it as the preference before the browser navigates, so English sticks
 * for a reader whose browser asks for another language.
 *
 * @module components/ui/language-links
 */

import { Check, Globe } from "lucide-react";
import { useEffect, useRef } from "react";

import { cn } from "@/lib/utils";

export interface LanguageLink {
	code: string;
	label: string;
	href: string;
}

export function LanguageLinks({ links, current, label, className, onSelect }: { links: LanguageLink[]; current: string; label: string; className?: string; onSelect?: (code: string) => void }) {
	const ref = useRef<HTMLDetailsElement>(null);
	useEffect(() => {
		const close = (event: Event) => {
			const element = ref.current;
			if (!element?.open) return;
			if (event instanceof KeyboardEvent ? event.key === "Escape" : !element.contains(event.target as Node)) {
				element.open = false;
				if (event instanceof KeyboardEvent) element.querySelector("summary")?.focus();
			}
		};
		document.addEventListener("pointerdown", close);
		document.addEventListener("keydown", close);
		return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); };
	}, []);
	const active = links.find(link => link.code === current) ?? links[0];
	const choose = (code: string) => {
		try { localStorage.setItem("i18nextLng", code); } catch { /* Storage can be disabled. */ }
		onSelect?.(code);
	};
	return (
		<details ref={ref} className={cn("relative", className)}>
			<summary aria-label={label} className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md border border-input px-3 text-sm transition-colors duration-150 hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
				<Globe aria-hidden className="size-4 shrink-0 text-muted-foreground" />
				<span>{active?.label}</span>
			</summary>
			<ul className="absolute end-0 z-50 mt-1 grid min-w-40 gap-0.5 rounded-md border bg-popover p-1 text-popover-foreground shadow-sm">
				{links.map(link => (
					<li key={link.code}>
						<a
							href={link.href}
							hrefLang={link.code}
							lang={link.code}
							aria-current={link.code === current ? "true" : undefined}
							onClick={() => choose(link.code)}
							className="flex min-h-11 items-center justify-between gap-3 rounded-sm px-3 text-sm transition-colors duration-150 hover:bg-accent"
						>
							{link.label}
							{link.code === current ? <Check aria-hidden className="size-4" /> : null}
						</a>
					</li>
				))}
			</ul>
		</details>
	);
}

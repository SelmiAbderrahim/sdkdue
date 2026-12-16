import { useEffect, useId, useRef, useState } from "react";
import { useLocalizedHref } from "@/lib/seo";
import { Menu, X } from "lucide-react";
import { useTranslation } from "react-i18next";

import { signOut, useSession } from "@/lib/auth-client";
import { clearAccountRecords } from "@/lib/account-records";
import { ThemeToggle } from "@/components/theme-toggle";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { LanguageSwitcher } from "@/components/landing/language-switcher";
import { usePagePath } from "@/lib/page-path";
import { WordmarkLink } from "./wordmark";

export type NavLink = { href: string; key: string };

/** Masthead links (desktop row and the phone sheet): the calculator, the rules and the how-to guide. */
export const PUBLIC_NAV: NavLink[] = [
	{ href: "/deadline-check", key: "deadlineCheck" },
	{ href: "/requirements", key: "requirements" },
	{ href: "/guide", key: "guide" },
];

function SignOutAction({ className }: { className?: string }) {
	const { t } = useTranslation("landing");
	const [pending, setPending] = useState(false);
	const [failed, setFailed] = useState(false);
	const run = async () => {
		if (pending) return;
		setPending(true); setFailed(false);
		try { const result = await signOut(); setFailed(Boolean(result.error)); if (!result.error) clearAccountRecords(); } catch { setFailed(true); } finally { setPending(false); }
	};
	return <>{<button type="button" disabled={pending} onClick={() => void run()} className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "h-11", className)}>{t("common:nav.signOut")}</button>}{failed && <p role="alert" className="text-xs text-destructive">{t("common:session.signOutFailed")}</p>}</>;
}

export function useAccountLinks() {
	const { data: session } = useSession();
	return { signedIn: Boolean(session?.user), dashboard: "/dashboard" };
}

export function Masthead() {
	const { t } = useTranslation("landing");
	const localize = useLocalizedHref();
	const [open, setOpen] = useState(false);
	const menuId = useId();
	const menuButton = useRef<HTMLButtonElement>(null);
	const sheet = useRef<HTMLDivElement>(null);
	const { signedIn, dashboard } = useAccountLinks();
	const path = usePagePath();
	/** The section a page belongs to (`/requirements/wear-os` → Requirements). */
	const current = (href: string) => (path === href || path.startsWith(`${href}/`) ? "page" : undefined);
	const actionHref = signedIn ? dashboard : "/signup";
	const actionLabel = signedIn ? t("common:nav.dashboard", "Dashboard") : t("nav.start");

	useEffect(() => {
		if (!open) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") { setOpen(false); menuButton.current?.focus(); return; }
			if (event.key !== "Tab" || !sheet.current) return;
			const focusable = sheet.current.querySelectorAll<HTMLElement>("a,button,select,[tabindex]:not([tabindex='-1'])");
			if (!focusable.length) return;
			const first = focusable[0]; const last = focusable[focusable.length - 1];
			if (!first || !last) return;
			if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
			else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
		};
		document.addEventListener("keydown", onKeyDown);
		const previous = document.activeElement as HTMLElement | null;
		sheet.current?.querySelector<HTMLElement>("a,button")?.focus();
		return () => { document.removeEventListener("keydown", onKeyDown); previous?.focus?.(); };
	}, [open]);

	return <header className="pp-mast" data-masthead>
		<WordmarkLink />
		<nav aria-label={t("common:nav.navigation")} className="pp-nav pp-nav--primary">
			{PUBLIC_NAV.map(link => <a key={link.key} href={localize(link.href)} aria-current={current(link.href)}>{t(`nav.${link.key}`)}</a>)}
		</nav>
		<div className="pp-mast-actions">
			<LanguageSwitcher />
			<ThemeToggle />
			{!signedIn && <a href="/login" className="pp-quiet">{t("nav.signIn")}</a>}
			<a href={actionHref} className={cn(buttonVariants({ variant: "default", size: "sm" }), "pp-btn-solid h-11 px-4")}>{actionLabel}</a>
			{signedIn && <SignOutAction />}
		</div>
		<button ref={menuButton} type="button" className="pp-menu-button" onClick={() => setOpen(value => !value)} aria-expanded={open} aria-controls={menuId} aria-label={open ? t("nav.closeMenu") : t("nav.openMenu")}><span className="sr-only">{open ? t("nav.closeMenu") : t("nav.openMenu")}</span>{open ? <X aria-hidden className="size-5" /> : <Menu aria-hidden className="size-5" />}</button>
		{open && <div className="pp-menu" id={menuId} ref={sheet} role="dialog" aria-modal="true" aria-label={t("common:nav.navigation")}><div className="pp-menu-backdrop" aria-hidden onClick={() => setOpen(false)} /><div className="pp-menu-sheet"><nav aria-label={t("common:nav.navigation")} className="grid gap-1">{PUBLIC_NAV.map(link => <a key={link.key} href={localize(link.href)} aria-current={current(link.href)} className="pp-menu-link" onClick={() => setOpen(false)}>{t(`nav.${link.key}`)}</a>)}</nav><div className="mt-4 grid gap-2 border-t border-[var(--hairline)] pt-4">{!signedIn && <a href="/login" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-11")} onClick={() => setOpen(false)}>{t("nav.signIn")}</a>}<a href={actionHref} className={cn(buttonVariants({ variant: "default", size: "sm" }), "h-11")} onClick={() => setOpen(false)}>{actionLabel}</a>{signedIn && <SignOutAction />}<div className="flex items-center gap-2 pt-2"><LanguageSwitcher /><ThemeToggle /></div></div></div></div>}
	</header>;
}

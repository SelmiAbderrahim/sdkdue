import { useDirtyNavigation } from "@/hooks/use-dirty-navigation";
import { hasRegisteredDraft, discardRegisteredDrafts } from "@/lib/draft-guards";
import { NavItem, NavTooltip } from "@/components/ui/nav-item";
import { TooltipProvider } from "@/components/ui/tooltip";
import { PreferencesDialog } from "@/components/preferences-dialog";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { SidebarScroll } from "@/components/ui/sidebar-scroll";
import { MarketingNotFound } from "@/components/marketing/marketing-not-found";
import { AppShellSkeleton, ShellPending } from "@/components/ui/route-skeleton";
import { AccountTimezoneProvider } from "@/components/account-timezone";
import {
	createFileRoute, Link, Navigate, Outlet, useNavigate, useLocation, } from "@tanstack/react-router";
import {
	BookOpen, ChevronUp, ExternalLink, PanelLeftClose, PanelLeftOpen, LifeBuoy, LogOut, Menu, Settings, UserRound, LayoutList, FileUp, Building2, CalendarClock, Bell, KeyRound, FileCode2, type LucideIcon,
} from "lucide-react";
import { toast } from "@/lib/toast";
import { useEffect, useRef, useState } from "react";
import { focusNavigationStart } from "@/lib/focus-navigation";
import { safeAuthReturn } from "@/lib/auth-return";
import { RedirectOnce } from "@/components/redirect-once";
import { useTranslation } from "react-i18next";

import { ContactSupportDialog } from "@/components/support/contact-support-dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger, SheetDescription } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme-toggle";
import { BrandMark, Wordmark } from "@/components/public/wordmark";
import { Helmet } from "react-helmet-async";
import { fontPreloads } from "@/lib/font-preloads";
import { authClient, useSession } from "@/lib/auth-client";
import { VerifyEmailBanner } from "@/components/auth/verify-email-banner";
import { useAccountLocaleSync } from "@/hooks/engagement/useEngagement";
import { useSupportInfo } from "@/hooks/support/useSupport";
import { clearAccountRecords } from "@/lib/account-records";
import { guideNavTarget, guideTarget } from "@/lib/guide/entry";
import { GuideMount } from "@/components/guide/guide-mount";
import { type SupportedLanguage } from "@/i18n";
import { PRODUCT_NAV, type ProductNavKey } from "@/components/app-navigation";

/** Icons of the navigation lists (`app-navigation.ts` holds keys only, so the shell skeleton stays light). */
const PRODUCT_ICONS: Record<ProductNavKey, LucideIcon> = {
	portfolio: LayoutList, import: FileUp, developerAccounts: Building2, reminders: CalendarClock, channels: Bell, apiKeys: KeyRound, apiDocs: FileCode2,
};

export const Route = createFileRoute("/_app")({
	component: AppLayout,
	// If the layout itself is pending, draw the shell skeleton rather than a bare one.
	pendingComponent: ShellPending,
  notFoundComponent: MarketingNotFound,
});

function AppLayout() {
  const draftNavigation = useDirtyNavigation(hasRegisteredDraft, discardRegisteredDrafts);
	const { data: observedSession, isPending, error, refetch } = useSession();
  const lastSession = useRef(observedSession);
  if (observedSession) lastSession.current = observedSession;
  const transientSessionError = error && error.status !== 401 && error.status !== 403;
  const session = observedSession ?? (isPending || transientSessionError ? lastSession.current : null);
	// The account's email language follows the language chosen here.
	useAccountLocaleSync();
	const { t, i18n } = useTranslation("common");
	// Support is offered only where this deployment can deliver the message.
	const supportAvailable = useSupportInfo({ enabled: Boolean(session) }).data?.available === true;
	const navigate = useNavigate();
	const location = useLocation();
	const returnTo = useRef<string>();
	const privateDestination = safeAuthReturn(`${location.pathname}${location.searchStr}${location.hash ? `#${location.hash}` : ""}`);
	// Navigate may render again while the login route is committing. Retain
	// the last private destination rather than replacing it with /login.
	if (privateDestination) returnTo.current = privateDestination;
	const [navigationOpen, setNavigationOpen] = useState(false);
	const [sidebarCollapsed, setSidebarCollapsed] = useState(() => { try { return localStorage.getItem("sdkdue-sidebar-collapsed") === "true"; } catch { return false; } });
	useEffect(() => { try { localStorage.setItem("sdkdue-sidebar-collapsed", String(sidebarCollapsed)); } catch { /* storage can be unavailable in private contexts */ } }, [sidebarCollapsed]);
	const drawerRef = useRef<HTMLDivElement>(null);
	// The permanent sidebar replaces the drawer at the `lg` breakpoint (1024px); an open modal
	// drawer must not linger, trapping focus, when the window grows past it.
	useEffect(() => {
		if (!navigationOpen || typeof window.matchMedia !== "function") return;
		const desktop = window.matchMedia("(min-width: 1024px)");
		const closeOnDesktop = () => { if (desktop.matches) setNavigationOpen(false); };
		desktop.addEventListener("change", closeOnDesktop);
		return () => desktop.removeEventListener("change", closeOnDesktop);
	}, [navigationOpen]);
	const [supportOpen, setSupportOpen] = useState(false);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const signOutPending = useRef(false);

	if (isPending && !session) {
		// The shell and a content-shaped skeleton, never a blank page with loading text.
		return <AppShellSkeleton pathname={location.pathname} />;
	}

	if (!session && error && error.status !== 401 && error.status !== 403) {
		return (
			<main className="grid min-h-dvh place-content-center gap-4 p-6 text-center">
				<h1 className="text-xl font-semibold">{t("session.unavailable")}</h1>
				<p role="alert" className="max-w-md text-sm text-muted-foreground">{t("session.retryDescription")}</p>
				<Button onClick={() => void refetch()}>{t("actions.retry")}</Button>
			</main>
		);
	}

	if (!session) {
		return <RedirectOnce key="login"><Navigate to="/login" search={{ reason: "session", returnTo: returnTo.current }} replace /></RedirectOnce>;
	}

	const handleSignOut = async () => {
    if (signOutPending.current) return;
    signOutPending.current = true; setSigningOut(true);
    try {
      const result = await authClient.signOut();
      if (result.error) { toast.error(t("session.signOutFailed")); return; }
      clearAccountRecords();
      navigate({ to: "/login" });
    } catch { toast.error(t("session.signOutFailed")); }
    finally { signOutPending.current = false; setSigningOut(false); }
	};

	const changeLanguage = async (lng: SupportedLanguage) => {
    await i18n.changeLanguage(lng);
    const search = new URLSearchParams(location.searchStr);
    search.set("lng", lng);
    const href = `${location.pathname}?${search.toString()}${location.hash ? `#${location.hash}` : ""}`;
    // The same page with its language in the address: no draft is left by it, so no unsaved-changes question may hold
    // it (Save in Preferences waited on that question forever).
    await navigate({ href, replace: true, resetScroll: false, ignoreBlocker: true });
  };

  const closeNavigation = () => setNavigationOpen(false);
  const collapsedLabel = (label: string, mobile: boolean) => !mobile && sidebarCollapsed ? label : undefined;
  const accountLinks = (mobile: boolean) => <>
    <NavItem asChild tooltip={collapsedLabel(t("nav.help"), mobile)} active={currentPath === "/dashboard/help" || currentPath.startsWith("/dashboard/help/")}><Link activeOptions={{ exact: true }} to="/dashboard/help" {...guideNavTarget("help")} onClick={closeNavigation}><BookOpen className="size-4 shrink-0" /><span data-sidebar-label>{t("nav.help")}</span></Link></NavItem>
    {supportAvailable && <NavItem {...guideNavTarget("support")} tooltip={collapsedLabel(t("support.entryLabel"), mobile)} onClick={() => { closeNavigation(); setSupportOpen(true); }}><LifeBuoy aria-hidden="true" /><span data-sidebar-label>{t("support.entryLabel")}</span></NavItem>}
  </>;
  const currentPath = location.pathname.replace(/\/+$/, "") || "/";
  const groupHeading = (label: string) => <p data-sidebar-heading className="px-3 text-xs font-medium text-muted-foreground">{label}</p>;
  // One structure for the sidebar and the drawer: the same groups, order and headings, every
  // group open. Home and Sign out live in the account menu, so the rail fits an 800 px window with 44 px links.
  const navigation = (mobile = false) => <nav aria-label={t("nav.navigation")} className={`app-navigation flex min-h-0 flex-1 flex-col ${!mobile && sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
    <SidebarScroll active={currentPath}><div className="grid gap-3">
    {PRODUCT_NAV.map(({ group, items }) => <div key={group} className="grid gap-1">{groupHeading(t(`nav.${group}`))}
      {items.map((item) => { const { to, key } = item; const Icon = PRODUCT_ICONS[key]; const guide = "guide" in item ? item.guide : undefined; return <NavItem key={to} asChild tooltip={collapsedLabel(t(`nav.${key}`), mobile)} active={to === "/dashboard" ? currentPath === to || currentPath.startsWith("/dashboard/listings/") : currentPath === to || currentPath.startsWith(`${to}/`)}><Link activeOptions={{ exact: true }} to={to} {...(guide ? { "data-guide": guide } : {})} onClick={closeNavigation}><Icon className="size-4 shrink-0" /><span data-sidebar-label>{t(`nav.${key}`)}</span></Link></NavItem>; })}
    </div>)}
    <div className="grid gap-1" data-account-group>{groupHeading(t("nav.accountGroup"))}{accountLinks(mobile)}</div>
    </div></SidebarScroll>
    <div data-sidebar-footer className="grid shrink-0 gap-1 border-t p-1 pt-2">
      <DropdownMenu><DropdownMenuTrigger asChild><NavItem data-account-menu-trigger tooltip={collapsedLabel(t("preferences.accountMenu"), mobile)} aria-label={t("preferences.accountMenu")}><UserRound aria-hidden="true" /><span data-sidebar-label className="min-w-0 flex-1 truncate">{session.user.name || session.user.email}</span><ChevronUp aria-hidden="true" className="ms-auto" data-sidebar-label /></NavItem></DropdownMenuTrigger>
        {/* At the foot of the sidebar (A5): opens upward and grows toward the page, kept 8 px inside the viewport, in both directions. */}
        <DropdownMenuContent side="top" align="start" collisionPadding={8} className="w-64 max-w-[calc(100vw-2rem)]" data-account-menu="">
          <DropdownMenuLabel className="grid gap-1 font-normal" data-account-menu-identity>
            <span className="truncate text-sm font-medium"><bdi>{session.user.email}</bdi></span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setPreferencesOpen(true)}><Settings aria-hidden="true" className="me-2 size-4" />{t("nav.preferences")}</DropdownMenuItem>
          <DropdownMenuItem asChild><a href="/" target="_blank" rel="noopener noreferrer" data-account-website onClick={closeNavigation}><ExternalLink aria-hidden="true" className="me-2 size-4 rtl:scale-x-[-1]" />{t("nav.website")}<span className="sr-only"> {t("nav.newTab")}</span></a></DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => void handleSignOut()} disabled={signingOut} data-account-sign-out><LogOut aria-hidden="true" className="me-2 size-4 rtl:scale-x-[-1]" />{t("nav.signOut")}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  </nav>;
  const sidebarToggleLabel = sidebarCollapsed ? t("nav.expandSidebar", "Expand sidebar") : t("nav.collapseSidebar", "Collapse sidebar");
  return <AccountTimezoneProvider><div className="min-h-dvh bg-background">
    <Helmet>{fontPreloads(i18n.language).map(href => <link key={href} rel="preload" href={href} as="font" type="font/woff2" crossOrigin="anonymous" />)}</Helmet>
    <a href="#app-main" className="fixed start-4 top-2 z-[60] -translate-y-24 rounded-md bg-card p-3 focus:translate-y-0">{t("nav.skip")}</a>
    <header data-app-header="" className="sticky top-0 z-30 h-[var(--header-height)] border-b bg-card">
      <div className="flex h-full items-center justify-between gap-3 px-[var(--page-gutter)]">
        <div className="flex min-w-0 items-center gap-2">
          <Sheet open={navigationOpen} onOpenChange={setNavigationOpen}><SheetTrigger asChild><Button variant="ghost" size="icon" className="lg:hidden" aria-label={t("nav.openMenu")} {...guideTarget("nav.menu")}><Menu /></Button></SheetTrigger><SheetContent ref={drawerRef} side="left" className="flex w-full flex-col overflow-hidden sm:max-w-sm" onOpenAutoFocus={event => { if (focusNavigationStart(drawerRef.current)) event.preventDefault(); }}><SheetHeader><SheetTitle>{t("nav.navigation")}</SheetTitle><SheetDescription className="sr-only">{t("nav.preferences")}</SheetDescription></SheetHeader><div className="flex min-h-0 flex-1 flex-col pt-6">{navigation(true)}</div></SheetContent></Sheet>
          {/* The rail's toggle stands in the header, not in a row of its own above the list. */}
          <TooltipProvider delayDuration={150}><NavTooltip label={sidebarToggleLabel}><Button variant="ghost" size="icon" className="hidden shrink-0 lg:flex" data-sidebar-toggle aria-label={sidebarToggleLabel} aria-expanded={!sidebarCollapsed} onClick={() => setSidebarCollapsed(value => !value)}>{sidebarCollapsed ? <PanelLeftOpen className="rtl:scale-x-[-1]" /> : <PanelLeftClose className="rtl:scale-x-[-1]" />}</Button></NavTooltip></TooltipProvider>
          <Link activeOptions={{ exact: true }} to="/dashboard" className={`app-brand flex min-h-11 items-center gap-2 ${sidebarCollapsed ? "sidebar-is-collapsed" : ""}`} aria-label="SDKDue"><span className="app-brand-full"><Wordmark className="h-7 w-auto text-primary dark:text-foreground" /></span><span className="app-brand-compact"><BrandMark className="size-8 text-primary dark:text-foreground" /></span></Link>
        </div>
        <ThemeToggle />
      </div>
    </header>
    <aside data-sidebar-collapsed={sidebarCollapsed || undefined} className={`app-sidebar fixed inset-y-[var(--header-height)] bottom-0 start-0 z-20 hidden overflow-hidden border-e bg-card p-2 lg:flex lg:flex-col ${sidebarCollapsed ? "w-16" : "w-[var(--sidebar-width)]"}`}>
      <TooltipProvider delayDuration={150}>
        {navigation()}
      </TooltipProvider>
    </aside>
    <div className={`app-main-shell ${sidebarCollapsed ? "sidebar-is-collapsed" : ""}`}><main id="app-main" tabIndex={-1} className="app-content"><div className="flex min-w-0 flex-col gap-4">{transientSessionError && <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border p-3"><p className="min-w-0 flex-1 text-sm">{t("session.retryDescription")}</p><Button variant="outline" onClick={() => void refetch()}>{t("actions.retry")}</Button></div>}<VerifyEmailBanner />{draftNavigation}<Outlet /></div></main></div>
    {preferencesOpen && <PreferencesDialog open onOpenChange={setPreferencesOpen} onLanguageChange={changeLanguage} />}
    {supportAvailable && <ContactSupportDialog open={supportOpen} onOpenChange={setSupportOpen} />}
    <GuideMount userId={session.user.id} pathname={location.pathname} search={location.search as Record<string, unknown>} />
  </div></AccountTimezoneProvider>;
}

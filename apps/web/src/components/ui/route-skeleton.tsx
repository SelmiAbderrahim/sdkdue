import { useRouterState } from "@tanstack/react-router";
import { Wordmark } from "@/components/public/wordmark";
import { useTranslation } from "react-i18next";
import { Skeleton } from "@/components/ui/skeleton";
import { NAVIGATION_SHAPE } from "@/components/app-navigation-shape";

export type RouteSkeletonShape = "list" | "page";

/** The skeleton that resembles the destination's content (never a blank page with loading text). */
export function routeSkeletonShape(pathname: string): RouteSkeletonShape {
  const path = pathname.replace(/\/+$/, "") || "/";
  return path === "/dashboard/channels" || path === "/dashboard/api-keys" ? "list" : "page";
}

/**
 * Content-shaped placeholder for a dashboard route whose code or data is still
 * loading. It renders inside the app shell, so the sidebar and header stay
 * mounted. The only motion is the Skeleton pulse allowed for placeholders.
 */
export function RouteSkeleton({ pathname }: { pathname: string }) {
  const { t } = useTranslation("common");
  const shape = routeSkeletonShape(pathname);
  return (
    <div role="status" aria-busy="true" data-route-skeleton={shape} className="flex min-w-0 flex-col gap-4">
      <span className="sr-only">{t("states.loading")}</span>
      <div className="grid gap-2"><Skeleton className="h-8 w-48" /><Skeleton className="h-4 w-full max-w-md" /></div>
      {shape === "list" && <>
        {[0, 1, 2].map(index => <Skeleton key={index} className="h-24 w-full rounded-lg" />)}
      </>}
      {shape === "page" && <>
        <Skeleton className="h-40 w-full rounded-lg" />
        <Skeleton className="h-40 w-full rounded-lg" />
      </>}
    </div>
  );
}

/**
 * The application shell drawn before the session resolves: header, sidebar and a
 * content-shaped skeleton for the requested route, in place of a blank screen.
 */
export function AppShellSkeleton({ pathname }: { pathname: string }) {
  const { t } = useTranslation("common");
  return (
    <div className="min-h-dvh bg-background" data-app-shell-skeleton>
      {/* Same skip link and target as the real shell, so keyboard use works while it loads. */}
      <a href="#app-main" className="fixed start-4 top-2 z-[60] -translate-y-24 rounded-md bg-card p-3 focus:translate-y-0">{t("nav.skip")}</a>
      <header className="sticky top-0 z-30 h-[var(--header-height)] border-b bg-card">
        <div className="flex h-full items-center justify-between gap-3 px-[var(--page-gutter)]">
          <span className="flex min-h-11 items-center"><Wordmark className="h-7 w-auto text-primary dark:text-foreground" /></span>
          <Skeleton className="h-9 w-24" />
        </div>
      </header>
      {/* One placeholder per link, in the same groups as the real sidebar: both read `app-navigation.ts`. */}
      <aside aria-hidden className="app-sidebar fixed inset-y-[var(--header-height)] bottom-0 start-0 z-20 hidden w-[var(--sidebar-width)] flex-col gap-3 overflow-hidden border-e bg-card p-3 lg:flex" data-skeleton-nav>
        {NAVIGATION_SHAPE.map((count, group) => (
          <div key={group} className="grid gap-1" data-skeleton-nav-group={count}>
            <Skeleton className="mx-3 h-3 w-20" data-skeleton-nav-heading />
            {Array.from({ length: count }, (_, index) => <Skeleton key={index} className="h-11 w-full" data-skeleton-nav-link />)}
          </div>
        ))}
      </aside>
      <div className="app-main-shell"><main id="app-main" tabIndex={-1} className="app-content"><RouteSkeleton pathname={pathname} /></main></div>
    </div>
  );
}

/** Router-level pending view: content-shaped inside the app shell, nothing on public pages. */
export function PendingRoute() {
  const pathname = usePendingPath();
  return pathname ? <RouteSkeleton pathname={pathname} /> : null;
}

/** Pending view for the root and app-layout routes: the whole shell, so header and sidebar never vanish. */
export function ShellPending() {
  const pathname = usePendingPath();
  return pathname ? <AppShellSkeleton pathname={pathname} /> : null;
}

const isAppPath = (pathname: string) => pathname === "/dashboard" || pathname.startsWith("/dashboard/");
/** The app path being loaded: the router's pending location, or the address bar while the router catches up. */
function usePendingPath(): string | null {
  const routed = useRouterState({ select: state => state.location.pathname });
  if (isAppPath(routed)) return routed;
  const current = typeof window === "undefined" ? "" : window.location.pathname;
  return isAppPath(current) ? current : null;
}

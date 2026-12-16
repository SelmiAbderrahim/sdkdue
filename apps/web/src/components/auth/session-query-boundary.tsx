import { Fragment, useLayoutEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/lib/auth-client";
import { AppShellSkeleton } from "@/components/ui/route-skeleton";

const isPrivatePath = (pathname: string) => pathname === "/dashboard" || pathname.startsWith("/dashboard/");
/** A public document already painted from its prerendered HTML (see prerender/template.ts). */
const isPrerenderedPublicPage = () => typeof document !== "undefined" && document.documentElement.hasAttribute("data-prerendered") && !isPrivatePath(window.location.pathname);

/** While the first session request is pending on an app page: the shell and a content-shaped skeleton, never a blank page. */
function PendingShell({ pathname }: { pathname: string }) {
  // The root route normally clears this flag; it has not mounted yet.
  useLayoutEffect(() => { delete document.documentElement.dataset.localePending; }, []);
  return <AppShellSkeleton pathname={pathname} />;
}

/** Ownerless query keys must never survive a confirmed account transition. */
export function SessionQueryBoundary({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const { data, isPending, error } = useSession();
  // A prerendered public page is painted before the session is known: start it as
  // anonymous (what every crawler and most readers are), so it is never blanked
  // while the first session request is pending, and an anonymous result never
  // remounts it.
  const [owner, setOwner] = useState<string | null | undefined>(() => (isPrerenderedPublicPage() ? null : undefined));
  const transient = error && error.status !== 401 && error.status !== 403;
  // A first-load auth outage must still render public routes and the auth
  // guard's error/retry UI. Only preserve an owner that was actually resolved.
  const nextOwner = isPending || (transient && owner !== undefined) ? owner : data?.user.id ?? null;
  const changing = nextOwner !== owner;
  useLayoutEffect(() => {
    if (!changing) return;
    // clear destroys observers and cancels outstanding query retries as well.
    client.clear();
    setOwner(nextOwner);
  }, [changing, client, nextOwner]);
  // Prevent a new account's components from observing the previous cache even
  // for the render before the layout effect. Remount drafts only on transition.
  // Do not mount queries with an unknown owner only to cancel and mount them
  // again when the initial session resolves (including anonymous public pages).
  if (owner === undefined && typeof window !== "undefined" && isPrivatePath(window.location.pathname)) return <PendingShell pathname={window.location.pathname} />;
  // A signed-in person on a prerendered page: keep the anonymous tree for the one
  // render before the layout effect clears the cache and remounts, instead of
  // committing an empty page.
  if (changing && owner === null && isPrerenderedPublicPage()) return <Fragment key="anonymous">{children}</Fragment>;
  if (changing || owner === undefined) return null;
  return <Fragment key={owner ?? "anonymous"}>{children}</Fragment>;
}

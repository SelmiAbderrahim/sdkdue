import { createRootRoute, Outlet, useLocation, type ErrorComponentProps } from "@tanstack/react-router";
import { MarketingNotFound } from "@/components/marketing/marketing-not-found";
import { Button } from "@/components/ui/button";
import { Helmet } from "react-helmet-async";
import { useTranslation } from "react-i18next";
import { Toaster } from "@/components/ui/sonner";
import { useLayoutEffect } from "react";
import { ConfirmationHost } from "@/components/ui/confirmation-host";
import { ShellPending } from "@/components/ui/route-skeleton";
import { AuthPageHead } from "@/lib/auth-seo";

export const Route = createRootRoute({
	component: RootLayout,
	// The root match can be held pending during a navigation; without its own
	// Suspense boundary that thrown promise would unmount the whole app.
	wrapInSuspense: true,
	pendingComponent: ShellPending,
  notFoundComponent: MarketingNotFound,
  errorComponent: RouteError,
});

function RootLayout() {
  const { pathname } = useLocation();
  const privatePage = pathname === "/dashboard" || pathname.startsWith("/dashboard/");
	useLayoutEffect(() => {
		delete document.documentElement.dataset.localePending;
	}, []);
	return (
		<>
			{privatePage
				? <Helmet><meta name="robots" content="noindex, nofollow" /></Helmet>
				: <Helmet><title>SDKDue</title><meta property="og:title" content="SDKDue" /></Helmet>}
			<AuthPageHead pathname={pathname} />
			<Outlet />
      <ConfirmationHost />
			<Toaster closeButton />
		</>
	);
}

function RouteError({ reset }: ErrorComponentProps) {
  const { t } = useTranslation("common");
  return <main className="flex min-h-dvh flex-col items-center justify-center gap-4 px-4 text-center">
    <Helmet><title>{t("states.error")} | SDKDue</title></Helmet>
    <h1 className="text-2xl font-semibold">{t("states.error")}</h1>
    <p role="alert" className="max-w-md text-muted-foreground">{t("notFound.retry")}</p>
    <Button onClick={reset}>{t("actions.retry")}</Button>
    <a href="/" className="flex min-h-11 items-center text-primary underline">{t("notFound.home")}</a>
  </main>;
}

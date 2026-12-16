/**
 * Heads for the sign-in pages (`/login`, `/signup`, `/forgot-password`,
 * `/reset-password`): app pages that crawlers may follow links from but must
 * not index. The prerender writes the same head (English) and an `<h1>` into
 * each page's app shell; on the client `AuthPageHead` keeps it while the page
 * renders its own title and heading. The canonical never carries parameters.
 *
 * @module lib/auth-seo
 */

import { Helmet } from "react-helmet-async";
import { useTranslation } from "react-i18next";

import { SITE_URL } from "@/lib/site";

export const AUTH_ROBOTS = "noindex, follow";

/** Path → `auth` namespace key of the page title/heading and description. */
export const AUTH_PAGES = [
	{ path: "/login", key: "login" },
	{ path: "/signup", key: "signup" },
	{ path: "/forgot-password", key: "forgot" },
	{ path: "/reset-password", key: "reset" },
] as const;

export function authPage(pathname: string) {
	const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
	return AUTH_PAGES.find((page) => page.path === path);
}

export function AuthPageHead({ pathname }: { pathname: string }) {
	const { t } = useTranslation("auth");
	const page = authPage(pathname);
	if (!page) return null;
	return (
		<Helmet>
			<meta name="description" content={t(`auth:seo.${page.key}.description`)} />
			<link rel="canonical" href={`${SITE_URL}${page.path}`} />
			<meta name="robots" content={AUTH_ROBOTS} />
		</Helmet>
	);
}

/**
 * Shared shell for the landing page and every public route: font preloads,
 * skip link, `<main>` (hero first) and the public footer.
 * Owns the single reveal-on-scroll observer for the page.
 *
 * @module components/public/public-layout
 */

import { useRef, type ReactNode } from "react";
import { Helmet } from "react-helmet-async";
import { useTranslation } from "react-i18next";

import { fontPreloads } from "@/lib/font-preloads";
import { cn } from "@/lib/utils";
import "./public.css";
import { PublicFooter } from "./public-footer";
import { Masthead } from "./masthead";
import { usePublicReveal } from "./use-public-reveal";

export function PublicLayout({ hero, children, className }: { hero?: ReactNode; children?: ReactNode; className?: string }) {
	const { t, i18n } = useTranslation("common");
	const ref = useRef<HTMLDivElement>(null);
	usePublicReveal(ref);
	return (
		<div ref={ref} className={cn("sdkdue-public", className)}>
			<Helmet>
				{fontPreloads(i18n.language).map((href) => <link key={href} rel="preload" href={href} as="font" type="font/woff2" crossOrigin="anonymous" />)}
			</Helmet>
			<a href="#main" className="pp-skip">
				{t("nav.skip")}
			</a>
			<Masthead />
			<main id="main" tabIndex={-1}>
				{hero}
				{children}
			</main>
			<PublicFooter />
		</div>
	);
}

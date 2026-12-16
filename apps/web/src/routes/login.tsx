import { FormField } from "@/components/ui/form-field";
import { safeAuthReturn } from "@/lib/auth-return";
import { Helmet } from "react-helmet-async";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Wordmark } from "@/components/public/wordmark";
import { AuthValuePanel } from "@/components/auth/auth-value-panel";

import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { authClient, useSession } from "@/lib/auth-client";
import { authFailureKey } from "@/lib/auth-failure";

export const Route = createFileRoute("/login")({
	component: LoginPage,
	// Session return paths are constrained to same-origin private application routes.
	validateSearch: (
		search: Record<string, unknown>,
	): { returnTo?: string; reason?: "session"; verificationError?: boolean } => {
		return {
			returnTo: safeAuthReturn(search.returnTo),
      verificationError: ["TOKEN_EXPIRED", "INVALID_TOKEN"].includes(typeof search.error === "string" ? search.error.toUpperCase() : ""),
			...(search.reason === "session" ? { reason: "session" as const } : {}),
		};
	},
});

function LoginPage() {
	const { t } = useTranslation(["auth", "common"]);
	const navigate = useNavigate();
	const { data: session } = useSession();
	const { returnTo, reason, verificationError } = Route.useSearch();
	useEffect(() => { if (session?.user && !returnTo) navigate({ to: "/dashboard", replace: true }); }, [navigate, returnTo, session?.user]);
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [submitting, setSubmitting] = useState(false);
  const sending = useRef(false);
  const [formError, setFormError] = useState("");

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
    if (sending.current) return;
    setFormError("");
		sending.current = true;
    setSubmitting(true);
		try {
			const { error } = await authClient.signIn.email({ email, password });
			if (error) {
				setFormError(t(authFailureKey(error, "auth:login.error")));
				return;
			}
			window.location.assign(returnTo ?? "/dashboard");
		} catch {
			setFormError(t("auth:login.error"));
		} finally {
			sending.current = false;
      setSubmitting(false);
		}
	};

	return (
		<main className="grid min-h-dvh place-items-center bg-background px-4 py-8">
			<Helmet><title>{t("auth:login.title")} | SDKDue</title></Helmet>
			<div className="grid w-full max-w-5xl items-center gap-8 lg:grid-cols-[1fr_1.1fr]">
			<Card className="mx-auto my-auto w-full max-w-[var(--auth-width)]">
				<CardHeader className="space-y-2 text-center">
					<Link to="/" className="mx-auto inline-flex min-h-11 items-center rounded-md px-3 text-primary dark:text-foreground" aria-label={t("common:nav.home")}><Wordmark className="h-8 w-auto" /></Link>
					<h1 className="text-xl font-semibold tracking-tight">{t("auth:login.title")}</h1>
					<CardDescription>{t("auth:login.description")}</CardDescription>
				</CardHeader>
				<CardContent>
					{verificationError && <p role="alert" className="mb-4 text-sm text-destructive">{t("auth:login.verificationError")}</p>}
          {reason === "session" && <p role="status" className="mb-4 text-sm text-muted-foreground">{t("common:session.signInAgain")}</p>}
					<form onSubmit={handleSubmit} className="flex flex-col gap-5">
            {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}
						<FormField className="form-field">
							<Label htmlFor="email">{t("auth:fields.email")}</Label>
							<Input
								id="email" name="email" dir="ltr" validateOnBlur
								type="email"
								autoComplete="email"
								value={email}
								onChange={(e) => setEmail(e.target.value)}
								placeholder={t("auth:fields.emailPlaceholder")}
								required
							/>
						</FormField>
						<FormField className="form-field">
							<div className="flex items-center justify-between">
								<Label htmlFor="password">{t("auth:fields.password")}</Label>
								<Link
									to="/forgot-password"
									className="inline-flex min-h-11 items-center text-xs text-muted-foreground hover:text-foreground"
								>
									{t("auth:login.forgotPassword")}
								</Link>
							</div>
							<PasswordInput
								id="password" name="password"

								autoComplete="current-password"
								value={password}
								onChange={(e) => setPassword(e.target.value)}
								placeholder={t("auth:fields.passwordPlaceholder")}
								required
							/>
						</FormField>
						<Button
							type="submit"
							className="h-[44px] w-full"
							disabled={submitting}
						>
							{submitting && <Loader2 className="h-4 w-4 me-2 animate-spin" />}
							{submitting ? t("auth:login.submitting") : t("auth:login.submit")}
						</Button>
					</form>
					<p className="mt-4 text-center text-sm text-muted-foreground">
						{t("auth:login.noAccount")}{" "}
						<Link
							to="/signup"
							className="text-primary underline underline-offset-4"
						>
							{t("auth:login.signUpLink")}
						</Link>
					</p>
					<p className="mt-4 text-center text-xs text-muted-foreground">
						{t("auth:legal.agreePrefix")}{" "}
						<Link to="/terms" className="text-primary underline underline-offset-4">
							{t("auth:legal.terms")}
						</Link>{" "}
						{t("auth:legal.conjunction")}{" "}
						<Link to="/privacy" className="text-primary underline underline-offset-4">
							{t("auth:legal.privacy")}
						</Link>
						.
					</p>
				</CardContent>
			</Card>
			<AuthValuePanel page="login" className="lg:order-first" />
			</div>
		</main>
	);
}

import { FormField } from "@/components/ui/form-field";
import { Helmet } from "react-helmet-async";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Loader2 } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Wordmark } from "@/components/public/wordmark";
import { toast } from "@/lib/toast";

import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";
import { authFailureKey } from "@/lib/auth-failure";

export function ForgotPasswordPage() {
	const { t } = useTranslation(["auth", "common"]);
	const [email, setEmail] = useState("");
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
			const { error } = await authClient.requestPasswordReset({
				email,
				redirectTo: "/reset-password",
			});
			if (error) { setFormError(t(authFailureKey(error, "auth:forgot.error"))); return; }
      toast.success(t("auth:forgot.success"));
		} catch {
			setFormError(t("auth:forgot.error"));
		} finally {
			sending.current = false;
      setSubmitting(false);
		}
	};

	return (
		<main className="flex min-h-dvh flex-col bg-background px-4 py-8">
      <Helmet><title>{t("auth:forgot.title")} | SDKDue</title></Helmet>
			<Card className="mx-auto my-auto w-full max-w-[var(--auth-width)]">
				<CardHeader className="space-y-2 text-center">
					<Link to="/" className="mx-auto inline-flex min-h-11 items-center rounded-md px-3 text-primary dark:text-foreground" aria-label={t("common:nav.home")}><Wordmark className="h-8 w-auto" /></Link>
					<h1 className="text-xl font-semibold tracking-tight">{t("auth:forgot.title")}</h1>
					<CardDescription>{t("auth:forgot.description")}</CardDescription>
				</CardHeader>
				<CardContent>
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
						<Button
							type="submit"
							className="h-[44px] w-full"
							disabled={submitting}
						>
							{submitting && <Loader2 className="h-4 w-4 me-2 animate-spin" />}
							{submitting
								? t("auth:forgot.submitting")
								: t("auth:forgot.submit")}
						</Button>
					</form>
					<p className="mt-4 text-center text-sm">
						<Link
							to="/login"
							className="inline-flex min-h-11 items-center text-muted-foreground hover:text-foreground"
						>
							<ArrowLeft className="h-4 w-4 me-1 rtl:scale-x-[-1]" />
							{t("auth:forgot.backToLogin")}
						</Link>
					</p>
				</CardContent>
			</Card>
		</main>
	);
}

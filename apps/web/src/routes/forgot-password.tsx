import { createFileRoute } from "@tanstack/react-router";

import { ForgotPasswordPage } from "@/components/auth/forgot-password-page";

// The page lives in its own module: a component exported from a route file cannot be split from the entry chunk.
export const Route = createFileRoute("/forgot-password")({
	component: ForgotPasswordPage,
});

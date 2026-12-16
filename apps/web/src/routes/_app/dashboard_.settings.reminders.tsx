/**
 * /dashboard/settings/reminders: the reminder plan (stages, on/off, owner email).
 *
 * @module routes/_app/dashboard_.settings.reminders
 */

import { createFileRoute } from "@tanstack/react-router";
import { loadRouteNamespaces } from "@/lib/route-namespaces";

import { ReminderSettingsPage } from "@/components/settings/reminder-settings-page";

export const Route = createFileRoute("/_app/dashboard_/settings/reminders")({
	loader: () => loadRouteNamespaces(["settings"]),
	component: ReminderSettingsPage,
});

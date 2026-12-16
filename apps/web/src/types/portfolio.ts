/**
 * Portfolio types, inferred from the server's own router (`listing.*`, `developerAccount.*`,
 * `reminderPlan.*`, `import.*`, `register.*`, `policy.rules`), so the web app never drifts from the API.
 *
 * @module types/portfolio
 */

import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@sdkdue/server/trpc";

type Out = inferRouterOutputs<AppRouter>;
type In = inferRouterInputs<AppRouter>;

export type ListingListInput = In["listing"]["list"];
export type ListingList = Out["listing"]["list"];
export type ListingRow = ListingList["items"][number];
export type ListingDetail = Out["listing"]["one"];
export type ListingTarget = ListingDetail["targets"][number];
export type TargetDeadline = ListingTarget["deadline"];
export type ListingExtension = ListingTarget["extensions"][number];
export type ListingEvidence = ListingDetail["evidence"][number];
export type ListingEvents = Out["listing"]["events"];
export type ListingEvent = ListingEvents["items"][number];

export type CreateListingInput = In["listing"]["create"];
export type UpdateListingInput = In["listing"]["update"];
export type UpsertTargetInput = In["listing"]["target"]["upsert"];
export type AddExtensionInput = In["listing"]["extension"]["add"];
export type UpdateExtensionInput = In["listing"]["extension"]["update"];
export type AddEvidenceInput = In["listing"]["evidence"]["add"];
export type UpdateEvidenceInput = In["listing"]["evidence"]["update"];

export type DeveloperAccount = Out["developerAccount"]["list"][number];
export type CreateDeveloperAccountInput = In["developerAccount"]["create"];
export type UpdateDeveloperAccountInput = In["developerAccount"]["update"];

export type ReminderPlan = Out["reminderPlan"]["get"];
export type UpdateReminderPlanInput = In["reminderPlan"]["update"];
export type OwnerAddress = Out["reminderPlan"]["owners"]["list"][number];
export type SampleReminderResult = Out["reminderPlan"]["sendSample"];
export type ListingReminders = Out["listing"]["reminders"];
export type ReminderLogEntry = ListingReminders["log"][number];
export type ReminderSchedule = ListingReminders["schedules"][number];

export type RegisterExportInput = In["register"]["exportCsv"];
export type RegisterFile = Out["register"]["exportCsv"];

export type ImportTemplate = Out["import"]["template"];
export type ImportPreview = Out["import"]["preview"];
export type ImportRow = ImportPreview["rows"][number];
export type ImportApplied = Out["import"]["applyPreview"];

export type PolicyRule = Out["policy"]["rules"][number];

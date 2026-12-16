CREATE TYPE "public"."baseline_status" AS ENUM('pending', 'in_review', 'verified');--> statement-breakpoint
CREATE TYPE "public"."event_actor" AS ENUM('user', 'api_key', 'csv', 'superadmin');--> statement-breakpoint
CREATE TYPE "public"."evidence_kind" AS ENUM('pull_request', 'release_note', 'build', 'play_console', 'other');--> statement-breakpoint
CREATE TYPE "public"."extension_state" AS ENUM('requested', 'approved', 'denied');--> statement-breakpoint
CREATE TYPE "public"."listing_event_type" AS ENUM('listing_created', 'listing_updated', 'listing_archived', 'listing_restored', 'target_added', 'target_updated', 'target_removed', 'extension_added', 'extension_updated', 'extension_removed', 'evidence_added', 'evidence_removed', 'baseline_verified');--> statement-breakpoint
CREATE TYPE "public"."target_source" AS ENUM('manual', 'csv', 'api');--> statement-breakpoint
CREATE TYPE "public"."form_factor" AS ENUM('phone_tablet', 'wear_os', 'android_tv', 'automotive', 'xr');--> statement-breakpoint
CREATE TYPE "public"."policy_rule_state" AS ENUM('published', 'provisional', 'retired');--> statement-breakpoint
CREATE TYPE "public"."register_format" AS ENUM('csv', 'pdf');--> statement-breakpoint
CREATE TYPE "public"."reminder_log_status" AS ENUM('pending', 'sent', 'failed', 'skipped');--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "baseline_verification" (
	"baselineId" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"status" "baseline_status" DEFAULT 'pending' NOT NULL,
	"requestedAt" text NOT NULL,
	"verifiedAt" text,
	"verifiedBy" text,
	"note" text,
	"createdAt" text NOT NULL,
	"updatedAt" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "developer_account" (
	"developerAccountId" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"label" text NOT NULL,
	"playDeveloperId" text,
	"note" text,
	"createdAt" text NOT NULL,
	"updatedAt" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "listing_event" (
	"eventId" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"listingId" text NOT NULL,
	"type" "listing_event_type" NOT NULL,
	"actor" "event_actor" NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"at" text NOT NULL,
	"createdAt" text NOT NULL,
	"updatedAt" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "listing_evidence" (
	"evidenceId" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"listingId" text NOT NULL,
	"kind" "evidence_kind" NOT NULL,
	"url" text,
	"note" text,
	"targetSdkClaimed" integer,
	"recordedAt" text NOT NULL,
	"createdAt" text NOT NULL,
	"updatedAt" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "listing_extension" (
	"extensionId" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"listingTargetId" text NOT NULL,
	"policyRuleId" text NOT NULL,
	"state" "extension_state" NOT NULL,
	"approvedUntil" date,
	"confirmedBy" text,
	"confirmedAt" text,
	"note" text,
	"createdAt" text NOT NULL,
	"updatedAt" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "listing_target" (
	"listingTargetId" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"listingId" text NOT NULL,
	"formFactor" "form_factor" NOT NULL,
	"targetSdk" integer,
	"versionCode" integer,
	"versionName" text,
	"bundleDate" date,
	"source" "target_source" DEFAULT 'manual' NOT NULL,
	"sourceUpdatedAt" text,
	"baselineVerifiedAt" text,
	"baselineVerifiedBy" text,
	"createdAt" text NOT NULL,
	"updatedAt" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "play_listing" (
	"listingId" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"packageName" text NOT NULL,
	"title" text NOT NULL,
	"developerAccountId" text,
	"clientName" text,
	"ownerName" text,
	"ownerEmail" text,
	"exempt" boolean DEFAULT false NOT NULL,
	"exemptReason" text,
	"exemptConfirmedBy" text,
	"exemptConfirmedAt" text,
	"policyWarningSeen" boolean,
	"policyWarningConfirmedBy" text,
	"policyWarningConfirmedAt" text,
	"note" text,
	"archivedAt" text,
	"createdAt" text NOT NULL,
	"updatedAt" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "policy_rule" (
	"policyRuleId" text PRIMARY KEY NOT NULL,
	"cycle" text NOT NULL,
	"formFactor" "form_factor" NOT NULL,
	"newUpdateMinApi" integer,
	"existingMinApi" integer,
	"effectiveDate" date,
	"extensionUntil" date,
	"state" "policy_rule_state" NOT NULL,
	"sourceUrl" text NOT NULL,
	"checkedAt" date NOT NULL,
	"note" text,
	"version" integer DEFAULT 1 NOT NULL,
	"createdBy" text,
	"createdAt" text NOT NULL,
	"updatedAt" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "register_export" (
	"registerExportId" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"format" "register_format" NOT NULL,
	"filters" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"rowCount" integer NOT NULL,
	"ruleVersion" text NOT NULL,
	"createdAt" text NOT NULL,
	"updatedAt" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "reminder_log" (
	"reminderLogId" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"listingTargetId" text NOT NULL,
	"policyRuleId" text NOT NULL,
	"stageDays" integer NOT NULL,
	"channelId" text,
	"status" "reminder_log_status" DEFAULT 'pending' NOT NULL,
	"leaseUntil" text,
	"error" text,
	"sentAt" text,
	"createdAt" text NOT NULL,
	"updatedAt" text NOT NULL,
	CONSTRAINT "reminder_log_target_rule_stage_channel_uq" UNIQUE NULLS NOT DISTINCT("listingTargetId","policyRuleId","stageDays","channelId")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "reminder_plan" (
	"reminderPlanId" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"stagesDays" integer[] DEFAULT '{90,60,30,14,7,1}' NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"includeOwnerEmail" boolean DEFAULT false NOT NULL,
	"createdAt" text NOT NULL,
	"updatedAt" text NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "baseline_verification" ADD CONSTRAINT "baseline_verification_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "developer_account" ADD CONSTRAINT "developer_account_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "listing_event" ADD CONSTRAINT "listing_event_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "listing_event" ADD CONSTRAINT "listing_event_listingId_play_listing_listingId_fk" FOREIGN KEY ("listingId") REFERENCES "public"."play_listing"("listingId") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "listing_evidence" ADD CONSTRAINT "listing_evidence_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "listing_evidence" ADD CONSTRAINT "listing_evidence_listingId_play_listing_listingId_fk" FOREIGN KEY ("listingId") REFERENCES "public"."play_listing"("listingId") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "listing_extension" ADD CONSTRAINT "listing_extension_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "listing_extension" ADD CONSTRAINT "listing_extension_policyRuleId_policy_rule_policyRuleId_fk" FOREIGN KEY ("policyRuleId") REFERENCES "public"."policy_rule"("policyRuleId") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "listing_extension" ADD CONSTRAINT "listing_extension_target_fk" FOREIGN KEY ("listingTargetId") REFERENCES "public"."listing_target"("listingTargetId") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "listing_target" ADD CONSTRAINT "listing_target_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "listing_target" ADD CONSTRAINT "listing_target_listingId_play_listing_listingId_fk" FOREIGN KEY ("listingId") REFERENCES "public"."play_listing"("listingId") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "play_listing" ADD CONSTRAINT "play_listing_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "play_listing" ADD CONSTRAINT "play_listing_developer_account_fk" FOREIGN KEY ("developerAccountId") REFERENCES "public"."developer_account"("developerAccountId") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "register_export" ADD CONSTRAINT "register_export_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "reminder_log" ADD CONSTRAINT "reminder_log_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "reminder_log" ADD CONSTRAINT "reminder_log_listingTargetId_listing_target_listingTargetId_fk" FOREIGN KEY ("listingTargetId") REFERENCES "public"."listing_target"("listingTargetId") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "reminder_log" ADD CONSTRAINT "reminder_log_policyRuleId_policy_rule_policyRuleId_fk" FOREIGN KEY ("policyRuleId") REFERENCES "public"."policy_rule"("policyRuleId") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "reminder_log" ADD CONSTRAINT "reminder_log_channelId_notification_channel_channelId_fk" FOREIGN KEY ("channelId") REFERENCES "public"."notification_channel"("channelId") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "reminder_plan" ADD CONSTRAINT "reminder_plan_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "baseline_verification_user_uq" ON "baseline_verification" USING btree ("userId");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "baseline_verification_status_idx" ON "baseline_verification" USING btree ("status","requestedAt");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "developer_account_user_label_uq" ON "developer_account" USING btree ("userId","label");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "listing_event_listing_at_idx" ON "listing_event" USING btree ("listingId","at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "listing_event_user_idx" ON "listing_event" USING btree ("userId");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "listing_evidence_listing_idx" ON "listing_evidence" USING btree ("listingId","recordedAt");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "listing_evidence_user_idx" ON "listing_evidence" USING btree ("userId");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "listing_extension_target_idx" ON "listing_extension" USING btree ("listingTargetId");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "listing_extension_user_idx" ON "listing_extension" USING btree ("userId");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "listing_extension_rule_idx" ON "listing_extension" USING btree ("policyRuleId");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "listing_target_listing_factor_uq" ON "listing_target" USING btree ("listingId","formFactor");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "listing_target_user_idx" ON "listing_target" USING btree ("userId");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "listing_target_factor_sdk_idx" ON "listing_target" USING btree ("formFactor","targetSdk");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "play_listing_user_package_uq" ON "play_listing" USING btree ("userId","packageName");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "play_listing_user_archived_idx" ON "play_listing" USING btree ("userId","archivedAt");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "play_listing_developer_account_idx" ON "play_listing" USING btree ("developerAccountId");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "policy_rule_cycle_factor_version_uq" ON "policy_rule" USING btree ("cycle","formFactor","version");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "policy_rule_state_idx" ON "policy_rule" USING btree ("state");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "register_export_user_idx" ON "register_export" USING btree ("userId","createdAt");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "reminder_log_user_idx" ON "reminder_log" USING btree ("userId","createdAt");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "reminder_log_status_idx" ON "reminder_log" USING btree ("status","leaseUntil");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "reminder_log_rule_idx" ON "reminder_log" USING btree ("policyRuleId");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "reminder_log_channel_idx" ON "reminder_log" USING btree ("channelId");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "reminder_plan_user_uq" ON "reminder_plan" USING btree ("userId");
ALTER TABLE "account_preference" ADD COLUMN "setupStepsDone" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "listing_evidence" ADD COLUMN "formFactor" "form_factor";--> statement-breakpoint
ALTER TABLE "reminder_plan" ADD COLUMN "overdueEveryDays" integer DEFAULT 7 NOT NULL;
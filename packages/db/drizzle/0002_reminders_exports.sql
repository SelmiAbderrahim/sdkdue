CREATE TABLE IF NOT EXISTS "owner_email" (
	"ownerEmailId" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"email" text NOT NULL,
	"tokenHash" text,
	"tokenExpiresAt" text,
	"requestedAt" text,
	"confirmedAt" text,
	"createdAt" text NOT NULL,
	"updatedAt" text NOT NULL,
	CONSTRAINT "owner_email_tokenHash_unique" UNIQUE("tokenHash")
);
--> statement-breakpoint
ALTER TABLE "reminder_log" ADD COLUMN "ruleCycle" text;--> statement-breakpoint
ALTER TABLE "reminder_log" ADD COLUMN "governingDate" text;--> statement-breakpoint
ALTER TABLE "reminder_log" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "reminder_log" ADD COLUMN "ownerStatus" "reminder_log_status";--> statement-breakpoint
ALTER TABLE "reminder_log" ADD COLUMN "ownerSentAt" text;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "owner_email" ADD CONSTRAINT "owner_email_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "owner_email_user_email_uq" ON "owner_email" USING btree ("userId","email");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "reminder_log_user_date_idx" ON "reminder_log" USING btree ("userId","governingDate");--> statement-breakpoint
ALTER TABLE "reminder_log" ADD CONSTRAINT "reminder_log_target_cycle_date_stage_channel_uq" UNIQUE NULLS NOT DISTINCT("listingTargetId","ruleCycle","governingDate","stageDays","channelId");
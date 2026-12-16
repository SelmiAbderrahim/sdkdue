CREATE TABLE IF NOT EXISTS "admin_audit_log" (
	"auditId" text PRIMARY KEY NOT NULL,
	"adminUserId" text NOT NULL,
	"adminEmail" text NOT NULL,
	"action" text NOT NULL,
	"targetType" text NOT NULL,
	"targetId" text,
	"subjectUserId" text,
	"detail" jsonb,
	"at" text NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "admin_audit_log_at_idx" ON "admin_audit_log" USING btree ("at","auditId");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "admin_audit_log_admin_idx" ON "admin_audit_log" USING btree ("adminUserId","at");
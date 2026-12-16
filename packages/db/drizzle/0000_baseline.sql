CREATE TYPE "public"."api_key_scope" AS ENUM('read', 'full');--> statement-breakpoint
CREATE TYPE "public"."orderStatus" AS ENUM('paid', 'refunded', 'partially_refunded', 'pending');--> statement-breakpoint
CREATE TYPE "public"."paymentProvider" AS ENUM('polar');--> statement-breakpoint
CREATE TYPE "public"."planInvitationGrantDuration" AS ENUM('one_month', 'one_year');--> statement-breakpoint
CREATE TYPE "public"."subscriptionStatus" AS ENUM('active', 'trialing', 'past_due', 'canceled', 'incomplete', 'paused');--> statement-breakpoint
CREATE TYPE "public"."webhookStatus" AS ENUM('pending', 'processed', 'failed', 'skipped');--> statement-breakpoint
CREATE TYPE "public"."notification_channel_type" AS ENUM('email', 'slack', 'discord', 'telegram', 'webhook');--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "account" (
	"id" text PRIMARY KEY NOT NULL,
	"accountId" text NOT NULL,
	"providerId" text NOT NULL,
	"userId" text NOT NULL,
	"accessToken" text,
	"refreshToken" text,
	"idToken" text,
	"accessTokenExpiresAt" timestamp,
	"refreshTokenExpiresAt" timestamp,
	"scope" text,
	"password" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expiresAt" timestamp NOT NULL,
	"token" text NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	"ipAddress" text,
	"userAgent" text,
	"userId" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"emailVerified" boolean DEFAULT false NOT NULL,
	"image" text,
	"timezone" text,
	"role" text DEFAULT 'user' NOT NULL,
	"banned" boolean DEFAULT false NOT NULL,
	"bannedReason" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expiresAt" timestamp NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "api_key" (
	"apiKeyId" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"name" text NOT NULL,
	"scope" "api_key_scope" DEFAULT 'full' NOT NULL,
	"keyPrefix" text NOT NULL,
	"hashedKey" text NOT NULL,
	"lastUsedAt" text,
	"expiresAt" text,
	"revokedAt" text,
	"removedAt" text,
	"createdAt" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "customer" (
	"customerId" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"provider" "paymentProvider" NOT NULL,
	"providerCustomerId" text NOT NULL,
	"createdAt" text NOT NULL,
	"updatedAt" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "order" (
	"orderId" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"subscriptionId" text,
	"provider" "paymentProvider" NOT NULL,
	"providerOrderId" text NOT NULL,
	"amountCents" integer DEFAULT 0 NOT NULL,
	"refundedAmountCents" integer DEFAULT 0 NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"status" "orderStatus" NOT NULL,
	"billingReason" text,
	"createdAt" text NOT NULL,
	"updatedAt" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "plan_invitation" (
	"planInvitationId" text PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"plan" text NOT NULL,
	"grantDuration" "planInvitationGrantDuration" NOT NULL,
	"label" text,
	"expiresAt" text NOT NULL,
	"revokedAt" text,
	"claimedAt" text,
	"claimedByUserId" text,
	"createdByUserId" text,
	"createdAt" text NOT NULL,
	CONSTRAINT "plan_invitation_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "subscription" (
	"subscriptionId" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"plan" text NOT NULL,
	"status" "subscriptionStatus" NOT NULL,
	"provider" "paymentProvider" NOT NULL,
	"providerSubscriptionId" text NOT NULL,
	"currentPeriodStart" text,
	"currentPeriodEnd" text,
	"cancelAtPeriodEnd" boolean DEFAULT false NOT NULL,
	"trialEndsAt" text,
	"createdAt" text NOT NULL,
	"updatedAt" text NOT NULL,
	CONSTRAINT "subscription_providerSubscriptionId_unique" UNIQUE("providerSubscriptionId")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "webhook_event" (
	"webhookEventId" text PRIMARY KEY NOT NULL,
	"provider" "paymentProvider" NOT NULL,
	"eventId" text NOT NULL,
	"eventType" text NOT NULL,
	"payload" jsonb NOT NULL,
	"headers" jsonb NOT NULL,
	"status" "webhookStatus" DEFAULT 'pending' NOT NULL,
	"processedAt" text,
	"retryCount" integer DEFAULT 0 NOT NULL,
	"error" text,
	"createdAt" text NOT NULL,
	"updatedAt" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "channel_email_recipient" (
	"recipientId" text PRIMARY KEY NOT NULL,
	"channelId" text NOT NULL,
	"userId" text NOT NULL,
	"email" text NOT NULL,
	"tokenHash" text,
	"tokenExpiresAt" text,
	"confirmedAt" text,
	"createdAt" text NOT NULL,
	CONSTRAINT "channel_email_recipient_tokenHash_unique" UNIQUE("tokenHash")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "notification_channel" (
	"channelId" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"type" "notification_channel_type" NOT NULL,
	"name" text NOT NULL,
	"config" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"createdAt" text NOT NULL,
	"updatedAt" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "account_preference" (
	"userId" text PRIMARY KEY NOT NULL,
	"setupChecklistDismissedAt" text,
	"locale" text,
	"guideLauncher" boolean DEFAULT true NOT NULL,
	"guidesCompleted" text[] DEFAULT '{}' NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "support_request" (
	"supportRequestId" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"category" text NOT NULL,
	"message" text NOT NULL,
	"planId" text NOT NULL,
	"isPriority" boolean DEFAULT false NOT NULL,
	"deliveredAt" text,
	"createdAt" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "visitor_day" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"day" text NOT NULL,
	"country" text DEFAULT '' NOT NULL,
	"source" text DEFAULT '' NOT NULL,
	"medium" text DEFAULT '' NOT NULL,
	"campaign" text DEFAULT '' NOT NULL,
	"content" text DEFAULT '' NOT NULL,
	"visits" integer DEFAULT 0 NOT NULL,
	"pageviews" integer DEFAULT 0 NOT NULL,
	"clicks" integer DEFAULT 0 NOT NULL,
	"clickVisits" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "visitor_session" (
	"sessionId" text PRIMARY KEY NOT NULL,
	"startedAt" text NOT NULL,
	"day" text NOT NULL,
	"country" text DEFAULT '' NOT NULL,
	"source" text DEFAULT '' NOT NULL,
	"medium" text DEFAULT '' NOT NULL,
	"campaign" text DEFAULT '' NOT NULL,
	"content" text DEFAULT '' NOT NULL,
	"referrer" text DEFAULT '' NOT NULL,
	"landingPath" text NOT NULL,
	"clickedAt" text
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "account" ADD CONSTRAINT "account_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "session" ADD CONSTRAINT "session_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "api_key" ADD CONSTRAINT "api_key_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "customer" ADD CONSTRAINT "customer_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "order" ADD CONSTRAINT "order_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "plan_invitation" ADD CONSTRAINT "plan_invitation_claimedByUserId_user_id_fk" FOREIGN KEY ("claimedByUserId") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "plan_invitation" ADD CONSTRAINT "plan_invitation_createdByUserId_user_id_fk" FOREIGN KEY ("createdByUserId") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "subscription" ADD CONSTRAINT "subscription_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "channel_email_recipient" ADD CONSTRAINT "channel_email_recipient_channelId_notification_channel_channelId_fk" FOREIGN KEY ("channelId") REFERENCES "public"."notification_channel"("channelId") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "channel_email_recipient" ADD CONSTRAINT "channel_email_recipient_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "notification_channel" ADD CONSTRAINT "notification_channel_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "account_preference" ADD CONSTRAINT "account_preference_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "support_request" ADD CONSTRAINT "support_request_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "api_key_hashed_key_uq" ON "api_key" USING btree ("hashedKey");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "api_key_user_idx" ON "api_key" USING btree ("userId");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "customer_user_provider_uq" ON "customer" USING btree ("userId","provider");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "customer_provider_customer_uq" ON "customer" USING btree ("provider","providerCustomerId");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "order_user_idx" ON "order" USING btree ("userId");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "order_provider_order_uq" ON "order" USING btree ("provider","providerOrderId");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "order_created_idx" ON "order" USING btree ("createdAt");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "plan_invitation_claimed_by_idx" ON "plan_invitation" USING btree ("claimedByUserId");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "plan_invitation_created_at_idx" ON "plan_invitation" USING btree ("createdAt");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "subscription_user_idx" ON "subscription" USING btree ("userId");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "subscription_status_idx" ON "subscription" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "subscription_one_active_per_user_uq" ON "subscription" USING btree ("userId") WHERE "status" IN ('active','trialing','past_due');--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "webhook_event_provider_event_uq" ON "webhook_event" USING btree ("provider","eventId");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "webhook_event_status_idx" ON "webhook_event" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "webhook_event_created_idx" ON "webhook_event" USING btree ("createdAt");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "channel_email_recipient_channel_email_uq" ON "channel_email_recipient" USING btree ("channelId","email");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "channel_email_recipient_user_idx" ON "channel_email_recipient" USING btree ("userId");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "notification_channel_user_idx" ON "notification_channel" USING btree ("userId");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "support_request_user_idx" ON "support_request" USING btree ("userId");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "support_request_created_idx" ON "support_request" USING btree ("createdAt");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "visitor_day_key" ON "visitor_day" USING btree ("kind","day","country","source","medium","campaign","content");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "visitor_day_read_idx" ON "visitor_day" USING btree ("kind","day","country","source","visits","pageviews","clicks","clickVisits");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "visitor_session_started_idx" ON "visitor_session" USING btree ("startedAt");
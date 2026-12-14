CREATE SCHEMA IF NOT EXISTS "jvc";
--> statement-breakpoint
CREATE TYPE "jvc"."event_action" AS ENUM('created', 'nights_added', 'edited', 'status_changed', 'note_added', 'exported', 'deleted', 'night_status_changed', 'settings_changed', 'staff_changed');--> statement-breakpoint
CREATE TYPE "jvc"."event_actor" AS ENUM('player', 'staff', 'system');--> statement-breakpoint
CREATE TYPE "jvc"."night_id" AS ENUM('tue', 'fri');--> statement-breakpoint
CREATE TYPE "jvc"."night_status" AS ENUM('open', 'paused');--> statement-breakpoint
CREATE TYPE "jvc"."request_source" AS ENUM('ad', 'link', 'staff');--> statement-breakpoint
CREATE TYPE "jvc"."request_status" AS ENUM('new', 'contacted', 'played', 'opted_out');--> statement-breakpoint
CREATE TYPE "jvc"."staff_role" AS ENUM('admin', 'staff');--> statement-breakpoint
CREATE TABLE "jvc"."events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid,
	"actor" "jvc"."event_actor" NOT NULL,
	"staff_id" uuid,
	"action" "jvc"."event_action" NOT NULL,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "jvc"."idempotency_keys" (
	"key" text PRIMARY KEY NOT NULL,
	"response" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "jvc"."nights" (
	"id" "jvc"."night_id" PRIMARY KEY NOT NULL,
	"label" text NOT NULL,
	"kickoff" time NOT NULL,
	"price_aed" integer NOT NULL,
	"status" "jvc"."night_status" DEFAULT 'open' NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "jvc"."rate_limits" (
	"key" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"hits" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "rate_limits_key_window_start_pk" PRIMARY KEY("key","window_start")
);
--> statement-breakpoint
CREATE TABLE "jvc"."receipts" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"request_id" uuid NOT NULL,
	"pick" text NOT NULL,
	"can_edit" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "receipts_pick" CHECK ("jvc"."receipts"."pick" in ('tue', 'fri', 'both'))
);
--> statement-breakpoint
CREATE TABLE "jvc"."requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"full_name" text NOT NULL,
	"phone_e164" text NOT NULL,
	"wants_tue" boolean DEFAULT false NOT NULL,
	"wants_fri" boolean DEFAULT false NOT NULL,
	"status" "jvc"."request_status" DEFAULT 'new' NOT NULL,
	"notes" text,
	"source" "jvc"."request_source" NOT NULL,
	"utm_source" text,
	"utm_campaign" text,
	"utm_content" text,
	"notice_version" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "requests_phone_e164_unique" UNIQUE("phone_e164"),
	CONSTRAINT "requests_one_night" CHECK ("jvc"."requests"."wants_tue" or "jvc"."requests"."wants_fri"),
	CONSTRAINT "requests_name_length" CHECK (char_length("jvc"."requests"."full_name") between 1 and 60),
	CONSTRAINT "requests_notes_length" CHECK ("jvc"."requests"."notes" is null or char_length("jvc"."requests"."notes") <= 1000),
	CONSTRAINT "requests_phone_format" CHECK ("jvc"."requests"."phone_e164" ~ '^\+[1-9][0-9]{7,14}$')
);
--> statement-breakpoint
CREATE TABLE "jvc"."settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"community_url" text,
	"notice_version" text NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "settings_single_row" CHECK ("jvc"."settings"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "jvc"."staff" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"auth_user_id" text,
	"email" text NOT NULL,
	"display_name" text NOT NULL,
	"role" "jvc"."staff_role" DEFAULT 'staff' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_auth_user_id_unique" UNIQUE("auth_user_id"),
	CONSTRAINT "staff_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "jvc"."staff_sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"staff_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "jvc"."events" ADD CONSTRAINT "events_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "jvc"."requests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jvc"."events" ADD CONSTRAINT "events_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "jvc"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jvc"."nights" ADD CONSTRAINT "nights_updated_by_staff_id_fk" FOREIGN KEY ("updated_by") REFERENCES "jvc"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jvc"."receipts" ADD CONSTRAINT "receipts_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "jvc"."requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jvc"."requests" ADD CONSTRAINT "requests_created_by_staff_id_fk" FOREIGN KEY ("created_by") REFERENCES "jvc"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jvc"."settings" ADD CONSTRAINT "settings_updated_by_staff_id_fk" FOREIGN KEY ("updated_by") REFERENCES "jvc"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jvc"."staff_sessions" ADD CONSTRAINT "staff_sessions_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "jvc"."staff"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "events_request_idx" ON "jvc"."events" USING btree ("request_id","created_at");--> statement-breakpoint
CREATE INDEX "events_created_idx" ON "jvc"."events" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idempotency_created_idx" ON "jvc"."idempotency_keys" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "receipts_created_idx" ON "jvc"."receipts" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "requests_created_idx" ON "jvc"."requests" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "requests_status_idx" ON "jvc"."requests" USING btree ("status");--> statement-breakpoint
CREATE INDEX "requests_updated_idx" ON "jvc"."requests" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "staff_sessions_staff_idx" ON "jvc"."staff_sessions" USING btree ("staff_id");--> statement-breakpoint
CREATE INDEX "staff_sessions_expires_idx" ON "jvc"."staff_sessions" USING btree ("expires_at");
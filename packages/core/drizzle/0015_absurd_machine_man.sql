ALTER TABLE "libraries" ADD COLUMN "plan_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "libraries" ADD COLUMN "plan_hour" smallint DEFAULT 7 NOT NULL;--> statement-breakpoint
ALTER TABLE "libraries" ADD COLUMN "plan_timezone" text DEFAULT 'UTC' NOT NULL;--> statement-breakpoint
ALTER TABLE "libraries" ADD COLUMN "plan_email" text;
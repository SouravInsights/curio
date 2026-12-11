ALTER TABLE "reading_lists" ADD COLUMN "visibility" text DEFAULT 'private' NOT NULL;--> statement-breakpoint
UPDATE "reading_lists" SET "visibility" = 'public' WHERE "published" = true;--> statement-breakpoint
ALTER TABLE "reading_lists" ADD COLUMN "share_token" text;--> statement-breakpoint
ALTER TABLE "reading_lists" ADD CONSTRAINT "reading_lists_share_token_unique" UNIQUE("share_token");--> statement-breakpoint
ALTER TABLE "reading_lists" ADD CONSTRAINT "reading_lists_visibility_check" CHECK ("reading_lists"."visibility" in ('private','public'));
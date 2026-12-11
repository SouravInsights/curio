DROP INDEX "reading_lists_published_idx";--> statement-breakpoint
CREATE INDEX "reading_lists_public_idx" ON "reading_lists" USING btree ("visibility","published_at" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "reading_lists" DROP COLUMN "published";
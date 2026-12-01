ALTER TABLE "documents" ADD COLUMN "visibility" text DEFAULT 'library' NOT NULL;--> statement-breakpoint
CREATE INDEX "documents_library_visibility_idx" ON "documents" USING btree ("library_id","visibility","added_at" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_visibility_check" CHECK ("documents"."visibility" in ('library','agent'));
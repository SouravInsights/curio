ALTER TABLE "annotations" ADD COLUMN "anchor_key" text GENERATED ALWAYS AS (lower(regexp_replace(btrim(btrim(quote), '.,;:!?'), '[[:space:]]+', ' ', 'g'))) STORED;--> statement-breakpoint
ALTER TABLE "libraries" ADD COLUMN "share_highlights" boolean DEFAULT true NOT NULL;--> statement-breakpoint
CREATE INDEX "annotations_anchor_idx" ON "annotations" USING btree ("anchor_key");--> statement-breakpoint
CREATE INDEX "documents_external_idx" ON "documents" USING btree ("external_id");
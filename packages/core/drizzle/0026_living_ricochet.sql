CREATE TABLE "book_sections" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "book_sections_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"document_id" bigint NOT NULL,
	"idx" smallint NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"start_line" integer DEFAULT 0 NOT NULL,
	"end_line" integer DEFAULT 0 NOT NULL,
	"word_count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "book_sections_document_idx_unique" UNIQUE("document_id","idx")
);
--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "converter_version" text;--> statement-breakpoint
ALTER TABLE "book_sections" ADD CONSTRAINT "book_sections_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;
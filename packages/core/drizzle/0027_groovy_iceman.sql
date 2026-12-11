CREATE TABLE "book_covers" (
	"document_id" bigint PRIMARY KEY NOT NULL,
	"media_type" text NOT NULL,
	"data" "bytea" NOT NULL
);
--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "publisher" text;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "published_year" smallint;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "language" text;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "isbn" text;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "has_cover" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "book_covers" ADD CONSTRAINT "book_covers_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;
CREATE TABLE "list_recipients" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "list_recipients_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"list_id" bigint NOT NULL,
	"user_id" text NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "list_recipients_pair_unique" UNIQUE("list_id","user_id"),
	CONSTRAINT "list_recipients_state_check" CHECK ("list_recipients"."state" in ('pending','accepted','dismissed'))
);
--> statement-breakpoint
ALTER TABLE "list_recipients" ADD CONSTRAINT "list_recipients_list_id_reading_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."reading_lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "list_recipients" ADD CONSTRAINT "list_recipients_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "list_recipients_user_idx" ON "list_recipients" USING btree ("user_id","state","created_at" DESC NULLS LAST);
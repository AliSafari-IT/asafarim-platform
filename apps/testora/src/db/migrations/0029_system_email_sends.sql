CREATE TABLE "system_email_sends" (
	"kind" text NOT NULL,
	"recipient" text NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "system_email_sends_kind_recipient_pk" PRIMARY KEY("kind","recipient")
);

CREATE TABLE "auth_logout_events" (
	"jti" text PRIMARY KEY NOT NULL,
	"sub" text,
	"sid" text,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "auth_logout_events_sid_idx" ON "auth_logout_events" USING btree ("sid");--> statement-breakpoint
CREATE INDEX "auth_logout_events_sub_idx" ON "auth_logout_events" USING btree ("sub");
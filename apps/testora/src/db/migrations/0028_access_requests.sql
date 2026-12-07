CREATE TABLE "access_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"iss" text NOT NULL,
	"sub" text NOT NULL,
	"role" text NOT NULL,
	"label" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_by_grant_id" uuid,
	"grant_id" uuid,
	CONSTRAINT "access_requests_role_check" CHECK ("access_requests"."role" IN ('tester')),
	CONSTRAINT "access_requests_status_check" CHECK ("access_requests"."status" IN ('open', 'approved', 'denied', 'withdrawn'))
);
--> statement-breakpoint
ALTER TABLE "access_grants" DROP CONSTRAINT "access_grants_via_check";--> statement-breakpoint
CREATE UNIQUE INDEX "access_requests_open_unique" ON "access_requests" USING btree ("iss","sub","role") WHERE "access_requests"."status" = 'open';--> statement-breakpoint
CREATE INDEX "access_requests_status_idx" ON "access_requests" USING btree ("status","created_at");--> statement-breakpoint
ALTER TABLE "access_grants" ADD CONSTRAINT "access_grants_via_check" CHECK ("access_grants"."via" IN ('bootstrap', 'invite', 'request'));
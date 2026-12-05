CREATE TABLE "access_audit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event" text NOT NULL,
	"grant_id" uuid,
	"link_id" uuid,
	"actor_grant_id" uuid,
	"code" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "access_grants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"iss" text NOT NULL,
	"sub" text NOT NULL,
	"role" text NOT NULL,
	"granted_by_grant_id" uuid,
	"via" text NOT NULL,
	"label" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_by_grant_id" uuid,
	"revoke_reason" text,
	CONSTRAINT "access_grants_role_check" CHECK ("access_grants"."role" IN ('tester', 'admin', 'superadmin')),
	CONSTRAINT "access_grants_via_check" CHECK ("access_grants"."via" IN ('bootstrap', 'invite'))
);
--> statement-breakpoint
CREATE TABLE "access_invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"role" text NOT NULL,
	"code_hash" "bytea" NOT NULL,
	"label" text NOT NULL,
	"created_by_grant_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"redeemed_grant_id" uuid,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "access_invites_role_check" CHECK ("access_invites"."role" IN ('tester', 'admin', 'superadmin'))
);
--> statement-breakpoint
CREATE TABLE "bootstrap_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code_hash" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "legacy_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"iss" text NOT NULL,
	"sub" text NOT NULL,
	"legacy_platform_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_by_grant_id" uuid
);
--> statement-breakpoint
CREATE TABLE "link_challenges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"state_hash" "bytea" NOT NULL,
	"code_verifier" text NOT NULL,
	"iss" text NOT NULL,
	"sub" text NOT NULL,
	"sid_hash" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "access_audit_at_idx" ON "access_audit" USING btree ("at");--> statement-breakpoint
CREATE UNIQUE INDEX "access_grants_active_unique" ON "access_grants" USING btree ("iss","sub","role") WHERE "access_grants"."revoked_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "access_invites_code_hash_unique" ON "access_invites" USING btree ("code_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "bootstrap_codes_code_hash_unique" ON "bootstrap_codes" USING btree ("code_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "legacy_links_subject_active_unique" ON "legacy_links" USING btree ("iss","sub") WHERE "legacy_links"."revoked_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "legacy_links_legacy_active_unique" ON "legacy_links" USING btree ("legacy_platform_id") WHERE "legacy_links"."revoked_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "link_challenges_state_hash_unique" ON "link_challenges" USING btree ("state_hash");--> statement-breakpoint
CREATE FUNCTION "access_audit_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	RAISE EXCEPTION 'access_audit is append-only';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "access_audit_no_update_delete" BEFORE UPDATE OR DELETE ON "access_audit" FOR EACH ROW EXECUTE FUNCTION "access_audit_append_only"();

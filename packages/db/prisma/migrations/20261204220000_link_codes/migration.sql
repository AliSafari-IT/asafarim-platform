-- P3b (asafarim-os#339): one-time account-link codes (Hub → Testora). Additive only.
CREATE TABLE "link_codes" (
    "id" TEXT NOT NULL,
    "code_hash" BYTEA NOT NULL,
    "client_id" TEXT NOT NULL,
    "code_challenge" TEXT NOT NULL,
    "platform_user_id" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "link_codes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "link_codes_code_hash_key" ON "link_codes"("code_hash");
CREATE INDEX "link_codes_expires_at_idx" ON "link_codes"("expires_at");

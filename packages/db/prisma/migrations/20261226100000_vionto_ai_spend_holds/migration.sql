-- Open reservations against Vionto's monthly AI budget. Additive only.
CREATE TABLE "ViontoAiSpendHold" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "amountMicros" BIGINT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ViontoAiSpendHold_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ViontoAiSpendHold_createdAt_idx" ON "ViontoAiSpendHold"("createdAt");

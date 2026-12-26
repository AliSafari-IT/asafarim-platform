-- ResuMatch's own accounts (RESUMATCH_AUTH_MODE=app-auth). Additive: with the
-- setting off nothing reads the new column or tables, and an older release
-- keeps working on this schema.

-- AlterTable
ALTER TABLE "workspaces" ADD COLUMN     "accountId" UUID,
ALTER COLUMN "platformUserId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "ai_budget_holds" (
    "id" UUID NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "amountMicros" BIGINT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_budget_holds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "app_settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedBy" UUID NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "app_settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "pending_object_deletions" (
    "storageKey" TEXT NOT NULL,
    "workspaceId" TEXT,
    "triedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pending_object_deletions_pkey" PRIMARY KEY ("storageKey")
);

-- CreateIndex
CREATE INDEX "pending_object_deletions_workspaceId_idx" ON "pending_object_deletions"("workspaceId");

-- CreateIndex
CREATE INDEX "ai_budget_holds_workspaceId_idx" ON "ai_budget_holds"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "workspaces_accountId_key" ON "workspaces"("accountId");

-- AddForeignKey
ALTER TABLE "ai_budget_holds" ADD CONSTRAINT "ai_budget_holds_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pending_object_deletions" ADD CONSTRAINT "pending_object_deletions_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE SET NULL ON UPDATE CASCADE;

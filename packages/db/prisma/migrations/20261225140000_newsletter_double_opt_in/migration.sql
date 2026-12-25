-- Newsletter double opt-in. Additive only: existing subscribers keep a null
-- "confirmedAt" because they never confirmed their address.
ALTER TABLE "NewsletterSubscriber"
ADD COLUMN "confirmedAt" TIMESTAMP(3),
ADD COLUMN "confirmTokenHash" TEXT,
ADD COLUMN "confirmSentAt" TIMESTAMP(3),
ADD COLUMN "confirmExpiresAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "NewsletterSubscriber_confirmTokenHash_key" ON "NewsletterSubscriber"("confirmTokenHash");

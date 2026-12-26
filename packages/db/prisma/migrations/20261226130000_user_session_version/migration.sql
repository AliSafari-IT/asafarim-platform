-- Lets a password change end the user's other sessions. Additive only: every
-- existing session counts as version 0 and stays valid.
ALTER TABLE "User" ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0;

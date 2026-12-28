-- When the current scan started, so a scan cut off by a restart can be told
-- apart from one that is still running. Additive: an older release ignores it.
ALTER TABLE "candidate_documents" ADD COLUMN     "scanStartedAt" TIMESTAMP(3);

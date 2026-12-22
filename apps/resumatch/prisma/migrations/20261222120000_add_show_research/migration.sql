-- Whether a tailored CV shows its publications and research activities.
-- Nullable: null shows them, and existing CVs have none to show.
ALTER TABLE "tailored_resumes" ADD COLUMN "showResearch" BOOLEAN;

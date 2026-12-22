import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Alert, PageHeader } from "@asafarim/ui";
import { ClassicTemplate } from "../../../../components/tailoring/templates/Classic";
import { getJobmatchDb } from "../../../../lib/db/client";
import { getTranslator } from "../../../../lib/i18n-server";
import { parseTailoredResumeContent } from "../../../../lib/tailoring/ai/schema";
import { savedCvFit } from "../../../../lib/tailoring/fit/savedCv";
import { parseStoredTailoringContext } from "../../../../lib/tailoring/context";
import { computeQuality } from "../../../../lib/tailoring/quality";
import { LANGUAGE_LABELS, isOutputLanguage } from "../../../../lib/tailoring/language";
import { LanguageBadge } from "../../../components/app/LanguageBadge";
import { getCurrentWorkspace } from "../../../../lib/workspace";
import { cvShowsPhoto, photoSrc } from "../../../../lib/profile/photo";
import { getProfilePhoto } from "../../../../lib/profile/photoStore";
import { applyResearchVisibility } from "../../../../lib/profile/research";
import { PhotoToggle } from "./PhotoToggle";
import { ResearchToggle } from "./ResearchToggle";
import { SkillsLayoutPicker } from "./SkillsLayoutPicker";
import { reviewHandEditedParagraph } from "../../../../lib/tailoring/ai/skillsParagraph/advice";
import { candidateProfileSchema } from "../../../../lib/profile/contract";
import { SkillsPendingProvider } from "../../../../components/tailoring/SkillsPending";
import { effectiveSkillsLayout, profileSkillCategories, resolveSkillsDisplay } from "../../../../lib/tailoring/skillsLayout";
import { FooterDate } from "../../../components/app/FooterMeta";
import { SavedCvFit } from "./SavedCvFit";
import { DownloadMenu } from "./DownloadMenu";
import { CvAppearance } from "./CvAppearance";
import { QualityChecklist } from "./QualityChecklist";
import { SaveApplicationButton } from "./SaveApplicationButton";
import { SendApplicationEntry } from "../../../../components/applicationEmail/SendApplicationEntry";
import { describePdfStatus } from "../../../../lib/documentPdfs/describe";
import { getPdfStatus } from "../../../../lib/documentPdfs/service";

/** The tab title doubles as the browser's default PDF file name, so it
 *  names the candidate and the employer rather than the site (as the
 *  cover-letter preview does). */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { t } = await getTranslator();
  const { id } = await params;
  const workspace = await getCurrentWorkspace();
  const row = workspace
    ? await getJobmatchDb().tailoredResume.findFirst({
        where: { id, workspaceId: workspace.id },
        select: { content: true, targetJob: { select: { employer: true } } },
      })
    : null;
  if (!row) return { title: t("resumatch.preview.metaTitle") };
  const fullName = parseTailoredResumeContent(row.content).fullName;
  const parts = [fullName, "CV", row.targetJob.employer].filter(Boolean);
  return { title: { absolute: parts.join(" – ") } };
}
export const dynamic = "force-dynamic";

export default async function TailoredResumePreviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ coverLetterId?: string; coverLetterFailed?: string; rememberFailed?: string }>;
}) {
  const { id } = await params;
  const { coverLetterId: coverLetterIdFromQuery, coverLetterFailed, rememberFailed } = await searchParams;
  const workspace = await getCurrentWorkspace();
  if (!workspace) notFound();

  const { t } = await getTranslator();
  const db = getJobmatchDb();
  // Scoped to the workspace so an id from the URL cannot reach another
  // candidate's tailored resume.
  const row = await db.tailoredResume.findFirst({
    where: { id, workspaceId: workspace.id },
    select: {
      content: true,
      degraded: true,
      outputLanguage: true,
      showPhoto: true,
      showResearch: true,
      skillsLayout: true,
      skillsParagraph: true,
      skillsParagraphEditedAt: true,
      createdAt: true,
      tailoringContext: true,
      profileVersionId: true,
      profileVersion: { select: { content: true } },
      targetJobId: true,
      targetJob: { select: { title: true, employer: true } },
      // The persisted pairing (see schema's CoverLetter.tailoredResumeId
      // comment) — read this instead of relying only on the query param,
      // so "View cover letter" still shows up on a later visit, not just
      // right after generation.
      coverLetter: { select: { id: true, outputLanguage: true } },
    },
  });
  if (!row) notFound();

  const coverLetterId = row.coverLetter?.id ?? coverLetterIdFromQuery ?? null;

  // The photo is joined in here, at render time, from its own row — never
  // from the CV's content, which the AI wrote.
  const profilePhoto = await getProfilePhoto(workspace.id);
  const showPhoto = cvShowsPhoto(profilePhoto, row.showPhoto);

  const content = parseTailoredResumeContent(row.content);
  const hasResearch = content.publications.length + content.research.length > 0;
  const showResearch = row.showResearch !== false;

  // #973: this CV's own job fit assessment, as recorded by its run and
  // scored as of the CV's save time; never a provider call, never a
  // substitute number (lib/tailoring/fit/savedCv.ts).
  const [fit, confirmedProfile] = await Promise.all([
    savedCvFit({
      workspaceId: workspace.id,
      profileVersionId: row.profileVersionId,
      targetJobId: row.targetJobId,
      createdAt: row.createdAt,
      context: parseStoredTailoringContext(row.tailoringContext),
    }),
    db.candidateProfile.findUnique({ where: { workspaceId: workspace.id }, select: { confirmedVersionId: true } }),
  ]);
  const fitAnalyzeHref = fit.kind === "none" && fit.reason === "unavailable" ? null : `/tailor?from=${id}#tailor-flow`;
  const quality = computeQuality(content, row.outputLanguage);

  // One resolution for the preview and the printed PDF; the DOCX route
  // resolves the same way (lib/tailoring/skillsLayout.ts).
  const skillsInput = {
    skills: content.skills,
    layout: row.skillsLayout,
    paragraph: row.skillsParagraph,
    categoryOf: profileSkillCategories(row.profileVersion.content),
  };
  const skillsDisplay = resolveSkillsDisplay(skillsInput);
  // A hand-edited paragraph keeps the candidate's words; the AI check's
  // rules only point at sentences worth a second look (no AI call).
  const handEdited = Boolean(row.skillsParagraphEditedAt && row.skillsParagraph?.trim());
  const skillsAdvice = handEdited
    ? reviewHandEditedParagraph({
        paragraph: row.skillsParagraph ?? "",
        skills: content.skills,
        outputLanguage: row.outputLanguage,
        // Advice only: a version that no longer parses still gets the
        // skill-list rules, just not the profile-backed claim rules.
        profileContent: candidateProfileSchema.safeParse(row.profileVersion.content).data ?? null,
      })
    : [];

  // What "CV appearance" says while it is closed.
  const photoSummary = !profilePhoto
    ? "resumatch.preview.appearance.noPhoto"
    : showPhoto
      ? "resumatch.preview.appearance.photoShown"
      : "resumatch.preview.appearance.photoHidden";
  const appearanceSummary = [
    t(photoSummary),
    skillsDisplay ? t(`resumatch.preview.skillsLayout.${effectiveSkillsLayout(skillsInput)}`) : null,
    hasResearch ? t(showResearch ? "resumatch.research.toggle.shown" : "resumatch.research.toggle.hidden") : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const jobLabel = [row.targetJob.title, row.targetJob.employer].filter(Boolean).join(" · ");

  // "Send application" once the CV and its letter both have PDFs; otherwise
  // what is missing, with the action that fixes it.
  const [pdfStatus, application] = await Promise.all([
    row.coverLetter ? getPdfStatus(workspace.id, id) : Promise.resolve(null),
    db.application.findFirst({
      where: { workspaceId: workspace.id, tailoredResumeId: id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { id: true },
    }),
  ]);

  return (
    // The provider links the skills picker, the CV's Skills section and the
    // download buttons while a skills paragraph is being written.
    <SkillsPendingProvider>
      {/* Everything outside the CV <article> is screen-only: the print/PDF
          output is the CV alone (app/resumatch.css, @media print). */}
      <div className="rm-screen-only">
      <PageHeader
        kicker={t("resumatch.preview.kicker")}
        title={t("resumatch.preview.title")}
        description={jobLabel ? t("resumatch.preview.description", { job: jobLabel }) : undefined}
      />

      {row.outputLanguage && isOutputLanguage(row.outputLanguage) ? (
        <p className="rx-lang-note">
          <span className="rx-pill rx-pill--lang">{LANGUAGE_LABELS[row.outputLanguage]}</span>
          {t("resumatch.preview.langNote", { language: t(`resumatch.lang.${row.outputLanguage}`) })}
        </p>
      ) : null}

      {row.degraded ? (
        <Alert tone="warning">
          {t("resumatch.preview.degraded")}
        </Alert>
      ) : null}

      {rememberFailed === "1" ? <Alert tone="warning">{t("resumatch.feedback.promotionFailed")}</Alert> : null}
      {coverLetterFailed === "1" && !coverLetterId ? (
        <Alert tone="warning">{t("resumatch.preview.coverLetterFailed")}</Alert>
      ) : null}

      {/* The action area, in the order a candidate works through it: where
          this CV stands, the main actions (review and edit, then download or
          send), the supporting links, then the CV's appearance settings,
          folded away. Left-aligned to the CV's own column. */}
      <section className="rm-preview-actions" aria-label={t("resumatch.preview.actionsLabel")} data-testid="cv-actions">
        <SaveApplicationButton
          targetJobId={row.targetJobId}
          tailoredResumeId={id}
          hasCoverLetter={Boolean(row.coverLetter)}
          savedApplicationId={application?.id ?? null}
        />

        <div className="rm-preview-actions__main" data-testid="cv-actions-main">
          <div className="rm-preview-actions__group">
            {/* Back to this CV's review, filled in as it was saved, with no
                AI call; saving updates this CV (lib/tailoring/editSaved.ts). */}
            <Link href={`/tailor?edit=${id}#tailor-flow`} className="ui-btn ui-btn--ghost" data-testid="edit-saved">
              {t("resumatch.preview.edit")}
            </Link>
            <DownloadMenu id={id} />
          </div>
          {row.coverLetter ? (
            <SendApplicationEntry
              tailoredResumeId={id}
              applicationId={application?.id ?? null}
              hasCoverLetter
              pdfs={pdfStatus ? describePdfStatus(pdfStatus) : null}
              layout="toolbar"
            />
          ) : null}
        </div>

        <div className="rm-preview-actions__secondary">
          {coverLetterId ? (
            <Link href={`/cover-letter/${coverLetterId}/preview`} className="rm-preview-link" data-testid="view-cover-letter">
              {t("resumatch.preview.viewCoverLetter")}
              <LanguageBadge language={row.coverLetter?.outputLanguage} coverLetter />
            </Link>
          ) : (
            <span className="rm-preview-actions__hint">
              {t("resumatch.preview.noCoverLetter")}{" "}
              <Link href={`/tailor?from=${id}&letter=1#tailor-flow`} className="rm-preview-link">
                {t("resumatch.preview.addCoverLetter")}
              </Link>
            </span>
          )}
          {/* Back to the tailoring step on the same job, with this CV's
              choices filled in; the regenerated CV is saved as a new one. */}
          <Link href={`/tailor?from=${id}#tailor-flow`} className="rm-preview-link" data-testid="edit-regenerate">
            {t("resumatch.preview.regenerate")}
          </Link>
        </div>

        <CvAppearance summary={appearanceSummary} forceOpen={skillsAdvice.length > 0 && effectiveSkillsLayout(skillsInput) === "paragraph"}>
          <PhotoToggle id={id} hasPhoto={profilePhoto !== null} initialShown={showPhoto} />
          {hasResearch ? <ResearchToggle id={id} initialShown={showResearch} /> : null}
          {skillsDisplay ? (
            <SkillsLayoutPicker
              id={id}
              layout={effectiveSkillsLayout(skillsInput)}
              paragraph={row.skillsParagraph}
              edited={handEdited}
              advice={skillsAdvice}
            />
          ) : null}
        </CvAppearance>
      </section>

      <SavedCvFit fit={fit} analyzeHref={fitAnalyzeHref} profileChanged={confirmedProfile?.confirmedVersionId !== row.profileVersionId} />
      <QualityChecklist quality={quality} />
      </div>

      <ClassicTemplate
        content={applyResearchVisibility(content, row.showResearch)}
        language={row.outputLanguage}
        photo={profilePhoto && showPhoto ? { src: photoSrc(profilePhoto.contentHash), shape: profilePhoto.shape } : null}
        skills={skillsDisplay}
      />
      {/* The site footer's last line names this CV's date. */}
      <FooterDate date={row.createdAt.toISOString()} />
    </SkillsPendingProvider>
  );
}

import type { Metadata } from "next";
import { Alert, PageHeader } from "@asafarim/ui";
import { canRetryScan, explainReasonCode, isInProgress, isInterrupted } from "../../lib/documents/pipeline";
import { getJobmatchDb } from "../../lib/db/client";
import { getTranslator } from "../../lib/i18n-server";
import { listDocuments } from "../../lib/documents/service";
import { getJourneyCounts } from "../../lib/journey";
import { emptyProfile } from "../../lib/profile/contract";
import { ERASURE_SLA_DAYS } from "../../lib/profile/dataRights";
import { getLatestVersion, listVersions } from "../../lib/profile/versions";
import { getCurrentWorkspace, getSessionAccountInfo } from "../../lib/workspace";
import { JourneyTracker } from "../components/app/JourneyTracker";
import { PageHero } from "../components/app/PageHero";
import { ShowcaseNotice } from "../components/ShowcaseNotice";
import { DataRightsPanel } from "./DataRightsPanel";
import { ContactPreferencesPanel } from "./ContactPreferencesPanel";
import { getContactPreferences } from "../../lib/contactPreferences/store";
import { WritingPreferencesPanel } from "./WritingPreferencesPanel";
import { getWritingPreferences } from "../../lib/writingPreferences/store";
import { NextStepTrack, ProfileCompleteness, VersionTimeline } from "./ProfileInsights";
import { ProfileWorkbench } from "./ProfileWorkbench";
import { UploadPanel } from "./UploadPanel";
import { PhotoPanel } from "./PhotoPanel";
import { describePhoto, getProfilePhoto } from "../../lib/profile/photoStore";
import { getAccountAvatarSource } from "../../lib/profile/accountAvatarSource";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator();
  return { title: t("resumatch.profile.metaTitle") };
}
export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const { t } = await getTranslator();
  const workspace = await getCurrentWorkspace();
  if (!workspace) {
    return (
      <>
        <PageHeader kicker={t("resumatch.profile.kicker")} title={t("resumatch.profile.inactiveTitle")} />
        <Alert tone="warning">
          <strong>{t("resumatch.inactive.strong")}</strong> {t("resumatch.inactive.body")}
        </Alert>
      </>
    );
  }

  const [documents, latest, versions, journey, jobsCount, photo, accountAvatar, contactPreferences, writingPreferences] = await Promise.all([
    listDocuments(workspace.id),
    getLatestVersion(workspace.id),
    listVersions(workspace.id),
    getJourneyCounts(workspace.id),
    getJobmatchDb().targetJob.count({ where: { workspaceId: workspace.id } }),
    getProfilePhoto(workspace.id),
    getAccountAvatarSource(),
    getContactPreferences(workspace.id),
    getWritingPreferences(workspace.id),
  ]);

  const confirmed = versions.find((version) => version.isConfirmed) ?? null;

  // A brand-new profile is prefilled from the platform account so a
  // candidate with no CV yet isn't asked to retype their own name and
  // email. Only applied before the first save: once a version exists, its
  // content — including a field the candidate deliberately cleared — is
  // what's shown, never silently overwritten by the account record.
  let initialContent = latest?.content ?? emptyProfile();
  if (!latest) {
    const account = await getSessionAccountInfo();
    initialContent = {
      ...initialContent,
      fullName: initialContent.fullName ?? account.fullName,
      email: initialContent.email ?? account.email,
    };
  }

  return (
    <div className="rx">
      <PageHero
        kicker={t("resumatch.profile.kicker")}
        title={t("resumatch.profile.hero.title")}
        accent={t("resumatch.profile.hero.accent")}
        lead={t("resumatch.profile.hero.lead")}
        aside={<JourneyTracker counts={journey} current="profile" />}
      />

      <ShowcaseNotice />

      <div className="rx-duo">
        <ProfileCompleteness content={initialContent} />
        {confirmed ? (
          <NextStepTrack />
        ) : (
          <section className="rx-panel rx-panel--warm" aria-labelledby="rx-unconfirmed-title">
            <h2 id="rx-unconfirmed-title" className="rx-panel__title">
              {t("resumatch.profile.unconfirmed.title")}
            </h2>
            <p className="rx-panel__sub">
              {t("resumatch.profile.unconfirmed.body")} <strong>{t("resumatch.wb.saveConfirm")}</strong>.
            </p>
          </section>
        )}
      </div>

      <UploadPanel
        documents={documents.map((document) => ({
          id: document.id,
          originalFilename: document.originalFilename,
          byteSize: document.byteSize,
          status: document.status,
          reasonCode: document.reasonCode,
          explanation: document.reasonCode ? explainReasonCode(document.reasonCode) : null,
          canRetryScan: canRetryScan(document.status, document.reasonCode),
          interrupted: isInterrupted(document, new Date()),
          inProgress: isInProgress(document.status),
          uploadedAt: document.uploadedAt.toISOString(),
          retainUntil: document.retainUntil?.toISOString() ?? null,
        }))}
      />

      <PhotoPanel
        initialPhoto={photo ? describePhoto(photo) : null}
        hasAccountAvatar={accountAvatar !== null}
        renderedAt={Date.now()}
      />

      <section>
        {/* Keyed by version id so a newly extracted profile REPLACES the
            form after router.refresh(). Without the key, the client
            component keeps its initial useState value and a candidate can
            confirm an empty profile moments after uploading a CV — the one
            outcome this whole screen exists to prevent. */}
        <ProfileWorkbench
          key={latest?.id ?? "empty"}
          initialContent={initialContent}
          initialConfidence={latest?.confidence ?? {}}
          versionId={latest?.id ?? null}
          versionNumber={latest?.versionNumber ?? null}
          isConfirmed={latest?.isConfirmed ?? false}
          hasDocument={documents.length > 0}
        />
      </section>

      {versions.length > 0 ? <VersionTimeline versions={versions} /> : null}

      <ContactPreferencesPanel initial={contactPreferences} />
      <WritingPreferencesPanel initial={writingPreferences} />

      <DataRightsPanel
        erasureSlaDays={ERASURE_SLA_DAYS}
        hasData={contactPreferences !== null || writingPreferences !== null || photo !== null || documents.length > 0 || versions.length > 0 || jobsCount > 0 || journey.tailoredCount > 0}
        holdings={{
          documents: documents.length,
          versions: versions.length,
          jobs: jobsCount,
          tailored: journey.tailoredCount,
        }}
      />
    </div>
  );
}

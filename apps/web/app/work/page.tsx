import type { Metadata } from "next";
import { caseStudies } from "../../content/case-studies";
import { getTranslator } from "../../lib/locale";
import { CaseStudyList, Flagship, OpportunityCta, Page, PageHead, TextLink } from "../_portfolio/parts";
import s from "../_portfolio/portfolio.module.css";
import { pageMetadata } from "../../lib/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "Projects",
  description:
    "Engineering case studies by Ali Safari: RFFM, Testora, ASafariM OS, ImmoStory AI, ASafariM DevTools and IGS-Pharma.",
  path: "/work",
});

export default async function WorkPage() {
  const t = await getTranslator();
  const [flagship, ...others] = caseStudies;
  return (
    <Page>
      <PageHead title={t("web.portfolio.projects.heading")} lede={t("web.portfolio.projects.workIntro")} />
      <div className={`${s.section} ${s.single}`}>
        <h2 className="u-visually-hidden">{t("web.nav.projects")}</h2>
        {flagship ? <Flagship item={flagship} t={t} /> : null}
        <CaseStudyList items={others} t={t} />
        <TextLink href="/studio/projects">{t("web.portfolio.projects.directory")}</TextLink>
      </div>
      <OpportunityCta t={t} />
    </Page>
  );
}

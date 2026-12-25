import type { Metadata } from "next";
import { caseStudies } from "../../content/case-studies";
import { getTranslator } from "../../lib/locale";
import { CaseStudyList, Page, PageHead, TextLink } from "../_portfolio/parts";
import s from "../_portfolio/portfolio.module.css";

export const metadata: Metadata = {
  title: "Projects",
  description:
    "Engineering case studies by Ali Safari: RFFM, Testora, ASafariM OS, ImmoStory AI, ASafariM DevTools and IGS-Pharma.",
  alternates: { canonical: "/work" },
};

export default async function WorkPage() {
  const t = await getTranslator();
  return (
    <Page>
      <PageHead title={t("web.portfolio.projects.heading")} lede={t("web.portfolio.projects.intro")} />
      <div className={`${s.section} ${s.single}`}>
        <h2 className="u-visually-hidden">{t("web.nav.projects")}</h2>
        <CaseStudyList items={caseStudies} describe={(c) => t(c.descKey)} linkLabel={t("web.portfolio.projects.caseStudy")} />
        <TextLink href="/studio">{t("web.portfolio.projects.link")} (ASafariM Digital)</TextLink>
      </div>
    </Page>
  );
}

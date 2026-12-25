import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { careerProfiles, getCareerProfile } from "../../../content/career";
import { getCaseStudy } from "../../../content/case-studies";
import { getTranslator } from "../../../lib/locale";
import { pick } from "../../../lib/pick";
import { competencies, experience, publications } from "../../../content/profile";
import { CaseStudyList, ExperienceList, Page, PageHead, PublicationList, Section, Tags } from "../../_portfolio/parts";
import s from "../../_portfolio/portfolio.module.css";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return careerProfiles.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const profile = getCareerProfile((await params).slug);
  if (!profile) return {};
  return {
    title: profile.title,
    description: profile.summary,
    alternates: { canonical: `/career/${profile.slug}` },
  };
}

export default async function CareerProfilePage({ params }: Props) {
  const profile = getCareerProfile((await params).slug);
  if (!profile) notFound();
  const t = await getTranslator();

  return (
    <Page lang="en">
      <PageHead title={profile.title} lede={profile.summary}>
        <div className={s.actions}>
          <a href={`/cv?profile=${profile.slug}`} className={s.primary}>View the matching CV</a>
          <a href="/contact" className={s.secondary}>Discuss an opportunity</a>
        </div>
      </PageHead>

      <Section id="competencies" title="Relevant competencies">
        <ul className={s.rows}>
          {pick(competencies, profile.competencies).map((c) => (
            <li key={c.id} className={`${s.row} ${s.single}`}>
              <h3 className={s.rowTitle}>{c.title}</h3>
              <Tags items={c.skills} />
            </li>
          ))}
        </ul>
      </Section>
      <Section id="experience" title="Relevant experience">
        <ExperienceList items={pick(experience, profile.experience)} detailed />
      </Section>
      <Section id="projects" title="Projects">
        <CaseStudyList
          items={profile.caseStudies.map((slug) => getCaseStudy(slug)!)}
          describe={(c) => t(c.descKey)}
          linkLabel={t("web.portfolio.projects.caseStudy")}
        />
      </Section>
      {profile.publications.length ? (
        <Section id="publications" title="Publications">
          <PublicationList items={pick(publications, profile.publications)} />
        </Section>
      ) : null}
    </Page>
  );
}

import type { Metadata } from "next";
import { getPlatformLinks } from "@asafarim/ui";
import { careerProfiles, type CareerProfile } from "../content/career";
import { caseStudies } from "../content/case-studies";
import { achievements, experience, person, publications } from "../content/profile";
import { site } from "../content/site";
import { getTranslator } from "../lib/locale";
import { profilePageJsonLd } from "../lib/structured-data";
import { Hydrograph } from "./_portfolio/Hydrograph";
import { JsonLd } from "./_portfolio/JsonLd";
import { CaseStudyList, ExperienceList, Page, PublicationList, Section, TextLink } from "./_portfolio/parts";
import s from "./_portfolio/portfolio.module.css";

export const metadata: Metadata = {
  title: { absolute: site.title },
  description: site.description,
  alternates: { canonical: "/" },
};

const AREAS = ["research", "software", "ai", "quality"] as const;

const CAREER_LABEL: Record<CareerProfile["slug"], string> = {
  "research-data-it": "web.portfolio.career.research",
  "software-engineering": "web.portfolio.career.software",
  "ai-engineering": "web.portfolio.career.ai",
};

export default async function HomePage() {
  const t = await getTranslator();

  return (
    <Page>
      <JsonLd data={profilePageJsonLd(getPlatformLinks().web)} />

      <section className={s.hero}>
        <div>
          <p className={s.name}>{person.name}</p>
          <p className={s.role}>{t("web.portfolio.hero.role")}</p>
          <h1>{t("web.portfolio.hero.title")}</h1>
          <p className={s.lede}>{t("web.portfolio.hero.summary")}</p>
          <div className={s.actions}>
            <a href="/cv" className={s.primary}>{t("web.portfolio.hero.cv")}</a>
            <a href="/work" className={s.secondary}>{t("web.portfolio.hero.work")}</a>
          </div>
          <p className={s.availability}>{t("web.portfolio.hero.availability")}</p>
        </div>
        <Hydrograph
          labels={{
            alt: t("web.portfolio.figure.alt"),
            caption: t("web.portfolio.figure.caption"),
            rain: t("web.portfolio.figure.rain"),
            observed: t("web.portfolio.figure.observed"),
            simulated: t("web.portfolio.figure.simulated"),
          }}
        />
      </section>

      <section className={s.facts} aria-label={t("web.portfolio.facts.label")}>
        <dl>
          {achievements.map((a) => (
            <div key={a.key}>
              <dt>{t(`web.portfolio.facts.${a.key}`)}</dt>
              <dd>{a.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <Section id="expertise" title={t("web.portfolio.expertise.heading")}>
        <ul className={s.areas}>
          {AREAS.map((area) => (
            <li key={area}>
              <h3>{t(`web.portfolio.expertise.${area}.title`)}</h3>
              <p>{t(`web.portfolio.expertise.${area}.body`)}</p>
            </li>
          ))}
        </ul>
        <TextLink href="/expertise">{t("web.portfolio.expertise.link")}</TextLink>
      </Section>

      <Section id="projects" title={t("web.portfolio.projects.heading")} intro={<p>{t("web.portfolio.projects.intro")}</p>}>
        <CaseStudyList items={caseStudies} describe={(c) => t(c.descKey)} linkLabel={t("web.portfolio.projects.caseStudy")} />
      </Section>

      <Section id="experience" title={t("web.portfolio.experience.heading")}>
        <ExperienceList items={experience} />
        <TextLink href="/experience">{t("web.portfolio.experience.link")}</TextLink>
      </Section>

      <div className={s.deep}>
        <div className={s.deepInner}>
          <section aria-labelledby="research">
            <h2 id="research">{t("web.portfolio.research.heading")}</h2>
            <p className={s.deepText}>{t("web.portfolio.research.body")}</p>
            <TextLink href="/research">{t("web.portfolio.research.link")}</TextLink>
          </section>
          <section aria-labelledby="publications">
            <h2 id="publications">{t("web.portfolio.publications.heading")}</h2>
            <PublicationList items={publications.slice(0, 3)} />
            <TextLink href="/publications">{t("web.portfolio.publications.link")}</TextLink>
          </section>
        </div>
      </div>

      <Section id="open-source" title={t("web.portfolio.openSource.heading")}>
        <p className={s.prose}>{t("web.portfolio.openSource.body")}</p>
        <div className={s.links}>
          <TextLink href="https://asafarim.be">{t("web.portfolio.openSource.demos")}</TextLink>
          <TextLink href={person.links.npm}>npm</TextLink>
          <TextLink href={person.links.github}>GitHub</TextLink>
        </div>
      </Section>

      <Section id="contact" title={t("web.portfolio.contact.heading")}>
        <p className={s.prose}>{t("web.portfolio.contact.body")}</p>
        <ul className={s.choices}>
          {careerProfiles.map((p) => (
            <li key={p.slug}>
              <a href={`/career/${p.slug}`}>
                {t(CAREER_LABEL[p.slug])} <span aria-hidden="true">→</span>
              </a>
            </li>
          ))}
        </ul>
        <div className={s.actions}>
          <a href="/contact" className={s.primary}>{t("web.portfolio.contact.cta")}</a>
          <a href={person.links.linkedin} className={s.secondary} target="_blank" rel="noreferrer">LinkedIn</a>
        </div>
      </Section>
    </Page>
  );
}

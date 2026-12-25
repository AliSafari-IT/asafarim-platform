import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { caseStudies, getCaseStudy } from "../../../content/case-studies";
import { Page, PageHead, Section, Tags, TextLink } from "../../_portfolio/parts";
import s from "../../_portfolio/portfolio.module.css";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return caseStudies.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const study = getCaseStudy((await params).slug);
  if (!study) return {};
  const url = `/work/${study.slug}`;
  const title = `${study.name} case study`;
  return {
    title,
    description: study.overview,
    alternates: { canonical: url },
    openGraph: { type: "article", url, title, description: study.overview },
    twitter: { card: "summary_large_image", title, description: study.overview },
  };
}

function Points({ items }: { items: string[] }) {
  return (
    <ul className={s.points}>
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

export default async function CaseStudyPage({ params }: Props) {
  const study = getCaseStudy((await params).slug);
  if (!study) notFound();

  return (
    <Page lang="en" dense>
      <PageHead title={study.name} lede={study.overview}>
        <dl className={s.meta}>
          <div>
            <dt>Demonstrates</dt>
            <dd>{study.demonstrates}</dd>
          </div>
          <div>
            <dt>Ownership</dt>
            <dd>{study.owner}</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>{study.status}</dd>
          </div>
        </dl>
        <div className={s.actions}>
          <a href={study.href} className={s.primary} target="_blank" rel="noreferrer">
            Visit {new URL(study.href).host}
          </a>
          {study.repository ? (
            <a href={study.repository} className={s.secondary} target="_blank" rel="noreferrer">
              View the source
            </a>
          ) : null}
        </div>
      </PageHead>

      <Section id="problem" title="The problem">
        <p className={s.prose}>{study.problem}</p>
      </Section>
      <Section id="role" title="My contribution">
        {study.ownership === "employer" ? (
          <p className={s.caseNote}>
            This product belongs to my employer. I describe only my own work, and leave out how the product is built
            internally.
          </p>
        ) : null}
        <Points items={study.role} />
      </Section>
      {study.architecture ? (
        <Section id="architecture" title="Architecture">
          <Points items={study.architecture} />
        </Section>
      ) : null}
      <Section id="challenges" title="Engineering challenges">
        <Points items={study.challenges} />
      </Section>
      <Section id="outcomes" title="Outcomes">
        <Points items={study.outcomes} />
      </Section>
      <Section id="technologies" title={study.ownership === "employer" ? "What I work with" : "Technologies"}>
        <Tags items={study.technologies} />
        <TextLink href="/work">All projects</TextLink>
      </Section>
    </Page>
  );
}

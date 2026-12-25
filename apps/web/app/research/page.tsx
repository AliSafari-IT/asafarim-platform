import type { Metadata } from "next";
import { publications, researchProjects, researchToSoftware } from "../../content/profile";
import { english } from "../../lib/locale";
import { OpportunityCta, Page, PageHead, TextLink } from "../_portfolio/parts";
import s from "../_portfolio/portfolio.module.css";
import { pageMetadata } from "../../lib/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "Research",
  description:
    "Research background of Ali Safari: distributed hydrological modelling with WetSpa, DMIP2, model calibration and uncertainty analysis, and the RFFM research software platform.",
  path: "/research",
});

export default function ResearchPage() {
  return (
    <Page lang="en">
      <PageHead
        title="Research & scientific computing"
        lede="One model runs through my career. I calibrated WetSpa during my PhD at Vrije Universiteit Brussel, improved its code at the Flanders Environment Agency, and now develop RFFM, the research platform that builds on it."
      />
      <div className={`${s.section} ${s.single}`}>
        <ol className={s.rows}>
          {researchProjects.map((project) => (
            <li key={project.id} id={project.id} className={`${s.row} ${s.single}`}>
              <h2 className={s.rowTitle}>{project.title}</h2>
              <p className={s.rowMeta}>{project.context}</p>
              <p className={s.rowText}>{project.body}</p>
              {project.publicationIds.length ? (
                <ul className={s.points}>
                  {publications
                    .filter((p) => project.publicationIds.includes(p.id))
                    .map((p) => (
                      <li key={p.id}>
                        <a href={`/publications#${p.id}`}>{p.title}</a>, <cite>{p.journal}</cite>, {p.year}
                      </li>
                    ))}
                </ul>
              ) : null}
              {project.href ? (
                <p className={s.rowText}>
                  <TextLink href={project.href}>{project.linkLabel}</TextLink>
                </p>
              ) : null}
            </li>
          ))}
        </ol>
        <section aria-labelledby="carry-over" className={s.sectionBody}>
          <h2 id="carry-over">From published method to working software</h2>
          <p className={s.prose}>
            These parts of my research are in use in RFFM today. The{" "}
            <a href="https://rffm.cloud/calibration" target="_blank" rel="noreferrer">calibration page on rffm.cloud</a>{" "}
            explains them, with references to the papers.
          </p>
          <dl className={s.decisions}>
            {researchToSoftware.map((pair) => (
              <div key={pair.research}>
                <dt>{pair.research}</dt>
                <dd>{pair.software}</dd>
              </div>
            ))}
          </dl>
          <div className={s.links}>
            <TextLink href="/publications">All publications</TextLink>
            <TextLink href="/work/rffm">RFFM case study</TextLink>
            <TextLink href="/career/research-data-it">Research data & scientific software profile</TextLink>
          </div>
        </section>
      </div>
      <OpportunityCta t={english} />
    </Page>
  );
}

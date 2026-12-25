import type { Metadata } from "next";
import { publications, researchProjects } from "../../content/profile";
import { Page, PageHead, TextLink } from "../_portfolio/parts";
import s from "../_portfolio/portfolio.module.css";

export const metadata: Metadata = {
  title: "Research",
  description:
    "Research background of Ali Safari: distributed hydrological modelling with WetSpa, DMIP2, model calibration and uncertainty analysis, and the RFFM research software platform.",
  alternates: { canonical: "/research" },
};

export default function ResearchPage() {
  return (
    <Page lang="en">
      <PageHead
        title="Research & scientific computing"
        lede="One model runs through my career. I calibrated WetSpa during my PhD at Vrije Universiteit Brussel, improved its code at the Flanders Environment Agency, and now build the software that puts it on the web."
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
          <h2 id="carry-over">What research brought to my engineering</h2>
          <p className={s.prose}>
            Calibration teaches you to test a model against data it has not seen. Uncertainty analysis teaches you to
            state how wrong you may be. I bring both habits to software: tests before claims, and results that can be
            reproduced by someone else.
          </p>
          <div className={s.links}>
            <TextLink href="/publications">All publications</TextLink>
            <TextLink href="/career/research-data-it">Research data & scientific software profile</TextLink>
          </div>
        </section>
      </div>
    </Page>
  );
}

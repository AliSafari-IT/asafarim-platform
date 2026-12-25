import type { Metadata } from "next";
import { competencies } from "../../content/profile";
import { Page, PageHead, Tags } from "../_portfolio/parts";
import s from "../_portfolio/portfolio.module.css";

export const metadata: Metadata = {
  title: "Expertise",
  description:
    "Technical and scientific competencies of Ali Safari: research computing, hydrological modelling, statistics, full-stack engineering, AI, software quality and DevOps.",
  alternates: { canonical: "/expertise" },
};

export default function ExpertisePage() {
  return (
    <Page lang="en">
      <PageHead title="Expertise" lede="What I work with, and where I have used it." />
      <div className={`${s.section} ${s.single}`}>
        <ul className={s.rows}>
          {competencies.map((c) => (
            <li key={c.id} id={c.id} className={`${s.row} ${s.single}`}>
              <h2 className={s.rowTitle}>{c.title}</h2>
              <p className={s.rowMeta}>{c.evidence}</p>
              <div style={{ marginTop: "0.6rem" }}>
                <Tags items={c.skills} />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Page>
  );
}

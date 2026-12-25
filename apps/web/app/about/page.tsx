import type { Metadata } from "next";
import { education, languages, person } from "../../content/profile";
import { Page, PageHead, Section, TextLink } from "../_portfolio/parts";
import s from "../_portfolio/portfolio.module.css";

export const metadata: Metadata = {
  title: "About",
  description:
    "How Ali Safari went from a PhD in Engineering Hydrology at VUB to research software, full-stack development and AI applications in Belgium.",
  alternates: { canonical: "/about" },
};

export default function AboutPage() {
  return (
    <Page lang="en" dense>
      <PageHead title="From river models to running software" lede={person.summary} />

      <Section id="story" title="How I got here">
        <p className={s.prose}>
          I trained as an engineer of natural resources in Tehran, then moved to hydrology at Vrije Universiteit
          Brussel. My doctoral research was about WetSpa, a distributed model that predicts how a river responds to
          rain. Most of that work was software: preparing radar and terrain data, calibrating the model, and working out
          how much its predictions could be trusted.
        </p>
        <p className={s.prose}>
          At the Flanders Environment Agency I worked on the FORTRAN code of that same model. I then retrained in
          applied information technology at Thomas More and spent three years at XiTechniX, building ASP.NET Core and
          React applications for scientific and business users.
        </p>
        <p className={s.prose}>
          Since January 2026 I have been an AI application developer at Probex Belgium, where I lead quality assurance
          for applications in production. Under the name ASafariM Digital I build my own software. One of those
          projects, RFFM, brings me back to the start: hydrological modelling, now in a browser.
        </p>
        <div className={s.links}>
          <TextLink href="/experience">Experience</TextLink>
          <TextLink href="/research">Research</TextLink>
          <TextLink href="/studio">ASafariM Digital</TextLink>
        </div>
      </Section>

      <Section id="education" title="Education">
        <ol className={s.rows}>
          {education.map((e) => (
            <li key={e.degree} className={s.row}>
              <span className={s.rowAside}>{e.year}</span>
              <div>
                <h3 className={s.rowTitle}>{e.degree}</h3>
                <p className={s.rowMeta}>{e.school}</p>
              </div>
            </li>
          ))}
        </ol>
      </Section>

      <Section id="languages" title="Languages">
        <p>{languages.map((l) => `${l.name} (${l.level.toLowerCase()})`).join(", ")}</p>
      </Section>
    </Page>
  );
}

import type { Metadata } from "next";
import { careerProfiles, getCareerProfile } from "../../content/career";
import { competencies, education, experience, languages, person, publications } from "../../content/profile";
import { site } from "../../content/site";
import { pick } from "../../lib/pick";
import { ExperienceList, PublicationList } from "../_portfolio/parts";
import { PrintButton } from "../_portfolio/PrintButton";
import s from "../_portfolio/portfolio.module.css";
import { pageMetadata } from "../../lib/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "CV",
  description:
    "Curriculum vitae of Ali Safari, PhD: experience, competencies, education and publications. Printable, with versions for research, software and AI roles.",
  path: "/cv",
});

type Props = { searchParams: Promise<{ profile?: string | string[] }> };

const bare = (url: string) => url.replace(/^https:\/\/(www\.)?/, "");

export default async function CvPage({ searchParams }: Props) {
  const { profile: requested } = await searchParams;
  const profile = getCareerProfile(typeof requested === "string" ? requested : undefined);
  // A tailored CV puts the relevant competencies first and still lists the rest.
  const first = pick(competencies, profile?.competencies ?? []);
  const ordered = [...first, ...competencies.filter((c) => !first.includes(c))];

  return (
    <div data-portfolio className={s.page} lang="en">
      <div className={s.cv}>
        <div className={s.cvBar}>
          <nav aria-label="CV versions">
            <ul className={s.cvProfiles}>
              <li>
                <a href="/cv" aria-current={profile ? undefined : "page"}>General</a>
              </li>
              {careerProfiles.map((p) => (
                <li key={p.slug}>
                  <a href={`/cv?profile=${p.slug}`} aria-current={p === profile ? "page" : undefined}>{p.title}</a>
                </li>
              ))}
            </ul>
          </nav>
          <PrintButton className={s.primary}>Print or save as PDF</PrintButton>
        </div>

        <header className={s.cvHead}>
          <h1>{person.name}</h1>
          <p className={s.role}>{profile?.headline ?? person.title}</p>
          <ul className={s.cvContact}>
            <li>{person.location}</li>
            <li><a href={`mailto:${site.contact.email}`}>{site.contact.email}</a></li>
            {Object.values(person.links).map((href) => (
              <li key={href}><a href={href}>{bare(href)}</a></li>
            ))}
          </ul>
        </header>

        <section aria-labelledby="summary">
          <h2 id="summary">Summary</h2>
          <p>{person.summary}</p>
          {profile ? <p style={{ marginTop: "0.6rem" }}>{profile.summary}</p> : null}
        </section>
        <section aria-labelledby="experience">
          <h2 id="experience">Experience</h2>
          <ExperienceList items={experience} detailed />
        </section>
        <section aria-labelledby="competencies">
          <h2 id="competencies">Competencies</h2>
          <dl className={s.cvSkills}>
            {ordered.map((c) => (
              <div key={c.id}>
                <dt>{c.title}</dt>
                <dd>{c.skills.join(", ")}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section aria-labelledby="education">
          <h2 id="education">Education</h2>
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
        </section>
        <section aria-labelledby="publications">
          <h2 id="publications">Publications</h2>
          <PublicationList items={publications} doi />
        </section>
        <section aria-labelledby="languages">
          <h2 id="languages">Languages</h2>
          <p>{languages.map((l) => `${l.name} (${l.level.toLowerCase()})`).join(", ")}</p>
        </section>
      </div>
    </div>
  );
}

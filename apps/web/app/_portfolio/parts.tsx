import type { ReactNode } from "react";
import type { CaseStudy } from "../../content/case-studies";
import { person, type Experience, type Publication } from "../../content/profile";
import s from "./portfolio.module.css";

/** Page wrapper: marks the page as portfolio for app/theme.css. */
export function Page({ children, lang, dense = false }: { children: ReactNode; lang?: string; dense?: boolean }) {
  return (
    <div data-portfolio className={dense ? `${s.page} ${s.dense}` : s.page} lang={lang}>
      {children}
    </div>
  );
}

export function PageHead({ title, lede, children }: { title: string; lede: string; children?: ReactNode }) {
  return (
    <header className={s.pageHead}>
      <h1>{title}</h1>
      <p className={s.lede}>{lede}</p>
      {children}
    </header>
  );
}

/** Heading on the left, content on the right; stacked on small screens. */
export function Section({ id, title, intro, children }: { id: string; title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <section className={s.section} aria-labelledby={id}>
      <div className={s.sectionHead}>
        <h2 id={id}>{title}</h2>
        {intro}
      </div>
      <div className={s.sectionBody}>{children}</div>
    </section>
  );
}

export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className={s.textLink}>
      {children}
    </a>
  );
}

export function Tags({ items }: { items: readonly string[] }) {
  return (
    <ul className={s.tags}>
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

export function ExperienceList({ items, detailed = false, level: Heading = "h3" }: { items: Experience[]; detailed?: boolean; level?: "h2" | "h3" }) {
  return (
    <ol className={s.rows}>
      {items.map((item) => (
        <li key={item.id} className={s.row}>
          <span className={s.rowAside}>{item.period}</span>
          <div>
            <Heading className={s.rowTitle}>{item.role}</Heading>
            <p className={s.rowMeta}>{item.organisation}</p>
            {detailed ? (
              <ul className={s.points}>
                {item.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function CaseStudyList({ items, describe, linkLabel }: { items: CaseStudy[]; describe: (item: CaseStudy) => string; linkLabel: string }) {
  return (
    <ul className={s.cases}>
      {items.map((item) => (
        <li key={item.slug}>
          <a href={`/work/${item.slug}`} className={s.case}>
            <span className={s.caseTopic} lang="en">{item.demonstrates}</span>
            <h3>{item.name}</h3>
            <p>{describe(item)}</p>
            <span className={s.caseFoot}>
              <span lang="en">{item.owner}</span>
              <span className={s.caseLink}>{linkLabel} →</span>
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}

function Authors({ publication }: { publication: Publication }) {
  return (
    <>
      {publication.authors.map((name, i) => (
        <span key={name}>
          {i > 0 ? ", " : ""}
          {name === person.publishedName ? <strong>{name}</strong> : name}
        </span>
      ))}
      {publication.etAl ? ` ${publication.etAl}` : ""}
    </>
  );
}

export function PublicationList({ items, detailed = false, doi = detailed, level: Heading = "h3" }: { items: Publication[]; detailed?: boolean; doi?: boolean; level?: "h2" | "h3" }) {
  return (
    <ol className={s.rows} lang="en">
      {items.map((p) => (
        <li key={p.id} id={p.id} className={s.row}>
          <span className={s.rowAside}>{p.year}</span>
          <div>
            <Heading className={s.paperTitle}>
              <a href={p.url} target="_blank" rel="noreferrer">{p.title}</a>
            </Heading>
            <p className={s.rowMeta}>
              <Authors publication={p} />. <cite>{p.journal}</cite>, {p.volume}
              {p.issue ? `(${p.issue})` : ""}
              {p.pages ? `, ${p.pages}` : ""}.
            </p>
            {detailed ? <p className={s.rowText}>{p.about}</p> : null}
            {doi && p.doi ? <p className={s.doi}>doi:{p.doi}</p> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

import Image from "next/image";
import type { ReactNode } from "react";
import type { CaseStudy, Screenshot } from "../../content/case-studies";
import type { Translate } from "../../lib/tools/labels";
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
    <ol className={s.rows} lang="en">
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

/** The WebP files are already sized for the web, so they skip the image optimizer. */
export function Shot({ shot, priority = false }: { shot: Screenshot; priority?: boolean }) {
  return <Image src={shot.src} alt={shot.alt} unoptimized loading={priority ? "eager" : "lazy"} className={s.shot} />;
}

function StageLine({ item, t }: { item: CaseStudy; t: Translate }) {
  return (
    <span className={s.stageLine}>
      <span className={`${s.stage} ${s[`stage_${item.stage}`]}`}>{t(`web.portfolio.stage.${item.stage}`)}</span>
      {t(`web.portfolio.owner.${item.ownership}`)}
    </span>
  );
}

/** The flagship project: large screenshot, more text. */
export function Flagship({ item, t }: { item: CaseStudy; t: Translate }) {
  return (
    <article className={s.flagship}>
      {item.screenshots[0] ? <Shot shot={item.screenshots[0]} /> : null}
      <div>
        <p className={s.caseTopic}>{t("web.portfolio.projects.flagship")}</p>
        <h3>{item.name}</h3>
        <p className={s.flagshipText}>{t("web.portfolio.projects.flagshipBody")}</p>
        <StageLine item={item} t={t} />
        <div className={s.actions}>
          <a href={`/work/${item.slug}`} className={s.primary}>
            {t("web.portfolio.projects.caseStudy")}
          </a>
          <a href={item.href} className={s.secondary} target="_blank" rel="noreferrer">
            {new URL(item.href).host}
          </a>
        </div>
      </div>
    </article>
  );
}

export function CaseStudyList({ items, t }: { items: CaseStudy[]; t: Translate }) {
  return (
    <ul className={s.cases}>
      {items.map((item) => (
        <li key={item.slug}>
          <a href={`/work/${item.slug}`} className={s.case}>
            {item.screenshots[0] ? (
              <Shot shot={{ ...item.screenshots[0], alt: "" }} />
            ) : item.ownership === "employer" ? (
              <span className={s.noShot}>{t("web.portfolio.projects.noScreenshot")}</span>
            ) : null}
            <h3>{item.name}</h3>
            <p>{t(item.descKey)}</p>
            <span className={s.caseFoot}>
              <StageLine item={item} t={t} />
              <span className={s.caseLink}>{t("web.portfolio.projects.caseStudy")} →</span>
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/** The closing section of every professional page. Studio pages keep their own. */
export function OpportunityCta({ t, children }: { t: Translate; children?: ReactNode }) {
  return (
    <section className={s.opportunity} aria-labelledby="contact">
      <h2 id="contact">{t("web.portfolio.contact.heading")}</h2>
      <p className={s.lede}>{t("web.portfolio.contact.body")}</p>
      {children}
      <div className={s.actions}>
        <a href="/cv" className={s.primary}>{t("web.portfolio.hero.cv")}</a>
        <a href="/contact" className={s.secondary}>{t("web.portfolio.contact.cta")}</a>
        <a href={person.links.linkedin} className={s.secondary} target="_blank" rel="noreferrer">LinkedIn</a>
      </div>
    </section>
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

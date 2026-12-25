import type { Metadata } from "next";
import { careerProfiles } from "../../content/career";
import { english } from "../../lib/locale";
import { OpportunityCta, Page, PageHead, TextLink } from "../_portfolio/parts";
import s from "../_portfolio/portfolio.module.css";
import { pageMetadata } from "../../lib/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "Career profiles",
  description:
    "Three professional profiles of Ali Safari: research data and scientific software, full-stack and platform engineering, and AI engineering and software quality.",
  path: "/career",
});

export default function CareerPage() {
  return (
    <Page lang="en">
      <PageHead title="Career profiles" lede="One career, seen from three kinds of employer. Each profile puts the relevant experience, projects and publications first." />
      <div className={`${s.section} ${s.single}`}>
        <ul className={s.choices}>
          {careerProfiles.map((p) => (
            <li key={p.slug}>
              <a href={`/career/${p.slug}`}>
                <span>
                  {p.title}
                  <small>{p.audience}</small>
                </span>
                <span aria-hidden="true">→</span>
              </a>
            </li>
          ))}
        </ul>
        <TextLink href="/cv">View the general CV</TextLink>
      </div>
      <OpportunityCta t={english} />
    </Page>
  );
}

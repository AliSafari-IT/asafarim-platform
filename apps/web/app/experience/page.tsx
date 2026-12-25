import type { Metadata } from "next";
import { experience } from "../../content/profile";
import { ExperienceList, Page, PageHead, TextLink } from "../_portfolio/parts";
import s from "../_portfolio/portfolio.module.css";

export const metadata: Metadata = {
  title: "Experience",
  description:
    "Professional experience of Ali Safari: AI application development at Probex Belgium, ASafariM Digital, XiTechniX, IRC Engineering and the Flanders Environment Agency.",
  alternates: { canonical: "/experience" },
};

export default function ExperiencePage() {
  return (
    <Page lang="en">
      <PageHead title="Professional experience" lede="Scientific software, full-stack applications and AI products, newest first." />
      <div className={`${s.section} ${s.single}`}>
        <ExperienceList items={experience} detailed level="h2" />
        <div className={s.links}>
          <TextLink href="/cv">View the full CV</TextLink>
          <TextLink href="/work">Selected projects</TextLink>
        </div>
      </div>
    </Page>
  );
}

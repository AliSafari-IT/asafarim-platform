import type { Metadata } from "next";
import { projectGroups } from "../../../content/projects";
import { HomeEffects } from "../../_home/HomeEffects";
import { studioFontVars } from "../../_studio/fonts";
import home from "../../_studio/home.module.css";
import { ProjectWall } from "../ProjectWall";
import { pageMetadata } from "../../../lib/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "Project directory",
  description:
    "Every ASafariM project in one directory: platform, products, experiments and open source, marked as production, beta or experimental.",
  path: "/studio/projects",
});

export default function ProjectDirectoryPage() {
  return (
    <div data-home-fullbleed className={`${home.home} ${studioFontVars}`}>
      <HomeEffects />
      <section className={home.section}>
        <div className={home.aboutGrid} style={{ marginBottom: "2rem" }}>
          <h1 className={`${home.display} ${home.h2}`}>Project directory</h1>
          <p className={`${home.lede} ${home.grotesk}`} style={{ alignSelf: "end" }}>
            Every project with the stack behind it, marked as production, beta or experimental. For the background to
            the main ones, read the <a href="/work">case studies</a>.
          </p>
        </div>
        <ProjectWall groups={projectGroups} />
      </section>
    </div>
  );
}

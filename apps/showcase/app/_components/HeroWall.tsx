import type { ShowcaseProject } from "../projects/data";
import { AppPlate } from "./AppPlate";
import styles from "./home.module.css";

/** The whole collection at a glance: one frame per piece, each a jump link to its card. */
export function HeroWall({ projects, label }: { projects: ShowcaseProject[]; label: string }) {
  return (
    <nav aria-label={label}>
      <ul className={styles.wall}>
        {projects.map((project) => (
          <li key={project.slug}>
            <a href={`#${project.slug}`} className={styles.wallFrame}>
              <AppPlate slug={project.slug} />
              <span className={styles.wallName}>{project.title.replace(/^ASafariM /, "")}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

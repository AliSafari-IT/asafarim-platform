import Link from "next/link";
import { StatusBadge } from "@asafarim/ui";
import { liveAddress, type ShowcaseProject } from "../projects/data";
import { AppPlate } from "./AppPlate";
import styles from "./gallery.module.css";

type Translate = (key: string, vars?: Record<string, string | number>) => string;

/**
 * Gallery piece with TWO destinations: the details page and, when the project
 * is actually deployed, the running app.
 *
 * Deliberately not the shared `ProjectCard` — that component wraps the whole
 * card in a single <a>, and an anchor may not contain another anchor. Rather
 * than nest links (invalid HTML, and a mess for keyboard and screen-reader
 * users) the card body is plain markup and the two links sit in a footer as
 * peers.
 */
export function ProjectGalleryCard({ project, t }: { project: ShowcaseProject; t: Translate }) {
  const detailsHref = `/projects/${project.slug}`;

  return (
    <article className={styles.card} id={project.slug}>
      <div className={styles.frame}>
        <AppPlate slug={project.slug} />
      </div>

      <div className={styles.body}>
        <div className={styles.meta}>
          <span className={styles.index}>№ {project.index}</span>
          <StatusBadge status={project.status} />
        </div>

        {/* The heading holds the details link, so the accessible name of the
            primary action is the project title rather than "Details".
            The ::after overlay makes the whole card clickable without nesting
            the live link inside it. */}
        <h3 className={styles.title}>
          <Link href={detailsHref} className={styles.titleLink}>
            {project.title}
          </Link>
        </h3>

        <p className={styles.summary}>{project.blurb}</p>
        <p className={styles.tags}>{project.tags.join(", ")}</p>
      </div>

      <footer className={styles.actions}>
        {project.externalUrl ? (
          <a href={project.externalUrl} className={styles.actionLive} target="_blank" rel="noreferrer">
            {liveAddress(project.externalUrl)} <span aria-hidden="true">↗</span>
            <span className={styles.srOnly}>, {t("showcase.card.opens", { title: project.title })}</span>
          </a>
        ) : (
          <span className={styles.actionDisabled}>{t("showcase.card.notDeployed")}</span>
        )}
        {/* Same destination as the title link, so it stays out of the tab order. */}
        <Link href={detailsHref} className={styles.actionDetails} tabIndex={-1} aria-hidden="true">
          {t("showcase.card.details")}
        </Link>
      </footer>
    </article>
  );
}

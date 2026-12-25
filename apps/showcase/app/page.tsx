import { ButtonLink, Hero } from "@asafarim/ui";
import { cookies } from "next/headers";
import {
  resolveLocaleFromCookie,
  getServerTranslator,
} from "@asafarim/shared-i18n/server";
import { HeroWall } from "./_components/HeroWall";
import { ProjectGalleryCard } from "./_components/ProjectGalleryCard";
import gallery from "./_components/gallery.module.css";
import styles from "./_components/home.module.css";
import showcaseDictionaries from "../lib/i18n-dictionaries";
import { getProjects, ROOMS } from "./projects/data";

export default async function ShowcaseHomePage() {
  const cookieStore = await cookies();
  const locale = resolveLocaleFromCookie(cookieStore.toString());
  const t = getServerTranslator(locale, showcaseDictionaries);
  const projects = getProjects((key) => t(key as any));
  const live = projects.filter((project) => project.externalUrl).length;

  return (
    <>
      <div className={styles.stage}>
        <Hero
          kicker={t("showcase.home.hero.kicker")}
          title={t("showcase.home.hero.title")}
          lede={t("showcase.home.hero.lede", { total: projects.length, live })}
          actions={
            <>
              <ButtonLink href={`#room-${ROOMS[0]}`}>
                {t("showcase.home.hero.ctaPrimary")}
              </ButtonLink>
              <ButtonLink href="/projects" variant="secondary">
                {t("showcase.home.hero.ctaSecondary")}
              </ButtonLink>
            </>
          }
        />
        <HeroWall projects={projects} label={t("showcase.home.wall.label")} />
      </div>

      {/* The gallery is the "walk the wall" view: one card per piece, each
          offering its write-up and, when it is deployed, the running app. The
          analysis (stacks, dependencies, architecture) lives on /projects. */}
      {ROOMS.map((room) => (
        <section
          key={room}
          id={`room-${room}`}
          className={styles.room}
          aria-labelledby={`room-${room}-title`}
        >
          <header className={styles.roomHead}>
            <h2 id={`room-${room}-title`}>{t(`showcase.room.${room}.title`)}</h2>
            <p>{t(`showcase.room.${room}.intro`)}</p>
          </header>
          <div className={gallery.grid}>
            {projects
              .filter((project) => project.room === room)
              .map((project) => (
                <ProjectGalleryCard key={project.slug} project={project} t={t} />
              ))}
          </div>
        </section>
      ))}
    </>
  );
}

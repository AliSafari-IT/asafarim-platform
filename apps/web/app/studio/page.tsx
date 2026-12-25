import type { Metadata } from "next";
import { person } from "../../content/profile";
import { site } from "../../content/site";
import { getTranslator } from "../../lib/locale";
import { hasListedTools } from "../../lib/tools/catalogue";
import { OWN_DOMAIN_APPS, PLATFORM_APPS, appHost } from "../../content/apps";
import { HomeEffects } from "../_home/HomeEffects";
import { AiBackdrop } from "../_home/AiBackdrop";
import {
  ArrowUpRight,
  Bot,
  Cpu,
  Github,
  Globe,
  LayoutDashboard,
  Mail,
  Package,
  Terminal,
} from "../_home/icons";
import styles from "../_studio/home.module.css";
import { studioFontVars } from "../_studio/fonts";
import { AppOrbit } from "../_studio/illustrations";
import { pageMetadata } from "../../lib/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "ASafariM Digital, the software studio",
  description: site.studio.description,
  path: "/studio",
});

const GITHUB = person.links.github;
const EMAIL = site.contact.email;

export default async function StudioPage() {
  const t = await getTranslator();
  const showTools = hasListedTools();

  return (
    <div
      data-home-fullbleed
      className={`${styles.home} ${studioFontVars}`}
    >
      <HomeEffects />

      {/* ── Hero ─────────────────────────────────────────────── */}
      <section id="top" className={styles.hero}>
        <AiBackdrop />
        <div className={styles.blob + " " + styles.blob1} data-parallax="0.15" />
        <div className={styles.blob + " " + styles.blob2} data-parallax="-0.1" />
        <div className={styles.blob + " " + styles.blob3} data-parallax="0.05" />

        <div className={styles.heroInner}>
          <div className={styles.heroLeft}>
            <h1 className={`${styles.display} ${styles.heroTitle}`}>
              <span data-reveal>ASafariM</span>
              <span data-reveal>
                <em className={styles.accentGrad}>Digital</em>
              </span>
            </h1>

            <p className={`${styles.lede} ${styles.grotesk}`} data-reveal>
              {t("web.home.hero.lede")}
            </p>

            <div className={styles.ctaRow} data-reveal>
              <a href="#apps" className={styles.btnPrimary}>
                {t("web.home.apps.kicker")}
              </a>
              <a href="/studio/services" className={styles.btnGhost}>
                {t("portal.nav.services")} <ArrowUpRight size={16} />
              </a>
            </div>
          </div>

          <AppOrbit inner={PLATFORM_APPS.length} outer={OWN_DOMAIN_APPS.length} />
        </div>
      </section>

      {/* ── Open source ──────────────────────────────────────── */}
      <section id="work" className={styles.section}>
        <div className={styles.aboutGrid} style={{ marginBottom: "3rem" }} data-reveal>
          <h2 className={`${styles.display} ${styles.h2}`}>
            {t("web.home.openSource.heading1")}<br />
            <span className={styles.strokeBlush}>{t("web.home.openSource.heading2")}</span>
          </h2>
          <p className={styles.prose} style={{ alignSelf: "end" }}>
            <span>
              {t("web.home.openSource.body")}
            </span>
          </p>
        </div>

        <div className={styles.workGrid}>
          <article className={`${styles.card} ${styles.span4} ${styles.tilt}`} data-reveal data-tilt>
            <Package size={36} className={styles.cardIcon} />
            <h3 className={styles.cardTitle}>{t("web.home.workCard.packages.title")}</h3>
            <p className={styles.cardText}>
              {t("web.home.workCard.packages.text")}
            </p>
            <span className={styles.cardTag}>
              {t("web.home.workCard.packages.tag")} <ArrowUpRight size={14} />
            </span>
          </article>
          <article className={`${styles.card} ${styles.span2} ${styles.tilt}`} data-reveal data-tilt>
            <Bot size={36} style={{ color: "var(--blush)" }} />
            <h3 className={styles.cardTitle}>{t("web.home.workCard.ai.title")}</h3>
            {showTools ? (
              <>
                <p className={styles.cardText}>{t("web.home.workCard.ai.toolsText")}</p>
                <a href="/tools" className={styles.cardTag} style={{ color: "var(--blush)" }}>
                  {t("web.home.workCard.ai.toolsLink")} <ArrowUpRight size={14} />
                </a>
              </>
            ) : (
              <>
                <p className={styles.cardText}>{t("web.home.workCard.ai.text")}</p>
                <span className={styles.cardTag} style={{ color: "var(--blush)" }}>
                  {t("web.home.workCard.ai.tag")} <Cpu size={14} />
                </span>
              </>
            )}
          </article>
          <article className={`${styles.card} ${styles.span2} ${styles.tilt}`} data-reveal data-tilt>
            <LayoutDashboard size={36} style={{ color: "var(--sky)" }} />
            <h3 className={styles.cardTitle}>{t("web.home.workCard.web.title")}</h3>
            <p className={styles.cardText}>
              {t("web.home.workCard.web.text")}
            </p>
          </article>
          <article className={`${styles.card} ${styles.span4} ${styles.tilt}`} data-reveal data-tilt>
            <Terminal size={36} style={{ color: "var(--ink)" }} />
            <h3 className={styles.cardTitle}>{t("web.home.workCard.automation.title")}</h3>
            <p className={styles.cardText}>
              {t("web.home.workCard.automation.text")}
            </p>
          </article>
        </div>

        <div className={styles.centerLink} data-reveal>
          <a href={GITHUB} target="_blank" rel="noreferrer" className={styles.btnGhost}>
            <Github size={16} /> {t("web.home.openSource.cta")}
          </a>
        </div>
      </section>

      {/* ── Apps ─────────────────────────────────────────────── */}
      <section id="apps" className={styles.section}>
        <div className={styles.aboutGrid} style={{ marginBottom: "3rem" }} data-reveal>
          <div>
            <span className={styles.kicker}>{t("web.home.apps.kicker")}</span>
            <h2 className={`${styles.display} ${styles.h2}`}>
              {t("web.home.apps.heading1")}
              <br />
              <span className={styles.strokeGrape}>{t("web.home.apps.heading2")}</span>
            </h2>
          </div>
            <p className={styles.prose}>
              <span>{t("web.home.apps.body")}</span>
            </p>
        </div>

        {[
          { label: t("web.home.apps.ownDomain"), apps: OWN_DOMAIN_APPS },
          { label: t("web.home.apps.platform"), apps: PLATFORM_APPS },
        ].map((group) => (
          <div key={group.label} className={styles.appsGroup}>
            <div className={styles.appsGroupHead} data-reveal>
              <h3 className={styles.appsGroupLabel}>
                {group.label} <span className={styles.appsGroupCount}>{group.apps.length}</span>
              </h3>
              <span className={styles.appsGroupRule} />
            </div>
            <ul className={styles.appsGrid}>
              {group.apps.map((app) => (
                <li key={app.key}>
                  <a
                    href={app.href}
                    target="_blank"
                    rel="noreferrer"
                    className={`${styles.siteCard} ${styles.appCard} ${styles.tilt}`}
                    data-reveal
                    data-tilt
                  >
                    <div className={styles.siteTop}>
                      <span className={styles.appHost}>
                        <span className={styles.liveDot} title={t("web.home.apps.live")} />
                        {appHost(app.href)}
                      </span>
                      <ArrowUpRight size={18} className={styles.siteArrow} />
                    </div>
                    <h4 className={styles.appName}>{app.name}</h4>
                    <p className={styles.siteDesc}>{t(`web.home.apps.${app.key}.desc`)}</p>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      {/* ── Sites ────────────────────────────────────────────── */}
      <section id="sites" className={styles.section}>
        <div
          style={{ display: "flex", alignItems: "center", gap: "1rem", marginBottom: "2.5rem" }}
          data-reveal
        >
          <span className={styles.kicker}>{t("web.home.sites.kicker")}</span>
          <span style={{ height: 1, flex: 1, background: "var(--line)" }} />
        </div>
        <div className={styles.sitesGrid}>
          {[
            {
              href: "https://asafarim.com",
              icon: <Globe size={30} className={styles.accent} />,
              name: t("web.home.sites.asafarimCom.name"),
              desc: t("web.home.sites.asafarimCom.desc"),
            },
            {
              href: "https://asafarim.be",
              icon: <Package size={30} className={styles.accentBlush} />,
              name: t("web.home.sites.asafarimBe.name"),
              desc: t("web.home.sites.asafarimBe.desc"),
            },
            {
              href: GITHUB,
              icon: <Github size={30} className={styles.accentSky} />,
              name: t("web.home.sites.github.name"),
              desc: t("web.home.sites.github.desc"),
            },
          ].map((s) => (
            <a
              key={s.name}
              href={s.href}
              target="_blank"
              rel="noreferrer"
              className={`${styles.siteCard} ${styles.tilt}`}
              data-reveal
              data-tilt
            >
              <div className={styles.siteTop}>
                {s.icon}
                <ArrowUpRight size={20} className={styles.siteArrow} />
              </div>
              <h3 className={styles.siteName}>{s.name}</h3>
              <p className={styles.siteDesc}>{s.desc}</p>
            </a>
          ))}
        </div>
      </section>

      {/* ── Contact CTA ──────────────────────────────────────── */}
      <section id="contact" className={styles.section}>
        <div className={styles.cta} data-reveal>
          <div className={styles.ctaDots} />
          <h2 className={styles.ctaTitle}>
            {t("web.home.contact.heading1")}
            <br />
            {t("web.home.contact.heading2")}
          </h2>
          <p className={styles.ctaText}>
            {t("web.home.contact.body")}
          </p>
          <div className={styles.ctaRow2}>
            <a href={`mailto:${EMAIL}`} className={styles.ctaBtnSolid}>
              <Mail size={16} /> {t("web.home.contact.emailCta")}
            </a>
            <a href={GITHUB} target="_blank" rel="noreferrer" className={styles.ctaBtnOutline}>
              <Github size={16} /> {t("web.home.contact.githubCta")}
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}

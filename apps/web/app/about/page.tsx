import type { Metadata } from "next";
import { site } from "../../content/site";
import { HOME_APPS } from "../../content/apps";
import { HomeEffects } from "../_home/HomeEffects";
import { ArrowUpRight, Github, Handshake } from "../_home/icons";
import home from "../page.module.css";
import { studioFontVars } from "../_studio/fonts";
import {
  GaugeGlyph,
  ReuseGlyph,
  RiverToCode,
  StackGlyph,
  UptimeGlyph,
} from "../_studio/illustrations";
import s from "../_studio/studio.module.css";

export const metadata: Metadata = {
  title: "About",
  description:
    "From river models to running software: how Ali Safari went from a PhD in engineering hydrology to building and operating full-stack and AI applications in Belgium.",
  alternates: { canonical: "/about" },
};

const PRINCIPLE_GLYPHS = [GaugeGlyph, UptimeGlyph, StackGlyph, ReuseGlyph];

/** Which chapter of the story a timeline entry belongs to. */
function phaseOf(time: string, title: string): { label: string; cls: string } {
  if (time === "Education" || /Thomas More/.test(title)) return { label: "Study", cls: s.phaseSky };
  if (/Research/.test(title)) return { label: "Research", cls: s.phaseSky };
  if (/ASafariM/.test(title)) return { label: "Build", cls: s.phaseBlush };
  return { label: "Engineer", cls: s.phaseGrape };
}

const TOOLBOX = [
  { layer: "Interface", tools: ["React", "Next.js", "TypeScript", "React Native"], cls: s.layerGrape },
  { layer: "API & auth", tools: ["Node.js", "Auth.js", "REST", ".NET"], cls: s.layerSky },
  { layer: "Data", tools: ["PostgreSQL", "Prisma", "Drizzle", "Python · R"], cls: s.layerBlush },
  { layer: "AI", tools: ["OpenAI", "Anthropic", "RAG", "Evals"], cls: s.layerGrape },
  { layer: "Run", tools: ["Docker", "Caddy", "GitHub Actions", "Linux VPS"], cls: s.layerInk },
];

export default function AboutPage() {
  return (
    <div data-home-fullbleed className={`${home.home} ${studioFontVars}`}>
      <HomeEffects />

      {/* ── Hero ─────────────────────────────────────────────── */}
      <section className={s.hero}>
        <div className={`${home.blob} ${home.blob1}`} />
        <div className={`${home.blob} ${home.blob3}`} />
        <div className={s.heroGrid}>
          <div>
            <span className={home.kicker}>About</span>
            <h1 className={`${home.display} ${s.heroTitle}`}>
              From river models
              <br />
              <span className={home.strokeGrape}>to running</span>
              <br />
              <em className={home.accentGrad}>software.</em>
            </h1>
            <p className={`${home.lede} ${home.grotesk}`}>
              I started out simulating how rain becomes river flow. Today I build and run the
              software around problems like that — data model to deployment, with AI where it
              genuinely removes work.
            </p>
            <div className={home.ctaRow}>
              <a href="/work" className={home.btnPrimary}>
                See what I build <ArrowUpRight size={16} />
              </a>
              <a href="/contact" className={home.btnGhost}>
                Work with me <Handshake size={16} />
              </a>
            </div>
          </div>
          <div className={s.heroArt}>
            <RiverToCode />
          </div>
        </div>
      </section>

      {/* ── Facts ────────────────────────────────────────────── */}
      <section className={s.facts}>
        {[
          { big: "PhD", small: "Engineering hydrology, VUB Brussels" },
          { big: String(HOME_APPS.length), small: "Live apps I build and run" },
          { big: "1", small: "Shared platform under all of them" },
          { big: "BE", small: site.contact.location },
        ].map((fact) => (
          <div key={fact.small} className={s.fact} data-reveal>
            <span className={`${home.display} ${s.factBig}`}>{fact.big}</span>
            <span className={s.factSmall}>{fact.small}</span>
          </div>
        ))}
      </section>

      {/* ── Journey ──────────────────────────────────────────── */}
      <section className={home.section}>
        <div className={home.aboutGrid}>
          <div data-reveal>
            <span className={home.kicker}>The journey</span>
            <h2 className={`${home.display} ${home.h2}`}>
              Same discipline,
              <br />
              <span className={home.strokeBlush}>new medium.</span>
            </h2>
          </div>
          <div className={home.prose} data-reveal>
            <p>{site.about.story[0].body}</p>
          </div>
        </div>

        <ol className={s.journey}>
          {site.timeline.map((step, i) => {
            const phase = phaseOf(step.time, step.title);
            return (
              <li key={step.title} className={s.milestone} style={{ ["--i" as string]: i }} data-reveal>
                <span className={`${s.milestoneDot} ${phase.cls}`} />
                <div className={s.milestoneCard}>
                  <div className={s.milestoneTop}>
                    <span className={`${s.phase} ${phase.cls}`}>{phase.label}</span>
                    <span className={s.milestoneTime}>{step.time}</span>
                  </div>
                  <h3 className={s.milestoneTitle}>{step.title}</h3>
                  {"meta" in step && step.meta ? <p className={s.milestoneMeta}>{step.meta}</p> : null}
                </div>
              </li>
            );
          })}
        </ol>

        <a href="https://rffm.cloud" target="_blank" rel="noreferrer" className={s.fullCircle} data-reveal>
          <span className={s.fullCircleKicker}>Full circle</span>
          <span className={s.fullCircleText}>
            <strong>RFFM</strong> puts the WetSpa river model from my research years on the web:
            scenarios, model runs and flood maps at <strong>rffm.cloud</strong>.
          </span>
          <ArrowUpRight size={20} />
        </a>
      </section>

      {/* ── Principles ───────────────────────────────────────── */}
      <section className={home.section}>
        <div data-reveal>
          <span className={home.kicker}>How I work</span>
          <h2 className={`${home.display} ${home.h2}`}>
            Four rules
            <br />
            <span className={home.strokeGrape}>I don&rsquo;t bend.</span>
          </h2>
        </div>
        <div className={s.principles}>
          {site.principles.map((p, i) => {
            const Glyph = PRINCIPLE_GLYPHS[i % PRINCIPLE_GLYPHS.length];
            return (
              <article key={p.title} className={`${home.card} ${home.tilt}`} data-reveal data-tilt>
                <Glyph />
                <h3 className={s.principleTitle}>{p.title}</h3>
                <p className={home.cardText}>{p.body}</p>
              </article>
            );
          })}
        </div>
      </section>

      {/* ── Toolbox ──────────────────────────────────────────── */}
      <section className={home.section}>
        <div className={home.aboutGrid}>
          <div data-reveal>
            <span className={home.kicker}>The toolbox</span>
            <h2 className={`${home.display} ${home.h2}`}>
              The whole stack,
              <br />
              <span className={home.strokeBlush}>one pair of hands.</span>
            </h2>
            <p className={`${home.lede} ${home.grotesk}`}>
              A request travels through every layer below. I own each of them, so nothing gets
              lost between hand-offs.
            </p>
          </div>
          <div className={s.toolbox} data-reveal>
            <span className={s.toolboxWire} aria-hidden="true">
              <span className={s.toolboxPacket} />
            </span>
            {TOOLBOX.map((row) => (
              <div key={row.layer} className={`${s.toolLayer} ${row.cls}`}>
                <span className={s.toolLayerName}>{row.layer}</span>
                <span className={s.toolChips}>
                  {row.tools.map((tool) => (
                    <span key={tool} className={s.toolChip}>
                      {tool}
                    </span>
                  ))}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA ──────────────────────────────────────────────── */}
      <section className={home.section}>
        <div className={home.cta} data-reveal>
          <div className={home.ctaDots} />
          <h2 className={home.ctaTitle}>
            Got a problem
            <br />
            worth modelling?
          </h2>
          <p className={home.ctaText}>{site.contact.availability}. {site.contact.responseTime}.</p>
          <div className={home.ctaRow2}>
            <a href="/contact" className={home.ctaBtnSolid}>
              <Handshake size={16} /> Start a conversation
            </a>
            <a href={site.contact.github} target="_blank" rel="noreferrer" className={home.ctaBtnOutline}>
              <Github size={16} /> Read the code
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}

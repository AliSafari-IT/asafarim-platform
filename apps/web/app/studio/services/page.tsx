import type { Metadata } from "next";
import { person } from "../../../content/profile";
import { capabilities, process } from "../../../content/work";
import { workByProblem } from "../../../content/evidence";
import { projectGroups } from "../../../content/projects";
import { engagement } from "../../../content/services";
import { HomeEffects } from "../../_home/HomeEffects";
import { ArrowUpRight, Github, Handshake } from "../../_home/icons";
import home from "../../_studio/home.module.css";
import { studioFontVars } from "../../_studio/fonts";
import { CapabilityGlyph, Pipeline } from "../../_studio/illustrations";
import s from "../../_studio/studio.module.css";
import { ProjectWall } from "./ProjectWall";

export const metadata: Metadata = {
  title: "Studio services and projects",
  description:
    "What ASafariM Digital builds and the live work that proves it: full-stack web apps, platform architecture, AI-assisted tools, test automation, scientific software and calm operations.",
  alternates: { canonical: "/studio/services" },
};

export default function StudioServicesPage() {
  return (
    <div data-home-fullbleed className={`${home.home} ${studioFontVars}`}>
      <HomeEffects />

      {/* ── Hero ─────────────────────────────────────────────── */}
      <section className={s.hero}>
        <div className={`${home.blob} ${home.blob1}`} />
        <div className={`${home.blob} ${home.blob2}`} />
        <div className={s.heroGrid}>
          <div>
            <span className={home.kicker}>Services &amp; projects</span>
            <h1 className={`${home.display} ${s.heroTitle}`}>
              What I build
              <br />
              <span className={home.strokeGrape}>&amp; the proof</span>
              <br />
              <em className={home.accentGrad}>it works.</em>
            </h1>
            <p className={`${home.lede} ${home.grotesk}`}>
              Every service below points at software you can open today. No mock-ups, no slide
              decks — an idea goes in, a running system comes out.
            </p>
            <div className={home.ctaRow}>
              <a href="#services" className={home.btnPrimary}>
                Services <ArrowUpRight size={16} />
              </a>
              <a href="#wall" className={home.btnGhost}>
                Projects <ArrowUpRight size={16} />
              </a>
            </div>
          </div>
          <div className={s.heroArt}>
            <Pipeline />
          </div>
        </div>
      </section>

      {/* ── Process ──────────────────────────────────────────── */}
      <section className={home.section}>
        <ol className={s.process}>
          {process.map((step, i) => (
            <li key={step.step} className={s.processStep} data-reveal>
              <span className={s.processNum}>{String(i + 1).padStart(2, "0")}</span>
              <span className={s.processName}>{step.step}</span>
              <h2 className={s.processTitle}>{step.title}</h2>
              <p className={home.cardText}>{step.body}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* ── Services, each with its proof ────────────────────── */}
      <section id="services" className={home.section}>
        <div className={home.aboutGrid} style={{ marginBottom: "2.5rem" }}>
          <div data-reveal>
            <span className={home.kicker}>Services</span>
            <h2 className={`${home.display} ${home.h2}`}>
              Eight things
              <br />
              <span className={home.strokeBlush}>I do well.</span>
            </h2>
          </div>
          <p className={`${home.lede} ${home.grotesk}`} style={{ alignSelf: "end" }} data-reveal>
            {engagement.points[0].body}
          </p>
        </div>
        <div className={s.capabilities}>
          {capabilities.map((cap) => (
            <article key={cap.id} id={cap.id} className={`${home.card} ${s.capability}`} data-reveal>
              <div className={s.capHead}>
                <CapabilityGlyph kind={cap.glyph} />
                <h3 className={s.capTitle}>{cap.title}</h3>
              </div>
              <p className={home.cardText}>{cap.body}</p>
              <p className={s.capStack}>{cap.stack}</p>
              <div className={s.proofs}>
                <span className={s.proofLabel}>Proof</span>
                {cap.proofs.map((proof) =>
                  proof.href ? (
                    <a key={proof.name} href={proof.href} target="_blank" rel="noreferrer" className={s.proof}>
                      {proof.name} <ArrowUpRight size={12} />
                    </a>
                  ) : (
                    <span key={proof.name} className={`${s.proof} ${s.proofQuiet}`}>
                      {proof.name}
                    </span>
                  )
                )}
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* ── Problems solved ──────────────────────────────────── */}
      <section className={home.section}>
        <div data-reveal style={{ marginBottom: "2.5rem" }}>
          <span className={home.kicker}>Case notes</span>
          <h2 className={`${home.display} ${home.h2}`}>
            Problem in,
            <br />
            <span className={home.strokeGrape}>result out.</span>
          </h2>
        </div>
        <div className={s.cases}>
          {workByProblem.map((c) => (
            <article key={c.problem} className={s.caseRow} data-reveal>
              <div className={s.caseCell}>
                <span className={`${s.caseTag} ${s.phaseBlush}`}>Problem</span>
                <p>{c.problem}</p>
              </div>
              <span className={s.caseArrow} aria-hidden="true" />
              <div className={s.caseCell}>
                <span className={`${s.caseTag} ${s.phaseSky}`}>Solution</span>
                <p>{c.solution}</p>
              </div>
              <span className={s.caseArrow} aria-hidden="true" />
              <div className={s.caseCell}>
                <span className={`${s.caseTag} ${s.phaseGrape}`}>Result</span>
                <p className={s.caseResult}>{c.result}</p>
                {c.link ? (
                  <a href={c.link} target="_blank" rel="noreferrer" className={s.proof}>
                    {c.linkLabel ?? "View"} <ArrowUpRight size={12} />
                  </a>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* ── Project wall ─────────────────────────────────────── */}
      <section id="wall" className={home.section}>
        <div className={home.aboutGrid} style={{ marginBottom: "2rem" }}>
          <div data-reveal>
            <span className={home.kicker}>Projects</span>
            <h2 className={`${home.display} ${home.h2}`}>
              The wall.
            </h2>
          </div>
          <p className={`${home.lede} ${home.grotesk}`} style={{ alignSelf: "end" }} data-reveal>
            Platform, products, experiments and open source — with the stack behind each one.
          </p>
        </div>
        <ProjectWall groups={projectGroups} />
      </section>

      {/* ── CTA ──────────────────────────────────────────────── */}
      <section className={home.section}>
        <div className={home.cta} data-reveal>
          <div className={home.ctaDots} />
          <h2 className={home.ctaTitle}>
            Your idea could be
            <br />
            the next card here.
          </h2>
          <p className={home.ctaText}>{engagement.points[2].body}</p>
          <div className={home.ctaRow2}>
            <a href="/contact" className={home.ctaBtnSolid}>
              <Handshake size={16} /> Discuss a project
            </a>
            <a href={person.links.github} target="_blank" rel="noreferrer" className={home.ctaBtnOutline}>
              <Github size={16} /> Browse the code
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}

/**
 * Animated SVG illustrations for the home, About and Work pages.
 *
 * Server components: the motion is CSS keyframes (and one SMIL
 * animateMotion) in illustrations.module.css, so nothing ships to the client.
 * Every illustration is decorative — aria-hidden, with the meaning carried by
 * the text next to it — and every animation stops under
 * prefers-reduced-motion.
 */
import s from "./illustrations.module.css";

const svgProps = {
  "aria-hidden": true,
  focusable: false,
  xmlns: "http://www.w3.org/2000/svg",
} as const;

/* ── About hero: rain → river → model → software ───────────────── */

const RIVER =
  "M40 30 C 120 60, 60 120, 150 150 S 230 230, 190 270 S 250 340, 330 330";

export function RiverToCode({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 520 420" className={`${s.illo} ${className ?? ""}`} {...svgProps}>
      <defs>
        <linearGradient id="rtc-river" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--sky)" />
          <stop offset="1" stopColor="var(--grape)" />
        </linearGradient>
      </defs>

      {/* terrain contours */}
      <g className={s.contours}>
        <path d="M0 110 C 90 70, 170 140, 260 100 S 420 60, 520 110" />
        <path d="M0 170 C 100 130, 180 200, 280 160 S 430 120, 520 170" />
        <path d="M0 360 C 90 330, 200 390, 300 360 S 450 320, 520 360" />
      </g>

      {/* rain over the catchment */}
      <g className={s.rain}>
        {[30, 70, 110, 150, 190, 230].map((x, i) => (
          <line
            key={x}
            x1={x}
            y1={-10}
            x2={x - 6}
            y2={8}
            style={{ animationDelay: `${(i * 0.37) % 1.4}s` }}
          />
        ))}
      </g>
      <g className={s.cloud}>
        <ellipse cx="110" cy="18" rx="80" ry="16" />
      </g>

      {/* the river and its flow */}
      <path d={RIVER} className={s.riverBed} />
      <path d={RIVER} className={s.riverFlow} stroke="url(#rtc-river)" />

      {/* gauge station where the river meets the model */}
      <g transform="translate(330 330)">
        <circle r="10" className={s.gauge} />
        <circle r="10" className={s.gaugePing} />
      </g>

      {/* the software window */}
      <g transform="translate(300 40)">
        <rect width="200" height="230" rx="16" className={s.window} />
        <circle cx="18" cy="18" r="4" className={s.dotBlush} />
        <circle cx="32" cy="18" r="4" className={s.dotSky} />
        <circle cx="46" cy="18" r="4" className={s.dotGrape} />

        {/* hydrograph */}
        <g transform="translate(18 44)">
          <line x1="0" y1="80" x2="164" y2="80" className={s.axis} />
          <line x1="0" y1="0" x2="0" y2="80" className={s.axis} />
          <path
            d="M0 74 L18 72 L32 60 L44 28 L54 14 L66 30 L82 52 L102 64 L126 70 L164 73"
            className={s.hydrograph}
            pathLength={1}
          />
        </g>

        {/* code that writes itself */}
        <g transform="translate(18 146)">
          {[
            [0, 110, s.codeGrape],
            [16, 150, s.codeInk],
            [32, 90, s.codeSky],
            [48, 130, s.codeInk],
            [64, 70, s.codeBlush],
          ].map(([y, w, cls], i) => (
            <rect
              key={i}
              y={y as number}
              width={w as number}
              height="7"
              rx="3.5"
              className={`${s.codeLine} ${cls as string}`}
              style={{ animationDelay: `${i * 0.35}s` }}
            />
          ))}
        </g>
      </g>

      {/* the river feeds the model */}
      <path d="M330 320 C 360 300, 380 290, 390 270" className={s.feed} />
    </svg>
  );
}

/* ── Principles ────────────────────────────────────────────────── */

export function GaugeGlyph() {
  return (
    <svg viewBox="0 0 120 120" className={s.glyph} {...svgProps}>
      <path d="M20 82 A 40 40 0 0 1 100 82" className={s.track} />
      <path d="M20 82 A 40 40 0 0 1 100 82" className={s.trackFill} pathLength={1} />
      <g className={s.needle}>
        <line x1="60" y1="82" x2="60" y2="46" />
        <circle cx="60" cy="82" r="6" />
      </g>
      {[28, 44, 60, 76, 92].map((x, i) => (
        <circle key={x} cx={x} cy={102} r="3" className={s.tick} style={{ animationDelay: `${i * 0.2}s` }} />
      ))}
    </svg>
  );
}

export function UptimeGlyph() {
  return (
    <svg viewBox="0 0 120 120" className={s.glyph} {...svgProps}>
      <rect x="14" y="26" width="92" height="68" rx="12" className={s.panel} />
      <path
        d="M22 64 H44 L52 44 L62 82 L70 56 L76 64 H98"
        className={s.pulse}
        pathLength={1}
      />
      <circle cx="96" cy="38" r="5" className={s.liveDot} />
    </svg>
  );
}

export function StackGlyph() {
  return (
    <svg viewBox="0 0 120 120" className={s.glyph} {...svgProps}>
      {[
        [84, s.layerInk],
        [66, s.layerSky],
        [48, s.layerBlush],
        [30, s.layerGrape],
      ].map(([y, cls], i) => (
        <path
          key={i}
          d={`M60 ${y as number} L100 ${(y as number) + 12} L60 ${(y as number) + 24} L20 ${(y as number) + 12} Z`}
          className={`${s.layer} ${cls as string}`}
          style={{ animationDelay: `${i * 0.25}s` }}
        />
      ))}
    </svg>
  );
}

export function ReuseGlyph() {
  return (
    <svg viewBox="0 0 120 120" className={s.glyph} {...svgProps}>
      <g className={s.spin}>
        <circle cx="60" cy="44" r="22" className={s.ringGrape} />
        <circle cx="44" cy="72" r="22" className={s.ringSky} />
        <circle cx="76" cy="72" r="22" className={s.ringBlush} />
      </g>
      <circle cx="60" cy="62" r="5" className={s.core} />
    </svg>
  );
}

/* ── Work hero: idea → build → ship → run ──────────────────────── */

const PIPE = "M50 200 C 120 90, 200 90, 250 160 S 380 250, 450 120";

export function Pipeline({ className }: { className?: string }) {
  const stops = [
    { x: 50, y: 200, label: "Idea", cls: s.stopGrape },
    { x: 180, y: 112, label: "Build", cls: s.stopSky },
    { x: 330, y: 214, label: "Ship", cls: s.stopBlush },
    { x: 450, y: 120, label: "Run", cls: s.stopInk },
  ];
  return (
    <svg viewBox="0 0 500 280" className={`${s.illo} ${className ?? ""}`} {...svgProps}>
      <path id="work-pipe" d={PIPE} className={s.riverBed} />
      <path d={PIPE} className={s.pipeFlow} />
      {stops.map((stop, i) => (
        <g key={stop.label} transform={`translate(${stop.x} ${stop.y})`}>
          <circle r="22" className={`${s.stopRing} ${stop.cls}`} style={{ animationDelay: `${i * 0.6}s` }} />
          <circle r="13" className={`${s.stop} ${stop.cls}`} />
          <text y={stop.y < 160 ? -34 : 46} className={s.stopLabel}>
            {stop.label}
          </text>
        </g>
      ))}
      <circle r="7" className={s.packet}>
        <animateMotion dur="5s" repeatCount="indefinite" rotate="auto">
          <mpath href="#work-pipe" />
        </animateMotion>
      </circle>
    </svg>
  );
}

/* ── Capability glyphs (Work page) ─────────────────────────────── */

export type CapabilityGlyphKind =
  | "web"
  | "platform"
  | "dashboard"
  | "deploy"
  | "testing"
  | "ai"
  | "science"
  | "rescue";

export function CapabilityGlyph({ kind }: { kind: CapabilityGlyphKind }) {
  return (
    <svg viewBox="0 0 64 64" className={s.capGlyph} {...svgProps}>
      {GLYPHS[kind]}
    </svg>
  );
}

const GLYPHS: Record<CapabilityGlyphKind, React.ReactNode> = {
  web: (
    <>
      <rect x="6" y="10" width="52" height="44" rx="8" className={s.panel} />
      <line x1="6" y1="22" x2="58" y2="22" className={s.axis} />
      <rect x="13" y="28" width="16" height="18" rx="3" className={`${s.slide} ${s.fillGrape}`} />
      <rect x="33" y="28" width="18" height="7" rx="3" className={`${s.slide} ${s.fillSky}`} style={{ animationDelay: ".3s" }} />
      <rect x="33" y="39" width="12" height="7" rx="3" className={`${s.slide} ${s.fillBlush}`} style={{ animationDelay: ".6s" }} />
    </>
  ),
  platform: (
    <>
      {[
        [32, 8],
        [56, 32],
        [32, 56],
        [8, 32],
      ].map(([x, y], i) => (
        <g key={i}>
          <line x1="32" y1="32" x2={x} y2={y} className={s.spoke} />
          <circle cx={x} cy={y} r="5" className={`${s.node} ${s.fillSky}`} style={{ animationDelay: `${i * 0.3}s` }} />
        </g>
      ))}
      <circle cx="32" cy="32" r="9" className={s.fillGrape} />
    </>
  ),
  dashboard: (
    <>
      <line x1="8" y1="54" x2="56" y2="54" className={s.axis} />
      {[
        [10, 26, s.fillGrape],
        [22, 38, s.fillSky],
        [34, 18, s.fillBlush],
        [46, 32, s.fillGrape],
      ].map(([x, h, cls], i) => (
        <rect
          key={i}
          x={x as number}
          y={54 - (h as number)}
          width="8"
          height={h as number}
          rx="2"
          className={`${s.bar} ${cls as string}`}
          style={{ animationDelay: `${i * 0.2}s` }}
        />
      ))}
    </>
  ),
  deploy: (
    <>
      <rect x="10" y="38" width="20" height="16" rx="3" className={`${s.box} ${s.fillSky}`} />
      <rect x="34" y="38" width="20" height="16" rx="3" className={`${s.box} ${s.fillGrape}`} style={{ animationDelay: ".3s" }} />
      <rect x="22" y="18" width="20" height="16" rx="3" className={`${s.box} ${s.fillBlush}`} style={{ animationDelay: ".6s" }} />
      <path d="M32 4 L38 12 H26 Z" className={`${s.rise} ${s.fillInk}`} />
    </>
  ),
  testing: (
    <>
      {[14, 30, 46].map((y, i) => (
        <g key={y}>
          <rect x="8" y={y - 6} width="12" height="12" rx="3" className={s.panel} />
          <path d={`M10 ${y} l3 3 l6 -6`} className={s.check} pathLength={1} style={{ animationDelay: `${i * 0.5}s` }} />
          <rect x="26" y={y - 3} width={i === 1 ? 22 : 30} height="6" rx="3" className={s.fillMuted} />
        </g>
      ))}
    </>
  ),
  ai: (
    <>
      {[
        [14, 16],
        [50, 14],
        [32, 34],
        [12, 50],
        [52, 50],
      ].map(([x, y], i, all) => (
        <g key={i}>
          {i > 0 ? <line x1={all[2][0]} y1={all[2][1]} x2={x} y2={y} className={s.spoke} /> : null}
          <circle cx={x} cy={y} r={i === 2 ? 7 : 4} className={`${s.twinkle} ${i === 2 ? s.fillGrape : s.fillBlush}`} style={{ animationDelay: `${i * 0.35}s` }} />
        </g>
      ))}
      <line x1="14" y1="16" x2="32" y2="34" className={s.spoke} />
    </>
  ),
  science: (
    <>
      <line x1="6" y1="54" x2="58" y2="54" className={s.axis} />
      <path d="M6 50 C 16 50, 18 14, 28 14 S 40 44, 58 46" className={s.wave} pathLength={1} />
      <path d="M6 40 Q 20 34 32 40 T 58 40" className={`${s.ripple} ${s.strokeSky}`} />
    </>
  ),
  rescue: (
    <>
      <g className={s.spin}>
        <circle cx="32" cy="32" r="14" className={s.ringGrape} />
        {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
          <rect key={deg} x="29" y="10" width="6" height="8" rx="2" className={s.fillGrape} transform={`rotate(${deg} 32 32)`} />
        ))}
      </g>
      <circle cx="32" cy="32" r="5" className={s.fillBlush} />
    </>
  ),
};

/* ── Home: apps orbiting one platform ──────────────────────────── */

export function AppOrbit({ inner, outer }: { inner: number; outer: number }) {
  const ring = (n: number, r: number) =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      return [100 + r * Math.cos(a), 100 + r * Math.sin(a)] as const;
    });
  return (
    <svg viewBox="0 0 200 200" className={s.orbit} {...svgProps}>
      <circle cx="100" cy="100" r="88" className={s.orbitPath} />
      <circle cx="100" cy="100" r="56" className={s.orbitPath} />
      <g className={s.orbitOuter}>
        {ring(outer, 88).map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="7" className={i % 2 ? s.fillBlush : s.fillSky} />
        ))}
      </g>
      <g className={s.orbitInner}>
        {ring(inner, 56).map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="5.5" className={s.fillGrape} />
        ))}
      </g>
      <circle cx="100" cy="100" r="24" className={s.orbitCore} />
      <circle cx="100" cy="100" r="24" className={s.gaugePing} />
      <text x="100" y="105" className={s.orbitLabel}>
        A
      </text>
    </svg>
  );
}

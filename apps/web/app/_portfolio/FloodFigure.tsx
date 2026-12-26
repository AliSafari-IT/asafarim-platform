import Image from "next/image";
import { FLOOD_LEVELS } from "../../content/flood-levels";
import floodDepth from "../../content/shots/illinois-flood-depth.webp";
import s from "./portfolio.module.css";

type Levels = readonly (number | null)[];

/** Path through half-hourly levels, in a box of 144 half hours by 100 units high. */
function line(levels: Levels, low: number, high: number): string {
  let pen = "M";
  return levels.reduce<string>((d, level, i) => {
    if (level === null) return d;
    const point = `${pen}${i} ${(((high - level) / (high - low)) * 100).toFixed(1)}`;
    pen = "L";
    return d + point;
  }, "");
}

const GAUGES = [
  { name: "Lake Frances", low: 276.6, high: 280.5, ticks: [277, 278, 279, 280], ...FLOOD_LEVELS.frances },
  { name: "Watts", low: 273, high: 279.4, ticks: [274, 276, 278], ...FLOOD_LEVELS.watts },
];

/** Midnight UTC of these days in April, as a share of the three days shown. */
const DAYS = [5, 6, 7].map((day) => ({ day, left: `${((day - 4.5) / 3) * 100}%` }));

export interface FloodFigureLabels {
  alt: string;
  caption: string;
  depth: string;
  level: string;
  /** A day in April, with {day} for the number. */
  day: string;
  measured: string;
  simulated: string;
}

/** A real flood model result: map of the largest depth, and levels against two river gauges. */
export function FloodFigure({ labels }: { labels: FloodFigureLabels }) {
  return (
    <figure className={s.figure}>
      <div role="img" aria-label={labels.alt}>
        <div className={s.floodHead}>
          <span>{labels.depth}</span>
          <span className={s.depthScale}>0<i />10 m</span>
        </div>
        {/* Label and dot positions belong to this image: they cover gaps left in it. */}
        <div className={s.floodMap}>
          <Image src={floodDepth} alt="" unoptimized loading="eager" />
          <span style={{ right: "56.4%", bottom: "68.5%" }}>Watts</span>
          <span style={{ left: "57.5%", bottom: "70%" }}>Lake Frances</span>
          <span style={{ right: 0, bottom: "22%" }}>Siloam Springs</span>
          <i className={s.gauge} style={{ left: "44.6%", top: "32.9%" }} />
          <i className={s.gauge} style={{ left: "56%", top: "32.1%" }} />
          <i className={s.gauge} style={{ left: "83.7%", top: "79.3%" }} />
          <span className={s.kilometre}>1 km</span>
        </div>
        <div className={s.floodHead}>
          <span>{labels.level}</span>
        </div>
        <div className={s.floodCharts}>
          {GAUGES.map((g) => (
            <div key={g.name}>
              <b>{g.name}</b>
              <div className={s.floodPlot}>
                <svg viewBox="0 0 144 100" preserveAspectRatio="none" aria-hidden="true">
                  {g.ticks.map((tick) => {
                    const y = ((g.high - tick) / (g.high - g.low)) * 100;
                    return <line key={tick} x1="0" x2="144" y1={y} y2={y} className={s.gridLine} />;
                  })}
                  <path d={line(g.measured, g.low, g.high)} className={s.measured} />
                  <path d={line(g.simulated, g.low, g.high)} className={s.simulated} />
                </svg>
                {g.ticks.map((tick) => (
                  <span key={tick} className={s.levelTick} style={{ top: `${((g.high - tick) / (g.high - g.low)) * 100}%` }}>{tick}</span>
                ))}
                {DAYS.map(({ day, left }) => (
                  <span key={day} className={s.dayTick} style={{ left }}>{labels.day.replace("{day}", String(day))}</span>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className={s.legend}>
          <span><i className={s.keyMeasured} />{labels.measured}</span>
          <span><i className={s.keySimulated} />{labels.simulated}</span>
        </div>
      </div>
      <figcaption>{labels.caption}</figcaption>
    </figure>
  );
}

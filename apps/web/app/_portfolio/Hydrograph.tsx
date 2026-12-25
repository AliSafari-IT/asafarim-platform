import s from "./portfolio.module.css";

/** Rain per time step, as bar heights. */
const RAIN = [0, 6, 14, 30, 52, 38, 20, 9, 3, 0, 0, 5, 16, 24, 12, 4, 0, 0, 0, 0, 0, 0, 0, 0];

const STEP = 20;
const BASE = 262;

/** Flow from the rain above: a simple linear store, so the curve really follows the bars. */
function flow(gain: number, recession: number, lag: number): number[] {
  let store = 14;
  return RAIN.map((_, i) => {
    store = store * recession + (RAIN[i - lag] ?? 0) * gain;
    return store + 8;
  });
}

function curve(values: number[]): string {
  const pts = values.map((v, i) => [i * STEP + STEP / 2, BASE - v] as const);
  return pts.reduce((d, [x, y], i) => {
    if (i === 0) return `M${x} ${y.toFixed(1)}`;
    const [px, py] = pts[i - 1]!;
    const mx = (px + x) / 2;
    return `${d} C${mx} ${py.toFixed(1)} ${mx} ${y.toFixed(1)} ${x} ${y.toFixed(1)}`;
  }, "");
}

const OBSERVED = curve(flow(0.98, 0.84, 1));
const SIMULATED = curve(flow(0.88, 0.855, 1));

export interface HydrographLabels {
  alt: string;
  caption: string;
  rain: string;
  observed: string;
  simulated: string;
}

/** Rainfall over streamflow, the standard picture of hydrology. Schematic, and captioned as such. */
export function Hydrograph({ labels }: { labels: HydrographLabels }) {
  return (
    <figure className={s.figure}>
      <svg viewBox="0 0 480 270" role="img" aria-label={labels.alt} className={s.hydrograph}>
        {[82, 142, 202].map((y) => (
          <line key={y} x1="0" x2="480" y1={y} y2={y} className={s.gridLine} />
        ))}
        {RAIN.map((mm, i) => (mm ? <rect key={i} x={i * STEP + 4} y="0" width={STEP - 8} height={mm} className={s.rain} /> : null))}
        <path d={`${OBSERVED} L470 ${BASE} L10 ${BASE} Z`} className={s.flowArea} />
        <path d={OBSERVED} className={s.observed} />
        <path d={SIMULATED} className={s.simulated} />
        <line x1="0" x2="480" y1={BASE} y2={BASE} className={s.axis} />
      </svg>
      <ul className={s.legend}>
        <li><span className={s.keyRain} aria-hidden="true" />{labels.rain}</li>
        <li><span className={s.keyObserved} aria-hidden="true" />{labels.observed}</li>
        <li><span className={s.keySimulated} aria-hidden="true" />{labels.simulated}</li>
      </ul>
      <figcaption>{labels.caption}</figcaption>
    </figure>
  );
}

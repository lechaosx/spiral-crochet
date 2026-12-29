/** Stitches in the magic ring, and by how many a flat circle grows with every round. */
const RING = 7;
const ROUNDS = 9;
const ROW = 20;

interface ChartStitch {
  readonly angle: number;
  readonly radius: number;
}

/** The stitches of a flat circle, worked as a spiral. */
function flatCircle(): readonly ChartStitch[] {
  const stitches: ChartStitch[] = [];
  const width = (2 * Math.PI * ROW) / RING;
  for (let angle = 0; angle < 2 * Math.PI * ROUNDS; ) {
    const radius = ROW * (1 + angle / (2 * Math.PI));
    stitches.push({ angle, radius });
    angle += width / radius;
  }
  return stitches;
}

const STITCHES = flatCircle();

/** The stitch of the row below that is right under another one. */
const under = ({ angle }: ChartStitch): number =>
  STITCHES.findLastIndex((below) => below.angle <= angle - 2 * Math.PI + 1e-9);

const at = (angle: number, radius: number) =>
  `${(radius * Math.sin(angle)).toFixed(1)} ${(-radius * Math.cos(angle)).toFixed(1)}`;

/** Each stitch by its sign on crochet charts: a T, and two that share a foot for an increase. */
const SIGNS = STITCHES.filter(({ angle }) => angle >= 2 * Math.PI).map((stitch, i, all) => {
  const { angle, radius } = stitch;
  const parent = under(stitch);
  const isIncrease = [all[i - 1], all[i + 1]].some((other) => other && under(other) === parent);
  const foot = STITCHES[parent].angle + 2 * Math.PI;
  const lean = isIncrease ? foot : angle;
  const bar = 4.5 / radius;
  const top = radius - 3;
  return {
    isIncrease,
    path: `M${at(lean, radius - ROW + 2)}L${at(angle, top)}M${at(angle - bar, top)}L${at(angle + bar, top)}`,
  };
});

const pathOf = (areIncreases: boolean) =>
  SIGNS.filter(({ isIncrease }) => isIncrease === areIncreases)
    .map(({ path }) => path)
    .join('');

const PLAIN = pathOf(false);
const INCREASES = pathOf(true);
const REACH = ROW * (ROUNDS + 1);

/** A chart of a flat circle in one spiral, the way crochet books draw them. */
export const SpiralChart = () => (
  <svg
    className="spiral-chart"
    aria-hidden="true"
    viewBox={`${-REACH} ${-REACH} ${2 * REACH} ${2 * REACH}`}
  >
    <circle r={ROW - 5} />
    <path d={PLAIN} />
    <path className="increases" d={INCREASES} />
  </svg>
);

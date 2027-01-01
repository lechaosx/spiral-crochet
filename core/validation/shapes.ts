import type { Design, DesignNode, Gauge, Section, SideCurve } from '../src/design.ts';

type Size = DesignNode['size'];
type Handle = Extract<SideCurve, { kind: 'free' }>['out'];

/** How a node is drawn: the handles on both sides and how they meet. */
interface Tangent {
  readonly join: DesignNode['join'];
  readonly in: Handle;
  readonly out: Handle;
}

interface DrawnNode extends Omit<DesignNode, 'join'> {
  readonly tangent: Tangent;
}

type Placement = Design['shape']['segments'][number]['placement'];

export const radius = (mm: number): Size => ({ kind: 'radius', mm });
const around = (mm: number): Size => ({ kind: 'circumference', mm });
export const rise = (mm: number): Placement => ({ kind: 'rise', mm });
export const fabric = (mm: number): Placement => ({
  kind: 'fabricLength',
  mm,
  direction: 'forward',
});
export const corner: Tangent = { join: 'corner', in: null, out: null };
export const smooth = (angle: number, inReach = 1 / 3, outReach = inReach): Tangent => ({
  join: 'smooth',
  in: { angle, reach: inReach },
  out: { angle, reach: outReach },
});

const PLAIN: Section = { aspect: 1, squareness: 0, lobeDepth: 0, twist: 0 };

interface NodeOptions extends Partial<Section> {
  readonly x?: number;
  readonly fullness?: number;
}

export function node(size: Size, tangent: Tangent = corner, options: NodeOptions = {}): DrawnNode {
  const { x = 0, fullness = 0, ...section } = options;
  return { size, tangent, section: { ...PLAIN, ...section }, offset: { x, y: 0 }, fullness };
}

export const GAUGE: Gauge = { stitchWidth: 5.2, rowHeight: 6, thickness: 4 };

/** The size of a row that the given number of stitches fits at `GAUGE`. */
export const stitches = (count: number): Size => around(count * GAUGE.stitchWidth);

export interface DesignOptions {
  readonly end?: Design['shape']['end'];
  readonly gauge?: Gauge;
  readonly ridgeAvoidance?: number;
  readonly method?: Design['generation']['method'];
}

const joined = ({ tangent, ...drawn }: DrawnNode): DesignNode => ({
  ...drawn,
  join: tangent.join,
});

/** Sides are straight between nodes without handles, and free otherwise. */
export function design(
  name: string,
  tip: DrawnNode,
  segments: readonly (readonly [Placement, DrawnNode])[],
  { end = 'open', gauge = GAUGE, ridgeAvoidance = 0, method = 'spiral' }: DesignOptions = {},
): Design {
  const nodes = [tip, ...segments.map(([, to]) => to)];
  return {
    version: 2,
    name,
    shape: {
      tip: joined(tip),
      segments: segments.map(([placement, to], i) => {
        const [out, arriving] = [nodes[i].tangent.out, to.tangent.in];
        const isStraight = out === null && arriving === null;
        return {
          name: null,
          placement,
          curve: isStraight ? { kind: 'straight' } : { kind: 'free', out, in: arriving },
          to: joined(to),
        };
      }),
      lobes: 6,
      end,
    },
    gauge,
    generation: { method, stitch: { name: 'any stitch', abbreviation: 'ST' }, ridgeAvoidance },
  };
}

/** Reach of the handles that make a Bezier segment follow a circular arc of 45 degrees. */
const ARC_REACH = ((4 / 3) * Math.tan(Math.PI / 16)) / (2 * Math.sin(Math.PI / 8));

/** A tube with a flat brim that is shifted, so that it is wide in front and narrow behind. */
export const peaked = (tube: number, shift: number, behind: number): Design =>
  design(`cap with a peak shifted by ${shift}, ${behind} wide behind`, node(radius(tube)), [
    [rise(60), node(radius(tube))],
    [rise(0), node(radius(tube + shift + behind), corner, { x: shift })],
  ]);

/** The same with a hem that hangs down from the rim, which the brim turns into at `angle`. */
export function hemmed(tube: number, shift: number, behind: number, hem: number, angle: number) {
  const size = radius(tube + shift + behind);
  return design(`peak shifted by ${shift}, ${behind} wide behind, with a hem`, node(radius(tube)), [
    [rise(60), node(radius(tube))],
    [rise(0), node(size, smooth(angle), { x: shift })],
    [rise(hem), node(size, corner, { x: shift })],
  ]);
}

/** An ellipsoid from pole to pole: `r` is its radius at the equator, `z` half its height. */
export function ellipsoid(r: number, z: number, options: DesignOptions = {}): Design {
  if (r === z) {
    const at = (degrees: number) => {
      const angle = (degrees * Math.PI) / 180;
      return node(radius(Math.max(0, r * Math.sin(angle))), smooth(90 - degrees, ARC_REACH));
    };
    const height = (degrees: number) => -r * Math.cos((degrees * Math.PI) / 180);
    const steps = [45, 90, 135, 180];
    return design(
      `sphere of radius ${r}`,
      node(radius(0), smooth(90, ARC_REACH)),
      steps.map((degrees) => [rise(height(degrees) - height(degrees - 45)), at(degrees)] as const),
      { end: 'closed', ...options },
    );
  }
  const handle = (4 / 3) * Math.tan(Math.PI / 8);
  const chord = Math.hypot(r, z);
  const pole = (angle: number) => node(radius(0), smooth(angle, (handle * r) / chord));
  return design(
    `ellipsoid ${r} x ${z}`,
    pole(90),
    [
      [rise(z), node(radius(r), smooth(0, (handle * z) / chord))],
      [rise(z), pole(-90)],
    ],
    { end: 'closed', ...options },
  );
}

/** A cone from its tip; `slope` is the angle between its side and the axis, 90 for a flat disc. */
export function cone(slope: number, side: number, options: DesignOptions = {}): Design {
  const angle = (slope * Math.PI) / 180;
  return design(
    slope === 90 ? 'flat disc' : `cone of ${slope} degrees`,
    node(radius(0)),
    [[rise(slope === 90 ? 0 : side * Math.cos(angle)), node(radius(side * Math.sin(angle)))]],
    options,
  );
}

export const cylinder = (count: number, height: number, options: DesignOptions = {}): Design =>
  design(
    `cylinder of ${count}`,
    node(stitches(count)),
    [[rise(height), node(stitches(count))]],
    options,
  );

const mm = (count: number) => (count * GAUGE.stitchWidth) / (2 * Math.PI);

/** A pointed crown that opens at exactly the given count and stays there for two rows. */
export const crown = (count: number, options: DesignOptions = {}): Design =>
  design(
    `crown opening at ${count}`,
    node(stitches(6)),
    [
      [rise(110), node(stitches(count), smooth(0, 0.5, 1 / 3))],
      [fabric(12), node(stitches(count), smooth(0))],
    ],
    options,
  );

/** A hat whose opening stays as wide for two rows, with a brim that has extra fabric at its edge. */
export const WALLED_HAT: Design = design(
  'hat with a wall',
  node(around(25.8), smooth(0.6, 0.4)),
  [
    [fabric(300), node(around(62), smooth(3, 0.35))],
    [rise(34), node(around(227), smooth(62, 0.35))],
    [rise(62), node(around(516), smooth(0, 0.5, 1 / 3))],
    [fabric(12), node(around(516), smooth(0))],
    [fabric(36), node(around(650), smooth(55))],
    [fabric(24), node(around(789), smooth(76), { fullness: 0.06 })],
  ],
  { gauge: { stitchWidth: 5.16, rowHeight: 6.01, thickness: 3.9 }, ridgeAvoidance: 1 },
);

/** A tube that swells and narrows again every `period` mm. */
export const wavyTube = (low: number, high: number, period: number, waves: number): Design =>
  design(
    `tube waving between ${low} and ${high}`,
    node(stitches(low), smooth(0)),
    Array.from({ length: 2 * waves }, (_, i) => {
      return [rise(period / 2), node(stitches(i % 2 === 0 ? high : low), smooth(0))] as const;
    }),
  );

/** An upright tube that shifts sideways by `shift` mm along `height` mm and goes on upright. */
export const shiftedTube = (
  count: number,
  shift: number,
  height: number,
  options: DesignOptions = {},
): Design =>
  design(
    `tube of ${count} shifted ${shift} in ${height}`,
    node(stitches(count)),
    [
      [rise(60), node(stitches(count))],
      [rise(height), node(stitches(count), corner, { x: shift })],
      [rise(60), node(stitches(count), corner, { x: shift })],
    ],
    options,
  );

export const SHAPES: readonly Design[] = [
  cylinder(12, 240),
  cylinder(40.4, 180),
  cone(15, 240),
  cone(45, 160),
  cone(90, 120),
  ellipsoid(60, 60),
  ellipsoid(50, 90),
  ellipsoid(80, 35),
  design('accelerating growth', node(stitches(6), smooth(0)), [
    [rise(150), node(radius(110), smooth(80, 0.4))],
  ]),
  design('decelerating growth', node(radius(0), smooth(80, 0.4)), [
    [rise(150), node(radius(90), smooth(0, 0.4))],
  ]),
  design('vase with decreases', node(radius(0), smooth(90)), [
    [rise(60), node(radius(60), smooth(0, 0.4))],
    [rise(70), node(radius(22), smooth(0, 0.4))],
    [rise(40), node(radius(45), smooth(40))],
  ]),
  design(
    'capsule with tangent joins',
    node(radius(0), smooth(90, 0.39)),
    [
      [rise(40), node(radius(40), smooth(0, 0.39, 1 / 3))],
      [rise(80), node(radius(40), smooth(0, 1 / 3, 0.39))],
      [rise(40), node(radius(0), smooth(-90, 0.39))],
    ],
    { end: 'closed' },
  ),
  design('tube into a flat flange', node(stitches(30)), [
    [rise(80), node(stitches(30))],
    [rise(0), node(radius(mm(30) + 50))],
    [rise(80), node(radius(mm(30) + 50))],
  ]),
  crown(100),
  design('long horn', node(stitches(5)), [[rise(4000), node(stitches(40))]]),
  wavyTube(5, 12, 80, 60),
  design('elliptical cone', node(radius(0), corner, { aspect: 1.8 }), [
    [rise(120), node(radius(80), corner, { aspect: 1.8 })],
  ]),
  design('square pyramid', node(radius(0), corner, { squareness: 0.95 }), [
    [rise(80), node(radius(90), corner, { squareness: 0.95 })],
  ]),
  design('bent tube', node(stitches(24), smooth(0)), [
    [rise(60), node(stitches(24), smooth(0))],
    [rise(120), node(stitches(24), smooth(0), { x: 40 })],
    [rise(60), node(stitches(24), smooth(0), { x: 40 })],
  ]),
  shiftedTube(24, 40, 300),
  shiftedTube(40, 100, 750),
];

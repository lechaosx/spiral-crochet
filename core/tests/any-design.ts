import * as fc from 'fast-check';
import { type Design, type DesignNode, LARGEST_BEND, type SideCurve } from '../src/design.ts';
import {
  corner,
  cylinder,
  type DesignOptions,
  design,
  fabric,
  node,
  radius,
  rise,
  smooth,
  stitches,
} from '../validation/shapes.ts';

const between = (min: number, max: number) => fc.double({ min, max, noNaN: true });
const orPlain = (plain: number, arbitrary: fc.Arbitrary<number>) =>
  fc.oneof(fc.constant(plain), arbitrary);

/** Random shapes. With `isExtreme`, a tenth of their numbers is anything that a document can hold. */
export function anyDesign({ isExtreme }: { readonly isExtreme: boolean }): fc.Arbitrary<Design> {
  const often = (min: number, max: number, least: number, most: number) =>
    isExtreme
      ? fc.oneof(
          { weight: 9, arbitrary: between(min, max) },
          { weight: 1, arbitrary: between(least, most) },
        )
      : between(min, max);
  const angle = often(-180, 180, -1e9, 1e9);
  const reach = between(0.01, 3);
  const handle = fc.option(fc.record({ angle, reach }));
  const shift = orPlain(0, often(-100, 100, -1e9, 1e9));

  const node: fc.Arbitrary<DesignNode> = fc.record({
    size: fc.record({
      kind: fc.constantFrom('radius', 'circumference'),
      mm: fc.oneof(fc.constantFrom(0, 50, 120), often(0, 300, 0, 1e9)),
    }),
    section: fc.record({
      aspect: orPlain(1, between(0.1, 10)),
      squareness: orPlain(0, between(0, 0.99)),
      lobeDepth: orPlain(0, between(0, 0.9)),
      twist: orPlain(0, angle),
    }),
    offset: fc.record({ x: shift, y: shift }),
    fullness: orPlain(0, between(0, 3)),
    join: fc.constantFrom('corner', 'smooth', 'extra-smooth'),
  });
  const curve: fc.Arbitrary<SideCurve> = fc.oneof(
    fc.record({ kind: fc.constant('straight') }),
    fc.record({ kind: fc.constant('round'), bend: between(-LARGEST_BEND, LARGEST_BEND) }),
    fc.record({ kind: fc.constant('oval'), bulges: fc.constantFrom('outward', 'inward') }),
    fc.record({ kind: fc.constant('free'), out: handle, in: handle }),
  );
  const placement = fc.oneof(
    fc.record({ kind: fc.constant('rise'), mm: orPlain(0, often(-150, 150, -1e9, 1e9)) }),
    fc.record({
      kind: fc.constant('fabricLength'),
      mm: often(1, 200, 1e-9, 1e9),
      direction: fc.constantFrom('forward', 'backward'),
    }),
  );
  const segment = fc.record({ name: fc.constant(null), placement, curve, to: node });
  const shape = fc.record({
    tip: node,
    segments: fc.array(segment, { minLength: 1, maxLength: 5 }),
    lobes: fc.integer({ min: 2, max: 24 }),
    end: fc.constant('open'),
  });
  return shape.map((made) => ({ ...cylinder(12, 100), name: 'any', shape: made }));
}

const range = (min: number, max: number) => fc.double({ min, max, noNaN: true });
const optional = (value: fc.Arbitrary<number>) => fc.oneof(fc.constant(0), value);
const anyNode = fc
  .record({
    size: fc.oneof(
      fc.integer({ min: 3, max: 100 }).map(stitches),
      optional(range(1, 90)).map(radius),
    ),
    tangent: fc.oneof(
      fc.constant(corner),
      fc.tuple(range(-100, 100), range(0.05, 0.8)).map(([angle, reach]) => smooth(angle, reach)),
    ),
    options: fc.record({
      aspect: range(0.4, 2.5),
      squareness: optional(range(0, 0.95)),
      lobeDepth: optional(range(0, 0.3)),
      twist: optional(range(-90, 90)),
      x: optional(range(-60, 60)),
      fullness: optional(range(0, 1)),
    }),
    isRound: fc.boolean(),
  })
  .map(({ size, tangent, options, isRound }) => node(size, tangent, isRound ? {} : options));
const anyPlacement = fc.oneof(range(-40, 120).map(rise), range(20, 150).map(fabric));
/** Random shapes of up to a few thousand stitches. */
export const anySmallDesign: fc.Arbitrary<Design> = fc
  .tuple(
    anyNode,
    fc.array(fc.tuple(anyPlacement, anyNode), { minLength: 1, maxLength: 4 }),
    fc.constantFrom<DesignOptions>({}, { end: 'closed' }, { ridgeAvoidance: 1 }),
  )
  .map(([tip, segments, options]) => design('any', tip, segments, options));

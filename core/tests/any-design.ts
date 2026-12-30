import * as fc from 'fast-check';
import { type Design, type DesignNode, LARGEST_BEND, type SideCurve } from '../src/design.ts';
import { cylinder } from '../validation/shapes.ts';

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

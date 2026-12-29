import * as fc from 'fast-check';
import type { Design, DesignNode } from '../src/design.ts';
import { design } from '../validation/shapes.ts';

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
    tangent: fc.oneof(
      fc.record({ kind: fc.constant('corner'), in: handle, out: handle }),
      fc.record({ kind: fc.constant('tangent'), angle, inReach: reach, outReach: reach }),
    ),
    section: fc.record({
      aspect: orPlain(1, between(0.1, 10)),
      squareness: orPlain(0, between(0, 0.99)),
      lobeDepth: orPlain(0, between(0, 0.9)),
      twist: orPlain(0, angle),
    }),
    offset: fc.record({ x: shift, y: shift }),
    fullness: orPlain(0, between(0, 3)),
  });
  const placement = fc.oneof(
    fc.record({ kind: fc.constant('rise'), mm: orPlain(0, often(-150, 150, -1e9, 1e9)) }),
    fc.record({
      kind: fc.constant('fabricLength'),
      mm: often(1, 200, 1e-9, 1e9),
      direction: fc.constantFrom('forward', 'backward'),
    }),
  );
  const segments = fc.array(fc.tuple(placement, node), { minLength: 1, maxLength: 5 });
  return fc.tuple(node, segments, fc.integer({ min: 2, max: 24 })).map(([tip, others, lobes]) => {
    const { shape, ...rest } = design('any', tip, others);
    return { ...rest, shape: { ...shape, lobes } };
  });
}

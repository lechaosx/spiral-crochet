import type { Pattern } from './pattern.ts';
import { rowAt, rowPoint, type Surface, type Vec3 } from './surface.ts';

export const TILES = { plain: 0, increase: 1, decrease: 2, drawnTogether: 3 } as const;

/**
 * The fabric as a net without gaps. Its corners are the stitches, and it has a square for every step
 * from one stitch to the next. Where two stitches are worked into one a triangle fits between them,
 * with one corner below, and where two are worked together one with a single corner above.
 */
export interface Net {
  /** Four corners for every tile, in one direction around all of them. Triangles repeat the last. */
  readonly corners: Uint32Array<ArrayBuffer>;
  /** One of `TILES` for every tile. */
  readonly kinds: Uint8Array<ArrayBuffer>;
  /**
   * The stitch that each tile comes with, in ascending order. Tiles of an end that is drawn together
   * have the number of stitches instead.
   */
  readonly stitches: Uint32Array<ArrayBuffer>;
  /**
   * How many corners there are: the stitches, then what the first round is worked into, which is the
   * middle of a magic ring or the chains, and at last the point that a closed end is drawn into.
   */
  readonly places: number;
}

export function layNet({ start, end, ringStitches, operations, stitches }: Pattern): Net {
  const count = stitches.length;
  const corners: number[] = [];
  const kinds: number[] = [];
  const made: number[] = [];
  const lay = (kind: number, stitch: number, a: number, b: number, c: number, d = c) => {
    corners.push(a, b, c, d);
    kinds.push(kind);
    made.push(stitch);
  };

  const isChain = start === 'chain';
  for (let i = 0; i < ringStitches; i++) {
    const before = i === 0 ? ringStitches - 1 : i - 1;
    if (isChain) lay(TILES.plain, i, count + before, before, i, count + i);
    else lay(TILES.plain, i, count, before, i);
  }

  // The last stitch that was worked into, and the last one made. The spiral leaves the ring where
  // both are the same, and its first square is only a triangle.
  let [below, last] = [ringStitches - 1, ringStitches - 1];
  for (const { consumes, produces, firstParent, firstChild } of operations) {
    let [used, added] = [0, 0];
    if (consumes > 0 && produces > 0) {
      if (below === last) lay(TILES.plain, firstChild, last, firstChild, firstParent);
      else lay(TILES.plain, firstChild, below, last, firstChild, firstParent);
      [below, last, used, added] = [firstParent, firstChild, 1, 1];
    }
    for (; added < produces; added++) {
      lay(TILES.increase, firstChild + added, below, last, firstChild + added);
      last = firstChild + added;
    }
    for (; used < consumes; used++) {
      lay(TILES.decrease, last, below, last, firstParent + used);
      below = firstParent + used;
    }
  }

  const places = count + (isChain ? ringStitches : 1);
  if (end === 'open') return netOf(corners, kinds, made, places);
  const edge = operations.length === 0 ? 0 : below;
  for (let i = edge; i < count; i++) {
    lay(TILES.drawnTogether, count, i, places, i + 1 < count ? i + 1 : edge);
  }
  return netOf(corners, kinds, made, places + 1);
}

const netOf = (corners: number[], kinds: number[], made: number[], places: number): Net => ({
  corners: Uint32Array.from(corners),
  kinds: Uint8Array.from(kinds),
  stitches: Uint32Array.from(made),
  places,
});

/** Where the corners of a net are. */
export function placeNet(
  { pattern, surface }: { readonly pattern: Pattern; readonly surface: Surface },
  { places }: Net,
): Vec3[] {
  const { stitches, ringStitches, start } = pattern;
  const corners = stitches.map(({ approximated }) => approximated);
  const centreAt = (distance: number): Vec3 => {
    const { x, y, z } = rowAt(surface, distance).value;
    return { x, y, z };
  };
  if (start === 'chain') {
    // It lies along the edge of the shape.
    const row = rowAt(surface, 0).value;
    for (const { turn } of stitches.slice(0, ringStitches)) {
      corners.push(rowPoint(row, surface.lobes, 2 * Math.PI * turn));
    }
  } else corners.push(centreAt(0));
  if (corners.length < places) corners.push(centreAt(surface.length));
  return corners;
}

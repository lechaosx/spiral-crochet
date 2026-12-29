import type { Design } from './design.ts';
import type { Operation, StitchType } from './stitches.ts';
import type { Vec3 } from './surface.ts';

/** Fewer live stitches than this cannot be worked in a spiral. */
export const MINIMUM_LIVE = 3;

/** An operation as worked: it consumes and produces consecutive stitches from the given ones on. */
export interface WorkedOperation extends Operation {
  readonly firstParent: number;
  readonly firstChild: number;
  /** Live stitches after the operation, and how many the intended surface asks for there. */
  readonly live: number;
  readonly target: number;
}

export interface Stitch {
  /** Index of the operation that made it; null in the ring. */
  readonly operation: number | null;
  /** Stitches it is worked into, by index; empty in the ring. */
  readonly parents: readonly number[];
  /** Turns of the working edge up to the middle of the stitch, counted from the ring. */
  readonly turn: number;
  /** Fabric distance of its top edge from the tip, in mm. */
  readonly distance: number;
  /** Middle of its top edge on the intended surface. */
  readonly intended: Vec3;
  /**
   * The same point where the worked stitches put it: with the row scaled to the size that its stitch
   * count gives it, and moved as far sideways as shaping around the row has brought it.
   */
  readonly approximated: Vec3;
  /**
   * Live stitches once it is worked into, or at the end if it never is, and how many the intended
   * surface asks for there. The row through `approximated` is scaled by their ratio.
   */
  readonly live: number;
  readonly target: number;
}

export interface Pattern {
  readonly stitchType: StitchType;
  readonly end: Design['shape']['end'];
  /** The first stitches, worked into the magic ring. */
  readonly ringStitches: number;
  readonly operations: readonly WorkedOperation[];
  readonly stitches: readonly Stitch[];
  /** Number of stitches in the last turn, whose height tapers off to nothing. */
  readonly taperStitches: number;
}

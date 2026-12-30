import type { Design } from './design.ts';
import { type GaugeModel, type Prediction, predictReading } from './gauge.ts';
import type { Generation } from './generate.ts';
import type { Quantity } from './material.ts';
import { idealReading, type Place, type RoundCount } from './measuring.ts';
import { interpolate } from './numerics.ts';
import { boundaryTurn, edgeAfter, roundCounts } from './progress.ts';
import { rowStitches } from './spiral.ts';

/** A size of the finished piece, and why it is not that of the shape: `mm` is the sum of the parts. */
export interface Dimension extends Prediction {
  /** The size of the shape. */
  readonly intendedMm: number;
  /**
   * What the pattern adds with the gauge of the design: it has whole stitches only, and a pattern
   * that was planned again may leave a length uncorrected.
   */
  readonly patternMm: number;
  /** What the learned gauge adds. */
  readonly gaugeMm: number;
}

type Generated = Extract<Generation, { ok: true }>;

/** The live edge whose middle is at a node; null if no row is worked there. */
function edgeAtNode({ gauge }: Design, { surface, path, pattern }: Generated, node: number) {
  const distance = surface.nodeDistances[node];
  const { distances, turns } = path;
  if (distance < gauge.rowHeight || distance > distances[distances.length - 1] + 1e-6) return null;

  const round = interpolate(distances, turns, distance) + 0.5;
  // The middle of the edge is at the node half a turn after its start.
  const passed = pattern.operations.findLastIndex(
    ({ firstParent, consumes }) =>
      boundaryTurn(pattern, firstParent + consumes) <= Math.max(0, round - 1) + 1e-9,
  );
  const { consumed, produced } = edgeAfter(pattern, passed + 1);
  return { distance, round, stitches: produced - consumed };
}

/** Stitches in the row at a node of the design; null if no row is worked there. */
export const liveStitchesAt = (
  design: Design,
  generation: Generated,
  node: number,
): number | null => edgeAtNode(design, generation, node)?.stitches ?? null;

/**
 * Predicts what will be measured with the working edge at a node of the design. `piece` is the one
 * being worked, or null for one that is not begun. Null if no row is worked at the node.
 */
export function predictDimension(
  model: GaugeModel,
  design: Design,
  generation: Generated,
  node: number,
  quantity: Quantity,
  piece: string | null = null,
): Dimension | null {
  const edge = edgeAtNode(design, generation, node);
  if (edge === null) return null;
  const { distance, round, stitches } = edge;
  const { gauge } = design;
  const { rowHeight, stitchWidth } = gauge;
  const made: RoundCount[] = [
    ...roundCounts(generation).filter((count) => count.round < round - 1e-6),
    { round, stitches },
  ];
  const drawnRound = distance / rowHeight;
  const drawn = Array.from({ length: Math.ceil(drawnRound) }, (_, i): RoundCount => {
    const at = Math.min(drawnRound, i + 1);
    return { round: at, stitches: rowStitches(generation.surface, at * rowHeight, stitchWidth) };
  });

  const at = (counts: readonly RoundCount[], rounds: number): Place => ({
    piece,
    isFlat: false,
    edge: null,
    round: rounds,
    counts,
  });
  const intendedMm = idealReading(quantity, at(drawn, drawnRound), gauge);
  const patternMm = idealReading(quantity, at(made, round), gauge) - intendedMm;
  const prediction = predictReading(model, quantity, at(made, round));
  return { ...prediction, intendedMm, patternMm, gaugeMm: prediction.mm - intendedMm - patternMm };
}

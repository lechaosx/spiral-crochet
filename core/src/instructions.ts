import type { Pattern } from './pattern.ts';
import { RECOUNT } from './progress.ts';

export type Instruction =
  | { readonly kind: 'ring'; readonly code: string; readonly count: number }
  /** The same operation repeated. */
  | {
      readonly kind: 'run';
      readonly code: string;
      readonly count: number;
      readonly firstOperation: number;
    }
  /** The live stitches were counted, and the pattern goes on from there. */
  | { readonly kind: 'recount'; readonly liveStitches: number; readonly operation: number }
  /** Applies to stitches that the runs before it already contain. */
  | { readonly kind: 'taper'; readonly stitches: number }
  | { readonly kind: 'fasten-off' }
  | { readonly kind: 'draw-closed'; readonly stitches: number };

export function toInstructions(pattern: Pattern): Instruction[] {
  const { operations, stitchType, ringStitches, taperStitches, end } = pattern;
  const instructions: Instruction[] = [
    { kind: 'ring', code: stitchType.plain.code, count: ringStitches },
  ];
  let first = 0;
  operations.forEach(({ code, live }, i) => {
    if (operations[i + 1]?.code === code) return;
    if (code === RECOUNT) instructions.push({ kind: 'recount', liveStitches: live, operation: i });
    else instructions.push({ kind: 'run', code, count: i + 1 - first, firstOperation: first });
    first = i + 1;
  });
  if (operations.length > 0) instructions.push({ kind: 'taper', stitches: taperStitches });
  instructions.push(
    end === 'open' ? { kind: 'fasten-off' } : { kind: 'draw-closed', stitches: taperStitches },
  );
  return instructions;
}

export function formatInstruction(instruction: Instruction): string {
  switch (instruction.kind) {
    case 'ring':
      return `Magic ring: ${instruction.count} ${instruction.code}`;
    case 'run':
      return instruction.count === 1
        ? instruction.code
        : `${instruction.count} ${instruction.code}`;
    case 'recount':
      return `Counted: ${instruction.liveStitches} live stitches`;
    case 'taper':
      return `Over the last ${instruction.stitches} stitches, reduce the height gradually to a slip stitch`;
    case 'fasten-off':
      return 'Fasten off';
    case 'draw-closed':
      return `Draw the yarn through the last ${instruction.stitches} stitches and pull closed`;
  }
}

export interface RoundMarker {
  readonly round: number;
  /** First stitch of the round. */
  readonly stitch: number;
}

/**
 * Round starts for finding one's way around the work, placed the way a stitch marker is moved up: a
 * round starts with the first stitch worked into the first stitch of the round before.
 */
export function roundMarkers({ operations, stitches }: Pattern): RoundMarker[] {
  const firstChild = new Map<number, number>();
  for (const { firstParent, consumes, firstChild: child } of operations) {
    for (let i = 0; i < consumes; i++) firstChild.set(firstParent + i, child);
  }
  const markers: RoundMarker[] = [];
  for (
    let stitch: number | undefined = 0;
    stitch !== undefined && stitch < stitches.length;
    stitch = firstChild.get(stitch)
  ) {
    markers.push({ round: markers.length + 1, stitch });
  }
  return markers;
}

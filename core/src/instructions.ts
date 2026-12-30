import type { Pattern, Start } from './pattern.ts';
import { RECOUNT } from './progress.ts';
import { PLAIN } from './stitches.ts';

export type Instruction =
  /** Chains to be joined into a ring. The first round is worked into them. */
  | { readonly kind: 'chain'; readonly count: number }
  /** The stitches of the first round. */
  | { readonly kind: 'ring'; readonly count: number; readonly start: Start }
  /** The same operation repeated. */
  | {
      readonly kind: 'run';
      readonly code: string;
      readonly count: number;
      readonly firstOperation: number;
    }
  /** The live stitches were counted, and the pattern goes on from there. */
  | { readonly kind: 'recount'; readonly liveStitches: number; readonly operation: number }
  /** Applies to all stitches from here to the end. */
  | { readonly kind: 'taper'; readonly stitches: number }
  | { readonly kind: 'fasten-off' }
  | { readonly kind: 'draw-closed'; readonly stitches: number };

export function toInstructions(pattern: Pattern): Instruction[] {
  const { start, operations, stitches, ringStitches, taperStitches, end } = pattern;
  const instructions: Instruction[] = [{ kind: 'ring', count: ringStitches, start }];
  if (start === 'chain') instructions.unshift({ kind: 'chain', count: ringStitches });
  // The taper starts with a whole operation, which an increase can put a stitch late.
  const untapered = stitches.length - taperStitches;
  const taper = operations.findIndex(({ firstChild }) => firstChild >= untapered);
  let first = 0;
  operations.forEach(({ code, live, firstChild }, i) => {
    if (i === taper) instructions.push({ kind: 'taper', stitches: stitches.length - firstChild });
    if (operations[i + 1]?.code === code && i + 1 !== taper) return;
    if (code === RECOUNT) instructions.push({ kind: 'recount', liveStitches: live, operation: i });
    else instructions.push({ kind: 'run', code, count: i + 1 - first, firstOperation: first });
    first = i + 1;
  });
  instructions.push(
    end === 'open' ? { kind: 'fasten-off' } : { kind: 'draw-closed', stitches: taperStitches },
  );
  return instructions;
}

/** `stitch` is the abbreviation of the stitch that the piece is worked in. */
export function formatInstruction(instruction: Instruction, stitch: string): string {
  switch (instruction.kind) {
    case 'chain':
      return `Chain ${instruction.count} and join them into a ring without twisting`;
    case 'ring':
      return instruction.start === 'chain'
        ? `${instruction.count} ${stitch}, one in each chain`
        : `Magic ring: ${instruction.count} ${stitch}`;
    case 'run': {
      const name = instruction.code === PLAIN.code ? stitch : instruction.code;
      return instruction.count === 1 ? name : `${instruction.count} ${name}`;
    }
    case 'recount':
      return `Counted: ${instruction.liveStitches} live stitches`;
    case 'taper':
      return `Over the remaining ${instruction.stitches} stitches, reduce the height gradually to a slip stitch`;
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

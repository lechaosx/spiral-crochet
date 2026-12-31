import {
  type Design,
  type Diagnostic,
  type Generation,
  generate,
  type Instruction,
  liveStitchesAt,
  type Pattern,
  PLAIN,
  roundMarkers,
  type Start,
  type StitchLabel,
  type Surface,
  toInstructions,
} from '@spiral-crochet/core';
import { asWorked, describeObject, type ObjectModel } from '../object/model.ts';
import type { ProjectContent } from '../projects/project.ts';
import type { StartsAt } from '../shape/view.ts';
import { type Spot, spotAt } from './spot.ts';

export interface Finding {
  readonly diagnostic: Diagnostic;
  /** Where to mark it; empty if it concerns the whole object. */
  readonly spots: readonly Spot[];
  /** The part of the side that it affects, if that is more than the spots. */
  readonly stretch: { readonly from: Spot; readonly to: Spot } | null;
}

export interface Line {
  readonly instruction: Instruction;
  /** Stitches around the edge after it, where it changes them. */
  readonly around: number | null;
  /** The stitches it is about, or those worked into it for a chain. */
  readonly stitches: Stretch;
}

/** Stitches that follow one another. */
export interface Stretch {
  readonly first: number;
  readonly count: number;
}

/** What is worked between two markers. Rounds without shaping are taken together. */
export interface RoundGroup {
  readonly from: number;
  readonly to: number;
  /** Stitches made in each of the rounds. */
  readonly stitches: number;
  /** The last one ends wherever the piece does. */
  readonly isLast: boolean;
  readonly lines: readonly Line[];
}

export interface PatternSummary {
  readonly lines: readonly Line[];
  readonly rounds: readonly RoundGroup[];
  /** What the instructions call the stitch. */
  readonly stitch: StitchLabel;
  readonly stitches: number;
  readonly start: Start;
  /** Stitches in the row at each point of the design; null where no row is worked. */
  readonly around: readonly (number | null)[];
  readonly object: ObjectModel;
}

export type PatternState = 'current' | 'updating' | 'old';

export interface Result {
  /** Null if the design cannot be crocheted. */
  readonly pattern: PatternSummary | null;
  readonly findings: readonly Finding[];
}

export function workOut({
  design: drawn,
  startsAt,
}: Pick<ProjectContent, 'design' | 'startsAt'>): Result {
  const design = asWorked(drawn, startsAt);
  const generation = generate(design);
  const locate = generation.ok ? locateOn(generation.surface) : locateRefused;
  return {
    pattern: generation.ok ? summarise(design, generation, startsAt) : null,
    findings: generation.diagnostics.map((diagnostic) => ({
      diagnostic,
      ...locate(diagnostic),
    })),
  };
}

type Location = Omit<Finding, 'diagnostic'>;

const NOWHERE: Location = { spots: [], stretch: null };

const spotOfNode = (node: number): Spot =>
  node === 0 ? { segment: 0, at: 0 } : { segment: node - 1, at: 1 };

function locateRefused(diagnostic: Diagnostic): Location {
  if ('segment' in diagnostic) {
    const { segment } = diagnostic;
    const stretch = { from: { segment, at: 0 }, to: { segment, at: 1 } };
    return { spots: [{ segment, at: 0.5 }], stretch };
  }
  if ('node' in diagnostic) return { spots: [spotOfNode(diagnostic.node)], stretch: null };
  return NOWHERE;
}

const locateOn =
  (surface: Surface) =>
  (diagnostic: Diagnostic): Location => {
    const at = (distance: number) => spotAt(surface, distance);
    if ('region' in diagnostic) {
      const { from, to, peak } = diagnostic.region;
      return { spots: [at(peak)], stretch: { from: at(from), to: at(to) } };
    }
    if ('distances' in diagnostic) {
      return { spots: diagnostic.distances.map(at), stretch: null };
    }
    if ('node' in diagnostic) return { spots: [spotOfNode(diagnostic.node)], stretch: null };
    return NOWHERE;
  };

function summarise(
  design: Design,
  generation: Extract<Generation, { ok: true }>,
  startsAt: StartsAt,
): PatternSummary {
  const { pattern } = generation;
  const last = design.shape.segments.length;
  const lines = toLines(pattern);
  return {
    lines,
    rounds: toRounds(pattern, lines),
    stitch: design.generation.stitch,
    stitches: pattern.stitches.length,
    start: pattern.start,
    around: Array.from({ length: last + 1 }, (_, node) => {
      if (node === 0) return pattern.ringStitches;
      const around = liveStitchesAt(design, generation, node);
      return node === last && around !== null ? pattern.taperStitches : around;
    }),
    object: describeObject(design, generation, startsAt),
  };
}

const toLines = (pattern: Pattern): Line[] =>
  toInstructions(pattern).map((instruction) => ({
    instruction,
    around:
      instruction.kind === 'run' && instruction.code !== PLAIN.code
        ? pattern.operations[instruction.firstOperation + instruction.count - 1].live
        : null,
    stitches: stitchesOf(instruction, pattern),
  }));

function stitchesOf(instruction: Instruction, { operations, stitches }: Pattern): Stretch {
  const until = (first: number, end: number) => ({ first, count: end - first });
  const total = stitches.length;
  switch (instruction.kind) {
    case 'chain':
    case 'ring':
      return until(0, instruction.count);
    case 'run': {
      const { firstOperation, count } = instruction;
      const next = operations[firstOperation + count]?.firstChild ?? total;
      return until(operations[firstOperation].firstChild, next);
    }
    case 'recount': {
      const { firstChild, live } = operations[instruction.operation];
      return until(firstChild, Math.min(total, firstChild + live));
    }
    case 'taper':
    case 'draw-closed':
      return until(total - instruction.stitches, total);
    case 'fasten-off':
      return until(total - 1, total);
  }
}

function toRounds(pattern: Pattern, lines: readonly Line[]): RoundGroup[] {
  const { operations, stitches } = pattern;
  const markers = roundMarkers(pattern);
  /** The operation that each round starts with. That of the ring comes before all others. */
  const starts = markers.map(({ stitch }) => stitches[stitch].operation ?? -1);
  const contents: Line[][] = markers.map(() => []);
  let round = 0;
  for (const { instruction } of lines) {
    if (instruction.kind !== 'run') {
      const isAtStart =
        instruction.kind === 'taper' &&
        stitches.length - instruction.stitches === markers[round + 1]?.stitch;
      if (isAtStart) round++;
      contents[round].push({
        instruction,
        around: null,
        stitches: stitchesOf(instruction, pattern),
      });
      continue;
    }
    const end = instruction.firstOperation + instruction.count;
    for (let first = instruction.firstOperation; first < end; ) {
      while (starts[round + 1] <= first) round++;
      const next = Math.min(end, starts[round + 1] ?? end);
      const around = instruction.code === PLAIN.code ? null : operations[next - 1].live;
      const part = { ...instruction, firstOperation: first, count: next - first };
      contents[round].push({ instruction: part, around, stitches: stitchesOf(part, pattern) });
      first = next;
    }
  }

  const isPlain = (part: readonly Line[]) =>
    part.length === 1 &&
    part[0].instruction.kind === 'run' &&
    part[0].instruction.code === PLAIN.code;
  const groups: RoundGroup[] = [];
  markers.forEach(({ round: number, stitch }, i) => {
    const isLast = i === markers.length - 1;
    const made = (markers[i + 1]?.stitch ?? stitches.length) - stitch;
    const before = groups.at(-1);
    const isRepeated = before?.stitches === made && isPlain(before.lines) && isPlain(contents[i]);
    if (isRepeated && !isLast) {
      const [{ instruction, stitches: covered }] = before.lines;
      if (instruction.kind !== 'run') return;
      const joined = { ...instruction, count: instruction.count + made };
      groups[groups.length - 1] = {
        ...before,
        to: number,
        lines: [
          {
            instruction: joined,
            around: null,
            stitches: { ...covered, count: covered.count + made },
          },
        ],
      };
    } else {
      groups.push({ from: number, to: number, stitches: made, isLast, lines: contents[i] });
    }
  });
  return groups;
}

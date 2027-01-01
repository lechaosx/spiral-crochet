import {
  type Design,
  type Diagnostic,
  type Generation,
  type Instruction,
  inRounds,
  inSections,
  liveStitchesAt,
  type Method,
  type Pattern,
  partNames,
  type Round,
  roundsOf,
  type Start,
  type StitchLabel,
  type Surface,
} from '@spiral-crochet/core';
import { asWorked, describeObject, type ObjectModel } from '../object/model.ts';
import { stitchesOfParts } from '../object/parts.ts';
import type { StartsAt } from '../shape/view.ts';
import { type Asked, type Offer, patternOf } from './rest.ts';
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
  /** Rounds that begin with it, where the pattern is split by them. */
  readonly rounds: { readonly from: number; readonly to: number } | null;
  /** Stitches around once it is worked. Split by round it stands where a round ends, and at a chain. */
  readonly around: number | null;
  /** The round that ends with it does not go all the way around. */
  readonly isCutShort: boolean;
  /** The stitches it is about, or those worked into it for a chain. */
  readonly stitches: Stretch;
}

/** Stitches that follow one another. */
export interface Stretch {
  readonly first: number;
  readonly count: number;
}

/** The lines that begin in one part of the object. */
export interface Section {
  readonly name: string;
  /** Stitches of the part. Split by round, the last of its lines can go on into the next part. */
  readonly count: number;
  readonly lines: readonly Line[];
}

export interface PatternSummary {
  readonly method: Method;
  readonly sections: readonly Section[];
  /** The same split by round. */
  readonly byRound: readonly Section[];
  /** Whether a round ends with a decrease that takes its own first stitch as well. */
  readonly takesOwnFirst: boolean;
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
  /** The pattern as it can be taken. */
  readonly offer: Offer | null;
  readonly findings: readonly Finding[];
}

export function workOut(asked: Asked): Result {
  const { design: drawn, startsAt } = asked;
  const design = asWorked(drawn, startsAt);
  const { generation, offer } = patternOf(asked);
  const locate = generation.ok ? locateOn(generation.surface) : locateRefused;
  return {
    pattern: generation.ok ? summarise(design, generation, startsAt) : null,
    offer,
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
  const object = describeObject(generation, startsAt);
  const names = partNames(design.shape);
  const rounds = roundsOf(pattern);
  const parts = stitchesOfParts(object, names.length);
  const starts = parts
    .slice(1)
    .map(({ first }) => pattern.stitches[first]?.operation ?? pattern.operations.length);
  return {
    method: design.generation.method,
    sections: withNames(names, parts, inSections(pattern, starts), (instruction) =>
      toLine(pattern, instruction),
    ),
    byRound: toRounds(pattern, rounds, names, parts, starts),
    takesOwnFirst: rounds.some((round) => round.takesOwnFirst),
    stitch: design.generation.stitch,
    stitches: pattern.stitches.length,
    start: pattern.start,
    around: Array.from({ length: last + 1 }, (_, node) => {
      if (node === 0) return pattern.ringStitches;
      const around = liveStitchesAt(design, generation, node);
      return node === last && around !== null ? pattern.taperStitches : around;
    }),
    object,
  };
}

function withNames<T>(
  names: readonly string[],
  parts: readonly Stretch[],
  contents: readonly (readonly T[])[],
  toLines: (one: T) => Line | Line[],
): Section[] {
  return contents.flatMap((own, i) =>
    own.length === 0
      ? []
      : [{ name: names[i], count: parts[i].count, lines: own.flatMap(toLines) }],
  );
}

function aroundAfter(instruction: Instruction, { operations }: Pattern): number | null {
  switch (instruction.kind) {
    case 'chain':
    case 'ring':
      return instruction.count;
    case 'work':
      return operations[instruction.firstOperation + instruction.operations - 1].live;
    default:
      return null;
  }
}

const toLine = (pattern: Pattern, instruction: Instruction): Line => ({
  instruction,
  rounds: null,
  around: aroundAfter(instruction, pattern),
  isCutShort: false,
  stitches: stitchesOf(instruction, pattern),
});

function toRounds(
  pattern: Pattern,
  rounds: readonly Round[],
  names: readonly string[],
  parts: readonly Stretch[],
  starts: readonly number[],
): Section[] {
  const groups = inRounds(pattern, starts);
  const contents = names.map((_, i) => groups.filter(({ section }) => section === i));
  return withNames(names, parts, contents, ({ from, to, stitches, instructions }) => {
    // Pulling the end closed says nothing about the stitches of the round before it.
    const last = instructions.findLastIndex(({ kind }) => kind === 'work' || kind === 'ring');
    return instructions.map((instruction, i) => {
      const line = toLine(pattern, instruction);
      return {
        ...line,
        rounds: i === 0 ? { from, to } : null,
        around: i === last ? stitches : instruction.kind === 'chain' ? line.around : null,
        isCutShort: i === last && !rounds[to - 1].isWhole,
      };
    });
  });
}

function stitchesOf(instruction: Instruction, { operations, stitches }: Pattern): Stretch {
  const until = (first: number, end: number) => ({ first, count: end - first });
  const total = stitches.length;
  switch (instruction.kind) {
    case 'chain':
    case 'ring':
      return until(0, instruction.count);
    case 'work': {
      const { firstOperation } = instruction;
      const next = operations[firstOperation + instruction.operations]?.firstChild ?? total;
      return until(operations[firstOperation].firstChild, next);
    }
    case 'recount': {
      const { firstChild, live } = operations[instruction.operation];
      return until(firstChild, Math.min(total, firstChild + live));
    }
    case 'draw-closed':
      return until(total - instruction.stitches, total);
  }
}

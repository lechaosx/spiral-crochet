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
  /** Stitches around once it is worked. Split by round it stands where a round ends. */
  readonly around: number | null;
  /** The round that ends with it does not go all the way around. */
  readonly isCutShort: boolean;
  /** The stitches that it makes. */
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
  /** Stitches on the edge once all is worked. */
  readonly stitchesLeft: number;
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
    stitchesLeft: pattern.stitchesLeft,
    around: Array.from({ length: last + 1 }, (_, node) => {
      if (node === 0) return pattern.ringStitches;
      const around = liveStitchesAt(design, generation, node);
      return node === last && around !== null ? pattern.stitchesLeft : around;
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

const aroundAfter = (instruction: Instruction, { operations }: Pattern): number =>
  instruction.kind === 'begin'
    ? instruction.count
    : operations[instruction.firstOperation + instruction.operations - 1].live;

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
  return withNames(names, parts, contents, ({ from, to, stitches, instructions }) =>
    instructions.map((instruction, i) => {
      const isLast = i === instructions.length - 1;
      return {
        ...toLine(pattern, instruction),
        rounds: i === 0 ? { from, to } : null,
        around: isLast ? stitches : null,
        isCutShort: isLast && !rounds[to - 1].isWhole,
      };
    }),
  );
}

function stitchesOf(instruction: Instruction, { operations, stitches }: Pattern): Stretch {
  if (instruction.kind === 'begin') return { first: 0, count: instruction.count };
  const { firstOperation } = instruction;
  const first = operations[firstOperation].firstChild;
  const next = operations[firstOperation + instruction.operations]?.firstChild ?? stitches.length;
  return { first, count: next - first };
}

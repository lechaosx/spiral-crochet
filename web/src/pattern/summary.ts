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
import { followed, type Plan } from '../projects/work.ts';
import type { StartsAt } from '../shape/view.ts';
import { type Asked, type Held, patternOf, restored } from './rest.ts';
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
  /** The rounds that are worked so, where the pattern is split by them. */
  readonly rounds: { readonly from: number; readonly to: number } | null;
  /** It is the last round, and does not go all the way around. */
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
  /** Operations that the parts of the object begin with, apart from the first one. */
  readonly starts: readonly number[];
  /** The stitches of each part of the object. */
  readonly parts: readonly Stretch[];
  readonly sections: readonly Section[];
  /** The same split by round. */
  readonly byRound: readonly Section[];
  /** Whether a round ends with a decrease that takes its own first stitch as well. */
  readonly takesOwnFirst: boolean;
  /** What the instructions call the stitch. */
  readonly stitch: StitchLabel;
  readonly stitches: number;
  /** Stitches in the row at each point of the design; null where no row is worked. */
  readonly around: readonly (number | null)[];
  readonly object: ObjectModel;
}

export type PatternState = 'current' | 'updating' | 'old';

export interface Result {
  /** Of an object that is begun and cannot be crocheted as it is drawn, the one that is followed. */
  readonly pattern: PatternSummary | null;
  /** What to follow from now on. Null if the object cannot be crocheted as it is drawn. */
  readonly plan: Omit<Plan, 'content'> | null;
  readonly findings: readonly Finding[];
}

export function workOut(asked: Asked): Result {
  const { design, startsAt, work } = asked;
  const { generation, plan, held } = patternOf(asked);
  const locate = generation.ok ? locateOn(generation.surface) : locateRefused;
  const findings = generation.diagnostics.map((diagnostic) => ({
    diagnostic,
    ...locate(diagnostic),
  }));
  if (generation.ok && plan !== null) {
    const pattern = summarise(design, generation, startsAt, held);
    return { pattern, plan: { ...plan, starts: pattern.starts }, findings };
  }
  if (!work) return { pattern: null, plan: null, findings };
  const current = followed(work);
  const before = restored(current);
  const { content } = current;
  const pattern = before.ok
    ? summarise(content.design, before, content.startsAt, {
        plan: current,
        operations: Number.POSITIVE_INFINITY,
      })
    : null;
  return { pattern, plan: null, findings };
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
  drawn: Design,
  generation: Extract<Generation, { ok: true }>,
  startsAt: StartsAt,
  held: Held | null,
): PatternSummary {
  const design = asWorked(drawn, startsAt);
  const { pattern } = generation;
  const last = design.shape.segments.length;
  const object = describeObject(generation, startsAt);
  const names = partNames(design.shape);
  const rounds = roundsOf(pattern);
  const { operations, stitches } = pattern;
  const drawnStarts = stitchesOfParts(object, names.length)
    .slice(1)
    .map(({ first }) => stitches[first]?.operation ?? operations.length);
  const starts = held === null ? drawnStarts : keepStarts(drawnStarts, held);
  const firsts = [0, ...starts.map((start) => operations[start]?.firstChild ?? stitches.length)];
  const parts = firsts.map((first, i) => ({
    first,
    count: (firsts[i + 1] ?? stitches.length) - first,
  }));
  return {
    method: design.generation.method,
    starts,
    parts,
    sections: withNames(names, parts, inSections(pattern, starts), (instruction) =>
      toLine(pattern, instruction),
    ),
    byRound: toRounds(pattern, rounds, names, parts, starts),
    takesOwnFirst: rounds.some((round) => round.takesOwnFirst),
    stitch: design.generation.stitch,
    stitches: pattern.stitches.length,
    around: Array.from({ length: last + 1 }, (_, node) => {
      if (node === 0) return pattern.ringStitches;
      const around = liveStitchesAt(design, generation, node);
      return node === last && around !== null ? pattern.stitchesLeft : around;
    }),
    object,
  };
}

/**
 * What is made belongs to the parts that it was made for. Its last round can lie beyond their end, and
 * so in a part that was added since.
 */
const keepStarts = (starts: readonly number[], { plan, operations }: Held): readonly number[] =>
  starts.map((start, i) =>
    plan.starts[i] < operations ? plan.starts[i] : Math.max(start, operations),
  );

function withNames<T>(
  names: readonly string[],
  parts: readonly Stretch[],
  contents: readonly (readonly T[])[],
  toLine: (one: T) => Line,
): Section[] {
  return contents.flatMap((own, i) =>
    own.length === 0 ? [] : [{ name: names[i], count: parts[i].count, lines: own.map(toLine) }],
  );
}

const toLine = (pattern: Pattern, instruction: Instruction): Line => ({
  instruction,
  rounds: null,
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
  return withNames(names, parts, contents, ({ from, to, stitches, instruction }) => ({
    ...toLine(pattern, instruction),
    rounds: { from, to },
    isCutShort: !rounds[to - 1].isWhole,
    stitches: { first: rounds[from - 1].stitch, count: (to - from + 1) * stitches },
  }));
}

function stitchesOf(instruction: Instruction, { operations, stitches }: Pattern): Stretch {
  if (instruction.kind === 'begin') return { first: 0, count: instruction.count };
  const { firstOperation } = instruction;
  const first = operations[firstOperation].firstChild;
  const next = operations[firstOperation + instruction.operations]?.firstChild ?? stitches.length;
  return { first, count: next - first };
}

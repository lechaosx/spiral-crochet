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
  stackedShare,
  wordsOf,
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
  /** Stitches around the edge after it, or in each of the rounds that end with it. */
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
  readonly lines: readonly Line[];
}

/** What tells one pattern of a design from another. */
export interface PatternMeasures {
  /** How far the stitches lie off the drawn shape, sideways in mm: at most, and as a mean square. */
  readonly furthest: number;
  readonly typical: number;
  readonly stitches: number;
  /** Steps that are written, each once however often it is repeated. */
  readonly steps: number;
  /** The same where the pattern is split by round. */
  readonly stepsByRound: number;
  /** Part of the increases and decreases right above one of the round below. Null without any. */
  readonly stacked: number | null;
  /** The furthest that a stitch is pushed along its row, in stitches. */
  readonly lean: number;
}

export interface PatternSummary {
  readonly method: Method;
  readonly measures: PatternMeasures;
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
  const object = describeObject(design, generation, startsAt);
  const names = partNames(design.shape);
  const rounds = roundsOf(pattern);
  const starts = stitchesOfParts(object, names.length)
    .slice(1)
    .map(({ first }) => pattern.stitches[first]?.operation ?? pattern.operations.length);
  const sections = withNames(names, inSections(pattern, starts), (instruction) =>
    toLine(pattern, instruction),
  );
  const byRound = toRounds(pattern, rounds, names, starts);
  const { outside } = object.stitches;
  return {
    method: design.generation.method,
    measures: {
      furthest: Math.abs(outside[object.furthest]),
      typical: Math.sqrt(outside.reduce((sum, mm) => sum + mm * mm, 0) / outside.length),
      stitches: pattern.stitches.length,
      steps: stepsIn(sections),
      stepsByRound: stepsIn(byRound),
      stacked: stackedShare(pattern),
      lean: generation.lean,
    },
    sections,
    byRound,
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

const stepsIn = (sections: readonly Section[]): number =>
  sections
    .flatMap(({ lines }) => lines)
    .reduce(
      (sum, { instruction }) =>
        sum +
        (instruction.kind === 'work'
          ? wordsOf(instruction.phrases, '').filter(({ operation }) => operation !== null).length
          : 1),
      0,
    );

function withNames<T>(
  names: readonly string[],
  contents: readonly (readonly T[])[],
  toLines: (one: T) => Line | Line[],
): Section[] {
  return contents.flatMap((own, i) =>
    own.length === 0 ? [] : [{ name: names[i], lines: own.flatMap(toLines) }],
  );
}

const toLine = (pattern: Pattern, instruction: Instruction): Line => ({
  instruction,
  rounds: null,
  around:
    instruction.kind === 'work'
      ? pattern.operations[instruction.firstOperation + instruction.operations - 1].live
      : null,
  isCutShort: false,
  stitches: stitchesOf(instruction, pattern),
});

function toRounds(
  pattern: Pattern,
  rounds: readonly Round[],
  names: readonly string[],
  starts: readonly number[],
): Section[] {
  const groups = inRounds(pattern, starts);
  const contents = names.map((_, i) => groups.filter(({ section }) => section === i));
  return withNames(names, contents, ({ from, to, stitches, instructions }) => {
    // What is left to do once the round is worked says nothing about its stitches.
    const last = instructions.findLastIndex(({ kind }) => kind === 'work' || kind === 'ring');
    return instructions.map((instruction, i) => ({
      ...toLine(pattern, instruction),
      rounds: i === 0 ? { from, to } : null,
      around: i === last ? stitches : null,
      isCutShort: i === last && !rounds[to - 1].isWhole,
    }));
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
    case 'taper':
    case 'draw-closed':
      return until(total - instruction.stitches, total);
    case 'fasten-off':
      return until(total - 1, total);
  }
}

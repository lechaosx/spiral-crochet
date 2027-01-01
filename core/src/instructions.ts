import type { Pattern, WorkedOperation } from './pattern.ts';
import { type Folded, foldRepeats } from './repeats.ts';
import { PLAIN } from './stitches.ts';

/** Operations as they are written: the same one several times, or a part that is repeated. */
export type Phrase = Run | { readonly body: readonly Phrase[]; readonly times: number };

export interface Run {
  readonly code: string;
  readonly count: number;
}

/** Operations one after another, from the first one on. */
export interface Work {
  readonly kind: 'work';
  readonly phrases: readonly Phrase[];
  readonly firstOperation: number;
  readonly operations: number;
}

/** Work, or the stitches of the first round. */
export type Instruction = Work | { readonly kind: 'begin'; readonly count: number };

type Codes = readonly Pick<WorkedOperation, 'code'>[];

/** A run of plain stitches and the shaping after it. Either can be missing. */
type Step = readonly Run[];

export type Repeated = Exclude<Phrase, Run>;

/** The instructions one below the other, each with one step or with steps that are repeated. */
export const toInstructions = (pattern: Pattern): Instruction[] => inSections(pattern, []).flat();

/**
 * The instructions of every section of a pattern. All but the first section begin with the given
 * operations, and nothing is repeated from one into the next.
 */
export const inSections = (
  { operations, ringStitches }: { operations: Codes; ringStitches: number },
  starts: readonly number[],
): Instruction[][] => {
  const known = new Map<string, Step>();
  return [0, ...starts].map((from, section) => {
    const until = Math.min(starts[section] ?? operations.length, operations.length);
    let written = from;
    const work = foldRepeats(stepsOf(operations, from, until, known)).map((folded) => {
      const phrases = phrasesOf([folded]);
      const instruction = workOf(phrases, written);
      written += instruction.operations;
      return instruction;
    });
    return section === 0 ? [{ kind: 'begin', count: ringStitches }, ...work] : work;
  });
};

const workOf = (phrases: readonly Phrase[], firstOperation: number): Work => ({
  ...{ kind: 'work', phrases, firstOperation },
  operations: operationsIn(phrases),
});

/** One instruction for operations that follow one another, from the first number to before the last. */
export const instructionFor = (operations: Codes, from: number, until: number): Work =>
  workOf(phrasesOf(foldRepeats(stepsOf(operations, from, until, new Map()))), from);

/** Equal steps are one and the same object, which is kept in `known`. */
function stepsOf(operations: Codes, from: number, until: number, known: Map<string, Step>): Step[] {
  const steps: Step[] = [];
  let at = from;
  const readRun = (code: string): Run[] => {
    const first = at;
    while (at < until && operations[at].code === code) at++;
    return at > first ? [{ code, count: at - first }] : [];
  };
  while (at < until) {
    const plain = readRun(PLAIN.code);
    const step = [...plain, ...(at < until ? readRun(operations[at].code) : [])];
    const name = step.map(({ code, count }) => `${count} ${code}`).join();
    const same = known.get(name) ?? step;
    known.set(name, same);
    steps.push(same);
  }
  return steps;
}

const phrasesOf = (folded: readonly Folded<Step>[]): Phrase[] =>
  folded.flatMap((one): readonly Phrase[] =>
    'item' in one ? one.item : [{ body: phrasesOf(one.body), times: one.times }],
  );

export const operationsIn = (phrases: readonly Phrase[]): number =>
  phrases.reduce(
    (sum, one) => sum + ('code' in one ? one.count : one.times * operationsIn(one.body)),
    0,
  );

/** The steps in what is written, and the repeats between them. */
export function partsOf(phrases: readonly Phrase[]): (readonly Run[] | Repeated)[] {
  const parts: (Run[] | Repeated)[] = [];
  for (const phrase of phrases) {
    const before = parts.at(-1);
    if (!('code' in phrase)) parts.push(phrase);
    else if (Array.isArray(before) && isPlain(before) && phrase.code !== PLAIN.code) {
      before.push(phrase);
    } else parts.push([phrase]);
  }
  return parts;
}

const isPlain = (step: Step) => step.every(({ code }) => code === PLAIN.code);

const isStep = (part: Step | Repeated): part is Step => Array.isArray(part);

/**
 * Finds the step that an operation belongs to in what is written, both by their numbers from 0. That of
 * the step is the one that `wordsOf` gives it.
 */
export function stepAt(phrases: readonly Phrase[], operation: number): number {
  let from = 0;
  for (const part of partsOf(phrases)) {
    const count = operationsIn(isStep(part) ? part : [part]);
    const within = operation - from;
    if (within < count) {
      return isStep(part) ? from : from + stepAt(part.body, within % (count / part.times));
    }
    from += count;
  }
  throw new Error(`There is no operation ${operation}`);
}

export interface Words {
  readonly text: string;
  /** The first operation that a step stands for, or null for what is written around the steps. */
  readonly operation: number | null;
}

/** What is written, step by step. `stitch` is the abbreviation of the plain stitch. */
export function wordsOf(phrases: readonly Phrase[], stitch: string, from = 0): Words[] {
  let at = from;
  return partsOf(phrases).flatMap((part, i) => {
    const operation = at;
    at += operationsIn(isStep(part) ? part : [part]);
    const words = isStep(part)
      ? [{ text: part.map((run) => formatRun(run, stitch)).join(', '), operation }]
      : [
          { text: '[', operation: null },
          ...wordsOf(part.body, stitch, operation),
          { text: `] × ${part.times}`, operation: null },
        ];
    return i === 0 ? words : [{ text: ', ', operation: null }, ...words];
  });
}

const COUNTS = new Intl.NumberFormat('en');

/** A count with its thousands set apart. */
export const formatCount = (count: number): string => COUNTS.format(count);

function formatRun({ code, count }: Run, stitch: string): string {
  const name = code === PLAIN.code ? stitch : code;
  return count === 1 ? name : `${formatCount(count)} ${name}`;
}

/** `stitch` is the abbreviation of the stitch that the piece is worked in. */
export function formatInstruction(instruction: Instruction, stitch: string): string {
  switch (instruction.kind) {
    case 'begin':
      return formatRun({ code: PLAIN.code, count: instruction.count }, stitch);
    case 'work':
      return wordsOf(instruction.phrases, stitch)
        .map(({ text }) => text)
        .join('');
  }
}

export interface Round {
  readonly round: number;
  /** The first stitch, the operation that makes it, which the first round has none of, and how many. */
  readonly stitch: number;
  readonly operation: number | null;
  readonly stitches: number;
  /** The last round can end before all of the one below is worked into. */
  readonly isWhole: boolean;
  /** Whether it ends with a decrease that finds one stitch below, and takes its own first as well. */
  readonly takesOwnFirst: boolean;
}

/**
 * A way to read a pattern that has no rounds: one ends once every stitch of the round below has been
 * worked into. A decrease that takes the last of them together with the first stitch of the next
 * round belongs to the round that it begins in.
 */
export function roundsOf({ operations, stitches }: Pattern): Round[] {
  const starts: { stitch: number; operation: number | null }[] = [{ stitch: 0, operation: null }];
  let below = 0;
  operations.forEach(({ firstParent, firstChild }, operation) => {
    if (firstParent < below) return;
    below = firstChild;
    starts.push({ stitch: firstChild, operation });
  });
  return starts.map(({ stitch, operation }, i) => {
    const next = starts[i + 1];
    const last = operations[(next?.operation ?? operations.length) - 1];
    const isRing = operation === null || last === undefined;
    const usedUp = isRing ? stitch : last.firstParent + last.consumes;
    return {
      round: i + 1,
      stitch,
      operation,
      stitches: (next?.stitch ?? stitches.length) - stitch,
      isWhole: usedUp >= stitch,
      takesOwnFirst: !isRing && usedUp > stitch,
    };
  });
}

/** A round, or several that are worked alike one after another and have no shaping. */
export interface RoundInstructions {
  readonly from: number;
  readonly to: number;
  /** Stitches made in each of the rounds. */
  readonly stitches: number;
  /** The section that they begin in. */
  readonly section: number;
  /** What is worked in every one of them, by the operations of the first. */
  readonly instruction: Instruction;
}

/**
 * The instructions round by round, with repeats inside of a round. Sections begin with the given
 * operations, as in `inSections`, and rounds of different ones are not taken together.
 */
export function inRounds(pattern: Pattern, sections: readonly number[] = []): RoundInstructions[] {
  const { operations, ringStitches } = pattern;
  const groups: RoundInstructions[] = [];
  const rounds = roundsOf(pattern);
  rounds.forEach(({ round, stitches, operation }, i) => {
    const instruction: Instruction =
      operation === null
        ? { kind: 'begin', count: ringStitches }
        : instructionFor(operations, operation, rounds[i + 1]?.operation ?? operations.length);
    const section = operation === null ? 0 : sections.filter((start) => start <= operation).length;
    const before = groups.at(-1);
    const isAlike =
      before?.stitches === stitches &&
      before.section === section &&
      isWithoutShaping(before.instruction) &&
      isWithoutShaping(instruction);
    if (isAlike) groups[groups.length - 1] = { ...before, to: round };
    else groups.push({ from: round, to: round, stitches, section, instruction });
  });
  return groups;
}

const isWithoutShaping = (instruction: Instruction): boolean =>
  instruction.kind === 'work' &&
  instruction.phrases.every((phrase) => 'code' in phrase && phrase.code === PLAIN.code);

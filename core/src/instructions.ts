import type { Pattern, Start, WorkedOperation } from './pattern.ts';
import { RECOUNT } from './progress.ts';
import { type Folded, foldRepeats } from './repeats.ts';
import { PLAIN } from './stitches.ts';

/** Operations as they are written: the same one several times, or a part that is repeated. */
export type Phrase = Run | { readonly body: readonly Phrase[]; readonly times: number };

export interface Run {
  readonly code: string;
  readonly count: number;
}

export type Instruction =
  /** Chains to be joined into a ring. The first round is worked into them. */
  | { readonly kind: 'chain'; readonly count: number }
  /** The stitches of the first round. */
  | { readonly kind: 'ring'; readonly count: number; readonly start: Start }
  /** Operations one after another, from the first one on. */
  | {
      readonly kind: 'work';
      readonly phrases: readonly Phrase[];
      readonly firstOperation: number;
      readonly operations: number;
    }
  /** The live stitches were counted, and the pattern goes on from there. */
  | { readonly kind: 'recount'; readonly liveStitches: number; readonly operation: number }
  /** Applies to all stitches from here to the end. */
  | { readonly kind: 'taper'; readonly stitches: number }
  | { readonly kind: 'fasten-off' }
  | { readonly kind: 'draw-closed'; readonly stitches: number };

/** A run of plain stitches and the shaping after it. Either can be missing. */
type Step = readonly Run[];

type Repeated = Exclude<Phrase, Run>;

/** The instructions one below the other, each with one step or with steps that are repeated. */
export const toInstructions = (pattern: Pattern): Instruction[] => inSections(pattern, []).flat();

/**
 * The instructions of every section of a pattern. All but the first section begin with the given
 * operations, and nothing is repeated from one into the next.
 */
export const inSections = (pattern: Pattern, starts: readonly number[]): Instruction[][] =>
  write(pattern, starts, (steps) => foldRepeats(steps).map((folded) => phrasesOf([folded])));

/** `arrange` divides steps that follow one another into lines. */
function write(
  pattern: Pattern,
  starts: readonly number[],
  arrange: (steps: readonly Step[]) => readonly (readonly Phrase[])[],
): Instruction[][] {
  const { start, operations, stitches, ringStitches, taperStitches, end } = pattern;
  const sections: Instruction[][] = [[], ...starts.map(() => [])];
  let section = 0;
  const add = (instruction: Instruction) => sections[section].push(instruction);
  if (start === 'chain') add({ kind: 'chain', count: ringStitches });
  add({ kind: 'ring', count: ringStitches, start });

  // The taper starts with a whole operation, which an increase can put a stitch late.
  const untapered = stitches.length - taperStitches;
  const taper = operations.findIndex(({ firstChild }) => firstChild >= untapered);
  const known = new Map<string, Step>();
  let written = 0;
  const writeUntil = (until: number) => {
    for (const phrases of arrange(stepsOf(operations, written, until, known))) {
      const count = operationsIn(phrases);
      add({ kind: 'work', phrases, firstOperation: written, operations: count });
      written += count;
    }
  };
  operations.forEach(({ code, live, firstChild }, i) => {
    if (i === taper || code === RECOUNT || starts[section] === i) writeUntil(i);
    while (starts[section] === i) section++;
    if (i === taper) add({ kind: 'taper', stitches: stitches.length - firstChild });
    if (code !== RECOUNT) return;
    add({ kind: 'recount', liveStitches: live, operation: i });
    written = i + 1;
  });
  writeUntil(operations.length);
  add(end === 'open' ? { kind: 'fasten-off' } : { kind: 'draw-closed', stitches: taperStitches });
  return sections;
}

/** Equal steps are one and the same object, which is kept in `known`. */
function stepsOf(
  operations: readonly WorkedOperation[],
  from: number,
  until: number,
  known: Map<string, Step>,
): Step[] {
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

const operationsIn = (phrases: readonly Phrase[]): number =>
  phrases.reduce(
    (sum, one) => sum + ('code' in one ? one.count : one.times * operationsIn(one.body)),
    0,
  );

/** The steps in what is written, and the repeats between them. */
function partsOf(phrases: readonly Phrase[]): (Step | Repeated)[] {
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

export interface PlaceInPhrases {
  readonly run: Run;
  /** Which one of the run it is, from 1. */
  readonly nth: number;
  /** The run with the shaping after it, or the shaping with the run before it. */
  readonly step: Step;
  /** The first operation that the words of the step stand for, as in `wordsOf`. */
  readonly stepAt: number;
  /** Which time every repeat around it is at, from the outermost to the innermost. */
  readonly times: readonly { readonly nth: number; readonly of: number }[];
}

/** Finds an operation in what is written, by its number from 0. */
export function placeOf(phrases: readonly Phrase[], operation: number): PlaceInPhrases {
  let from = 0;
  for (const part of partsOf(phrases)) {
    const count = operationsIn(isStep(part) ? part : [part]);
    const within = operation - from;
    if (within >= count) {
      from += count;
      continue;
    }
    if (isStep(part)) {
      const [first, second] = part;
      const isFirst = within < first.count;
      const [run, before] = isFirst ? [first, 0] : [second, first.count];
      return { run, nth: within - before + 1, step: part, stepAt: from, times: [] };
    }
    const once = count / part.times;
    const inner = placeOf(part.body, within % once);
    const time = { nth: Math.floor(within / once) + 1, of: part.times };
    return { ...inner, stepAt: from + inner.stepAt, times: [time, ...inner.times] };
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

function formatRun({ code, count }: Run, stitch: string): string {
  const name = code === PLAIN.code ? stitch : code;
  return count === 1 ? name : `${count} ${name}`;
}

/** `stitch` is the abbreviation of the stitch that the piece is worked in. */
export const formatPhrases = (phrases: readonly Phrase[], stitch: string): string =>
  wordsOf(phrases, stitch)
    .map(({ text }) => text)
    .join('');

export function formatInstruction(instruction: Instruction, stitch: string): string {
  switch (instruction.kind) {
    case 'chain':
      return `Chain ${instruction.count} and join them into a ring without twisting`;
    case 'ring':
      return instruction.start === 'chain'
        ? `${instruction.count} ${stitch}, one in each chain`
        : `Magic ring: ${instruction.count} ${stitch}`;
    case 'work':
      return formatPhrases(instruction.phrases, stitch);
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
  operations.forEach(({ firstParent, firstChild, consumes }, operation) => {
    if (firstParent < below || consumes === 0 || firstChild === stitches.length) return;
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
      takesOwnFirst: !isRing && last.produces > 0 && usedUp > stitch,
    };
  });
}

/** What is worked between two passes of the marker. Rounds without shaping are taken together. */
export interface RoundInstructions {
  readonly from: number;
  readonly to: number;
  /** Stitches made in each of the rounds. */
  readonly stitches: number;
  /** The section that they begin in. */
  readonly section: number;
  readonly instructions: readonly Instruction[];
}

/**
 * The instructions round by round, with repeats inside of a round. Sections begin with the given
 * operations, as in `inSections`, and rounds of different ones are not taken together.
 */
export function inRounds(pattern: Pattern, sections: readonly number[] = []): RoundInstructions[] {
  const rounds = roundsOf(pattern);
  const starts = rounds.flatMap(({ operation }) => operation ?? []);
  const contents = write(pattern, starts, (steps) =>
    steps.length === 0 ? [] : [phrasesOf(foldRepeats(steps))],
  );
  const groups: RoundInstructions[] = [];
  rounds.forEach(({ round, stitches, operation }, i) => {
    const instructions = contents[i];
    const section = operation === null ? 0 : sections.filter((start) => start <= operation).length;
    const [before, work] = [groups.at(-1), plainWork(instructions)];
    const isAlike = before?.stitches === stitches && before.section === section;
    const workBefore = isAlike ? plainWork(before.instructions) : null;
    if (before === undefined || work === null || workBefore === null) {
      groups.push({ from: round, to: round, stitches, section, instructions });
      return;
    }
    const joined = {
      ...workBefore,
      phrases: [{ body: work.phrases, times: round - before.from + 1 }],
      operations: workBefore.operations + work.operations,
    };
    groups[groups.length - 1] = { ...before, to: round, instructions: [joined] };
  });
  return groups;
}

/** The only instruction of a round, if that has no shaping. */
function plainWork([one, ...others]: readonly Instruction[]) {
  if (one?.kind !== 'work' || others.length > 0 || one.phrases.length > 1) return null;
  const [phrase] = one.phrases;
  const run = 'code' in phrase ? phrase : phrase.body[0];
  return 'code' in run && run.code === PLAIN.code ? one : null;
}

import { formatInstruction, type Instruction, wordsOf } from '@spiral-crochet/core';
import { unbroken } from './text.ts';

interface WordsProps {
  readonly instruction: Instruction;
  /** What the plain stitch is called. */
  readonly abbreviation: string;
  /** The operation that a marked part of it begins with, as `wordsOf` counts them. */
  readonly marked?: number | null;
}

/** An instruction, in which a count is never parted from what it counts. */
export function Words({ instruction, abbreviation, marked = null }: WordsProps) {
  if (instruction.kind !== 'work') return unbroken(formatInstruction(instruction, abbreviation));
  const words = wordsOf(instruction.phrases, abbreviation);
  // Where there is one only, the mark of the whole says as much.
  const hasSeveral = words.filter(({ operation }) => operation !== null).length > 1;
  return words.map(({ text, operation }, i) =>
    operation === null ? (
      unbroken(text)
    ) : (
      <span
        key={i}
        className={hasSeveral && operation === marked ? 'phrase marked' : 'phrase'}
        data-operation={operation}
      >
        <Coloured text={unbroken(text)} />
      </span>
    ),
  );
}

/** Increases and decreases have the colours that they have on the object. */
const Coloured = ({ text }: { readonly text: string }) =>
  text.split(/((?:\d+\u00a0)?(?:INC|DEC))$/).map((words, i) =>
    i === 1 ? (
      <span key={i} className={words.endsWith('INC') ? 'inc' : 'dec'}>
        {words}
      </span>
    ) : (
      words
    ),
  );

import { useState } from 'react';
import type { Asked } from './rest.ts';
import type { PatternSummary, Result } from './summary.ts';
import { type Latest, useWorker } from './use-worker.ts';

export interface LatestResult extends Omit<Latest<Asked, Result>, 'answer'> {
  readonly result: Result | null;
  readonly isCurrent: boolean;
  /** The last pattern that could be made. */
  readonly pattern: PatternSummary | null;
}

const openWorker = () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });

/** Works out the pattern of a design in the background. Null asks for nothing. */
export function useResult(asked: Asked | null): LatestResult {
  const { answer, ...latest } = useWorker<Asked, Result>(asked, openWorker);
  const [pattern, setPattern] = useState<PatternSummary | null>(null);
  const made = answer?.pattern ?? pattern;
  if (made !== pattern) setPattern(made);
  return { ...latest, result: answer, pattern: made, isCurrent: latest.of === asked };
}

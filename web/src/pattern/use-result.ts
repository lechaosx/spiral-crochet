import { useState } from 'react';
import type { ProjectContent } from '../projects/project.ts';
import type { PatternSummary, Result } from './summary.ts';
import { type Latest, useWorker } from './use-worker.ts';

export interface LatestResult extends Omit<Latest<ProjectContent, Result>, 'answer'> {
  readonly result: Result | null;
  readonly isCurrent: boolean;
  /** The last pattern that could be made. */
  readonly pattern: PatternSummary | null;
}

const openWorker = () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });

/** Works out the pattern of a design in the background. */
export function useResult(content: ProjectContent): LatestResult {
  const { answer, ...latest } = useWorker<ProjectContent, Result>(content, openWorker);
  const [pattern, setPattern] = useState<PatternSummary | null>(null);
  const made = answer?.pattern ?? pattern;
  if (made !== pattern) setPattern(made);
  return { ...latest, result: answer, pattern: made, isCurrent: latest.of === content };
}

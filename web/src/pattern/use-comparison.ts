import { useMemo } from 'react';
import type { ProjectContent } from '../projects/project.ts';
import type { Compared, Comparison } from './compare.ts';
import { useWorker } from './use-worker.ts';

const openWorker = () =>
  new Worker(new URL('./compare-worker.ts', import.meta.url), { type: 'module' });

export interface LatestComparison {
  readonly comparison: Comparison | null;
  readonly isCurrent: boolean;
  readonly hasFailed: boolean;
}

/** Compares the ways to make a pattern of a design in the background, once that is wanted. */
export function useComparison(
  { design, startsAt }: ProjectContent,
  isWanted: boolean,
): LatestComparison {
  const { shape, gauge, generation } = design;
  // Choosing the other way, or another name, leaves both as they are.
  // biome-ignore lint/correctness/useExhaustiveDependencies: nothing else of the design counts
  const compared = useMemo(
    (): Compared => ({ design, startsAt }),
    [shape, gauge, generation.ridgeAvoidance, startsAt],
  );
  const { answer, of, hasFailed } = useWorker<Compared, Comparison | null>(
    isWanted ? compared : null,
    openWorker,
  );
  return { comparison: answer, isCurrent: of === compared, hasFailed };
}

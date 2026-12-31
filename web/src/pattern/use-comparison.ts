import { useMemo } from 'react';
import type { Comparison } from './compare.ts';
import type { Asked } from './rest.ts';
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
  { design, startsAt, work }: Asked,
  isWanted: boolean,
): LatestComparison {
  const { shape, gauge, generation } = design;
  // Choosing the other way, or another name, leaves both as they are.
  // biome-ignore lint/correctness/useExhaustiveDependencies: nothing else of the design counts
  const compared = useMemo(
    (): Asked => ({ design, startsAt, work }),
    [shape, gauge, generation.ridgeAvoidance, startsAt, work],
  );
  const { answer, of, hasFailed } = useWorker<Asked, Comparison | null>(
    isWanted ? compared : null,
    openWorker,
  );
  return { comparison: answer, isCurrent: of === compared, hasFailed };
}

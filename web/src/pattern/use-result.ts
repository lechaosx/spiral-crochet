import { useEffect, useRef, useState } from 'react';
import type { ProjectContent } from '../projects/project.ts';
import type { PatternSummary, Result } from './summary.ts';

export interface LatestResult {
  /** The last one that arrived. */
  readonly result: Result | null;
  /** What it is the result of, which may still be an earlier edit. */
  readonly of: ProjectContent | null;
  readonly isCurrent: boolean;
  /** The last pattern that could be made. */
  readonly pattern: PatternSummary | null;
  readonly hasFailed: boolean;
}

/** How long a newer design waits for an older one before the work on that is given up, in ms. */
const PATIENCE = 1000;

/**
 * Works out the pattern of a design in the background. While one is being worked out only the newest
 * of the designs that come in is kept for afterwards.
 */
export function useResult(content: ProjectContent): LatestResult {
  const [latest, setLatest] = useState<Omit<LatestResult, 'isCurrent'>>({
    of: null,
    result: null,
    pattern: null,
    hasFailed: false,
  });
  const request = useRef<(content: ProjectContent) => void>(null);

  useEffect(() => {
    let worker: Worker | null = null;
    let underWay: { content: ProjectContent; since: number } | null = null;
    let waiting: ProjectContent | null = null;
    let timer = 0;

    const stop = () => {
      worker?.terminate();
      worker = null;
      underWay = null;
    };
    const next = () => {
      clearTimeout(timer);
      underWay = null;
      if (waiting === null) return;
      const started = waiting;
      waiting = null;
      worker ??= startWorker();
      underWay = { content: started, since: performance.now() };
      worker.postMessage(started);
    };
    const startWorker = () => {
      const started = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      started.addEventListener('message', ({ data }: MessageEvent<Result>) => {
        const of = underWay?.content ?? null;
        setLatest((before) => ({
          of,
          result: data,
          pattern: data.pattern ?? before.pattern,
          hasFailed: false,
        }));
        next();
      });
      started.addEventListener('error', () => {
        const of = underWay?.content ?? null;
        setLatest((before) => ({ ...before, of, result: null, hasFailed: true }));
        stop();
        next();
      });
      return started;
    };
    request.current = (wanted) => {
      waiting = wanted;
      if (underWay === null) return next();
      clearTimeout(timer);
      const spent = performance.now() - underWay.since;
      timer = window.setTimeout(
        () => {
          stop();
          next();
        },
        Math.max(0, PATIENCE - spent),
      );
    };
    return () => {
      clearTimeout(timer);
      stop();
      request.current = null;
    };
  }, []);

  useEffect(() => request.current?.(content), [content]);

  return { ...latest, isCurrent: latest.of === content };
}

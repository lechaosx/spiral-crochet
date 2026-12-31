import { useEffect, useRef, useState } from 'react';

export interface Latest<Asked, Answer> {
  /** The last one that arrived. */
  readonly answer: Answer | null;
  /** What it is the answer to, which may still be an earlier question. */
  readonly of: Asked | null;
  readonly hasFailed: boolean;
}

/** How long a newer question waits for an older one before the work on that is given up, in ms. */
const PATIENCE = 1000;

/**
 * Asks a worker that answers one message with one other. While an answer is being worked out only
 * the newest of the questions that come in is kept for afterwards. Null asks nothing.
 */
export function useWorker<Asked, Answer>(
  asked: Asked | null,
  open: () => Worker,
): Latest<Asked, Answer> {
  const [latest, setLatest] = useState<Latest<Asked, Answer>>({
    of: null,
    answer: null,
    hasFailed: false,
  });
  const request = useRef<(asked: Asked) => void>(null);

  useEffect(() => {
    let worker: Worker | null = null;
    let underWay: { asked: Asked; since: number } | null = null;
    let waiting: Asked | null = null;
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
      underWay = { asked: started, since: performance.now() };
      worker.postMessage(started);
    };
    const startWorker = () => {
      const started = open();
      started.addEventListener('message', ({ data }: MessageEvent<Answer>) => {
        setLatest({ of: underWay?.asked ?? null, answer: data, hasFailed: false });
        next();
      });
      started.addEventListener('error', () => {
        setLatest({ of: underWay?.asked ?? null, answer: null, hasFailed: true });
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
  }, [open]);

  useEffect(() => {
    if (asked !== null) request.current?.(asked);
  }, [asked]);

  return latest;
}

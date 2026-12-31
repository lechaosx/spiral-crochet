import { buffersOf } from '../object/model.ts';
import type { Asked } from './rest.ts';
import { workOut } from './summary.ts';

self.addEventListener('message', ({ data }: MessageEvent<Asked>) => {
  const result = workOut(data);
  self.postMessage(result, {
    transfer: result.pattern === null ? [] : buffersOf(result.pattern.object),
  });
});

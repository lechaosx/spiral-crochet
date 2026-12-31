import { compare } from './compare.ts';
import type { Asked } from './rest.ts';

self.addEventListener('message', ({ data }: MessageEvent<Asked>) => {
  self.postMessage(compare(data));
});

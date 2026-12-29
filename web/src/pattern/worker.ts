import type { Design } from '@spiral-crochet/core';
import { workOut } from './summary.ts';

self.addEventListener('message', ({ data }: MessageEvent<Design>) => {
  self.postMessage(workOut(data));
});

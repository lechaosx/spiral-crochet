import { type Compared, compare } from './compare.ts';

self.addEventListener('message', ({ data }: MessageEvent<Compared>) => {
  self.postMessage(compare(data));
});

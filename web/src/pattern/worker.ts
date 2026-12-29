import { buffersOf } from '../object/model.ts';
import type { ProjectContent } from '../projects/project.ts';
import { workOut } from './summary.ts';

self.addEventListener('message', ({ data }: MessageEvent<ProjectContent>) => {
  const result = workOut(data);
  self.postMessage(result, {
    transfer: result.pattern === null ? [] : buffersOf(result.pattern.object),
  });
});

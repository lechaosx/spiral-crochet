import { recorded, replan, restore, workedSoFar } from '@spiral-crochet/core';
import { asWorked } from '../src/object/model.ts';
import type { ProjectContent } from '../src/projects/project.ts';
import { followed, operationsMade, take, type Work } from '../src/projects/work.ts';

/**
 * Work in which the live stitches were counted and the rest was planned from that number, as earlier
 * versions could leave it. The number has to differ from the one in the plan.
 */
export function withCount(content: ProjectContent, work: Work, count: number): Work {
  const { content: of, record, kept } = followed(work);
  const before = restore(asWorked(of.design, of.startsAt), record, kept);
  if (!before.ok) throw new Error('refused');
  const done = operationsMade(work);
  const design = asWorked(content.design, content.startsAt);
  const generation = replan(design, workedSoFar(before, done, count));
  if (!generation.ok) throw new Error('refused');
  return take(work, { content, record: recorded(generation), kept: done + 1 }, work.made + 1);
}

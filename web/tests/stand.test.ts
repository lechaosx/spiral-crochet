import { rowPoint } from '@spiral-crochet/core';
import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { between, poseOf, standAt, takePose } from '../src/object/stand.ts';
import { STARTING_SHAPES } from '../src/projects/starting-shapes.ts';
import { setOffset, setSection } from '../src/shape/edits.ts';
import { rowAt } from '../src/shape/outline.ts';
import { type StartsAt, toScreen, type View } from '../src/shape/view.ts';

const size = { width: 850, height: 600 };
const view: View = { x: 14, z: 71, scale: 1.7 };
const { shape: round } = STARTING_SHAPES.find(({ id }) => id === 'vase')!.content.design;
const vase = setOffset(setSection(round, 2, { aspect: 2 }), 2, { x: 12, y: -25 });

/** Where the edges of the rows are in the scene, and how far to the right and up the sheet. */
const places = (startsAt: StartsAt) =>
  [0, 1, 2, 3, 4].flatMap((index) =>
    [0, 1, 2, 3].map((quarter) => {
      const row = rowAt(vase, index);
      const { x, y } = rowPoint(row, (quarter * Math.PI) / 2);
      const inScene = new Vector3(x, startsAt === 'top' ? -row.z : row.z, -y);
      return { inScene, sheet: { front: [x, row.z], side: [y, row.z], above: [x, y] } } as const;
    }),
  );

describe.each(['top', 'bottom'] as const)('an object that starts at the %s', (startsAt) => {
  it.each(['front', 'side', 'above'] as const)('stands where it is drawn from %s', (seenFrom) => {
    const camera = new PerspectiveCamera();
    const up = seenFrom === 'above' ? 'bottom' : startsAt;
    const pose = poseOf(standAt(seenFrom, view, up), new Vector3(0, 80, 0), 200);
    takePose(camera, pose, size, 200);
    for (const { inScene, sheet } of places(startsAt)) {
      const { x, y } = inScene.project(camera);
      const drawn = toScreen(view, size, up, ...sheet[seenFrom]);
      expect(Math.abs(((x + 1) / 2) * size.width - drawn.x)).toBeLessThan(0.5);
      expect(Math.abs(((1 - y) / 2) * size.height - drawn.y)).toBeLessThan(0.5);
    }
  });
});

it('turns the short way between two views', () => {
  const pose = (azimuth: number) => ({
    ...poseOf(standAt('front', view, 'top'), new Vector3(), 100),
    azimuth,
  });
  expect(Math.cos(between(pose(3), pose(-3), 0.5).azimuth)).toBeCloseTo(-1);
});

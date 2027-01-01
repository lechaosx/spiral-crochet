import { type Design, parseDesign, type SideCurve } from '@spiral-crochet/core';
import mushroomHat from '@spiral-crochet/core/examples/mushroom-hat.json' with { type: 'json' };
import { nodeOfSize, type Shape } from '../shape/nodes.ts';
import { EARLIER_HAT, withSetGauge } from './material.ts';
import type { ProjectContent } from './project.ts';

export interface StartingShape {
  readonly id: string;
  readonly content: ProjectContent;
}

interface Part {
  readonly name: string;
  readonly rise: number;
  readonly across: number;
  readonly curve: SideCurve;
  /** Whether it goes on into the next part without a corner. */
  readonly isSmooth?: boolean;
}

const STRAIGHT: SideCurve = { kind: 'straight' };
const OVAL: SideCurve = { kind: 'oval', bulges: 'outward' };
const FREE: SideCurve = { kind: 'free', out: null, in: null };
/** Rounder than an oval, as it narrows again before it runs into the neck. */
const BELLY: SideCurve = {
  kind: 'free',
  out: { angle: 90, reach: 0.24699 },
  in: { angle: -23.63, reach: 0.49398 },
};

/** How strongly increases keep clear of each other, which makes hardly a difference beyond it. */
export const USUAL_RIDGE_AVOIDANCE = 1;

const shape = (tipAcross: number, end: Shape['end'], parts: readonly Part[]): Shape => ({
  tip: nodeOfSize(tipAcross / 2),
  segments: parts.map(({ name, rise, across, curve, isSmooth }) => ({
    name,
    placement: { kind: 'rise', mm: rise },
    curve,
    to: nodeOfSize(across / 2, isSmooth ? 'smooth' : 'corner'),
  })),
  lobes: 6,
  end,
});

const design = (name: string, made: Shape): Design => ({
  version: 2,
  name,
  shape: made,
  gauge: EARLIER_HAT.gauge,
  generation: {
    method: 'spiral',
    stitch: EARLIER_HAT.stitch,
    ridgeAvoidance: USUAL_RIDGE_AVOIDANCE,
  },
});

const inEarlierYarn = (design: Design, startsAt: ProjectContent['startsAt']): ProjectContent => ({
  design,
  startsAt,
  material: EARLIER_HAT.material,
  setGauges: [],
});

function example(): ProjectContent {
  const parsed = parseDesign(mushroomHat);
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.issues));
  const { design } = parsed;
  return withSetGauge(inEarlierYarn(design, 'top'), design.gauge);
}

/** An object of its own shape, in the yarn of an object that was worked on, or else the earlier hat's. */
export function drawnFromScratch(
  made: Shape,
  startsAt: ProjectContent['startsAt'],
  recent: ProjectContent | undefined,
): ProjectContent {
  const content = inEarlierYarn(design('New object', made), startsAt);
  if (recent === undefined) return content;
  const { gauge, generation } = recent.design;
  return {
    ...content,
    design: {
      ...content.design,
      gauge,
      generation: { ...content.design.generation, stitch: generation.stitch },
    },
    material: recent.material,
    setGauges: recent.setGauges,
  };
}

export const STARTING_SHAPES: readonly StartingShape[] = [
  {
    id: 'mushroom-hat',
    content: example(),
  },
  {
    id: 'ball',
    content: inEarlierYarn(
      design(
        'Ball',
        shape(0, 'closed', [
          { name: 'Lower half', rise: 50, across: 100, curve: OVAL, isSmooth: true },
          { name: 'Upper half', rise: 50, across: 0, curve: OVAL },
        ]),
      ),
      'bottom',
    ),
  },
  {
    id: 'round-hat',
    content: inEarlierYarn(
      design(
        'Round hat',
        shape(0, 'open', [
          { name: 'Crown', rise: 85, across: 170, curve: OVAL, isSmooth: true },
          { name: 'Wall', rise: 80, across: 170, curve: STRAIGHT },
        ]),
      ),
      'top',
    ),
  },
  {
    id: 'basket',
    content: inEarlierYarn(
      design(
        'Basket',
        shape(0, 'open', [
          { name: 'Bottom', rise: 0, across: 160, curve: STRAIGHT },
          { name: 'Wall', rise: 90, across: 170, curve: STRAIGHT },
        ]),
      ),
      'bottom',
    ),
  },
  {
    id: 'vase',
    content: inEarlierYarn(
      design(
        'Vase',
        shape(0, 'open', [
          { name: 'Bottom', rise: 0, across: 60, curve: STRAIGHT },
          { name: 'Belly', rise: 60, across: 120, curve: BELLY, isSmooth: true },
          { name: 'Neck', rise: 80, across: 50, curve: FREE, isSmooth: true },
          { name: 'Rim', rise: 35, across: 90, curve: FREE },
        ]),
      ),
      'bottom',
    ),
  },
  {
    id: 'cone',
    content: inEarlierYarn(
      design('Cone', shape(8, 'open', [{ name: 'Side', rise: 180, across: 100, curve: STRAIGHT }])),
      'top',
    ),
  },
];

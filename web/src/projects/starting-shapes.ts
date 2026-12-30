import { type Design, parseDesign } from '@spiral-crochet/core';
import mushroomHat from '@spiral-crochet/core/examples/mushroom-hat.json' with { type: 'json' };
import { setJoint } from '../shape/edits.ts';
import type { Shape } from '../shape/nodes.ts';
import { type SectionForm, withForm } from '../shape/sections.ts';
import type { ProjectContent } from './project.ts';

export interface StartingShape {
  readonly id: string;
  readonly hint: string;
  readonly content: ProjectContent;
}

type Node = Shape['tip'];

const node = (acrossMm: number): Node => ({
  size: { kind: 'circumference', mm: acrossMm * Math.PI },
  tangent: { kind: 'corner', in: null, out: null },
  section: { aspect: 1, squareness: 0, lobeDepth: 0, twist: 0 },
  offset: { x: 0, y: 0 },
  fullness: 0,
});

interface Section {
  readonly rise: number;
  readonly across: number;
  readonly form: SectionForm;
  /** Whether it goes on from the section before without a corner. */
  readonly isSmooth?: boolean;
}

const STRAIGHT: SectionForm = { kind: 'straight' };
const OVAL: SectionForm = { kind: 'oval', bulges: 'outward', isCircle: false };

function shape(tipAcross: number, end: Shape['end'], sections: readonly Section[]): Shape {
  const start: Shape = {
    tip: node(tipAcross),
    segments: sections.map(({ rise, across }) => ({
      placement: { kind: 'rise', mm: rise },
      to: node(across),
    })),
    lobes: 6,
    end,
  };
  const formed = sections.reduce((next, { form }, i) => withForm(next, i, form), start);
  return sections.reduce(
    (next, { isSmooth }, i) => (isSmooth ? setJoint(next, i, 'smooth') : next),
    formed,
  );
}

const design = (name: string, made: Shape): Design => ({
  version: 1,
  name,
  shape: made,
  // As measured on a hat worked in half double crochet with a 4 mm hook.
  gauge: { stitchWidth: 5.2, rowHeight: 6, thickness: 4 },
  generation: {
    stitch: { name: 'half double crochet (US)', abbreviation: 'HDC' },
    ridgeAvoidance: 1,
  },
});

function example(): Design {
  const parsed = parseDesign(mushroomHat);
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.issues));
  return parsed.design;
}

export const STARTING_SHAPES: readonly StartingShape[] = [
  {
    id: 'mushroom-hat',
    hint: 'A finished example: long antenna, round crown and wavy brim',
    content: { design: example(), startsAt: 'top' },
  },
  {
    id: 'ball',
    hint: 'Closed at both ends, for toys and ornaments',
    content: {
      design: design(
        'Ball',
        shape(0, 'closed', [
          { rise: 50, across: 100, form: OVAL },
          { rise: 50, across: 0, form: OVAL, isSmooth: true },
        ]),
      ),
      startsAt: 'bottom',
    },
  },
  {
    id: 'round-hat',
    hint: 'A dome that runs into a straight wall',
    content: {
      design: design(
        'Round hat',
        shape(0, 'open', [
          { rise: 85, across: 170, form: OVAL },
          { rise: 80, across: 170, form: STRAIGHT, isSmooth: true },
        ]),
      ),
      startsAt: 'top',
    },
  },
  {
    id: 'basket',
    hint: 'A flat bottom with an upright wall',
    content: {
      design: design(
        'Basket',
        shape(0, 'open', [
          { rise: 0, across: 160, form: STRAIGHT },
          { rise: 90, across: 170, form: STRAIGHT },
        ]),
      ),
      startsAt: 'bottom',
    },
  },
  {
    id: 'vase',
    hint: 'A belly, a narrow neck and a flared rim',
    content: {
      design: design(
        'Vase',
        shape(0, 'open', [
          { rise: 0, across: 60, form: STRAIGHT },
          { rise: 60, across: 120, form: OVAL },
          { rise: 80, across: 50, form: { kind: 'free' }, isSmooth: true },
          { rise: 35, across: 90, form: { kind: 'free' }, isSmooth: true },
        ]),
      ),
      startsAt: 'bottom',
    },
  },
  {
    id: 'cone',
    hint: 'One straight side, the simplest shape to start from',
    content: {
      design: design('Cone', shape(8, 'open', [{ rise: 180, across: 100, form: STRAIGHT }])),
      startsAt: 'top',
    },
  },
];

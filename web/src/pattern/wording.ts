import { type Design, type Diagnostic, partNames } from '@spiral-crochet/core';
import { USUAL_RIDGE_AVOIDANCE } from '../projects/starting-shapes.ts';
import { isSmooth, spaceNodes } from '../shape/edits.ts';
import { nodesOf, type Shape, sketchOf } from '../shape/nodes.ts';
import { isRoundOutline } from '../shape/view.ts';
import { formatLength, roundUp, type Unit } from '../units.ts';
import type { Spot } from './spot.ts';
import type { Finding } from './summary.ts';
import { METHOD_NAMES } from './text.ts';

/**
 * - `stop`: nothing can be crocheted.
 * - `change`: it can, but the fabric will differ from the drawing.
 * - `note`: something to know about that may well be meant.
 */
export type Weight = 'stop' | 'change' | 'note';

export interface Explanation {
  readonly weight: Weight;
  readonly title: string;
  /** How much it comes to, if that helps to decide, and what to do. */
  readonly help: string;
  /** What helps, ready to be applied. */
  readonly remedy?: { readonly label: string; readonly shape: Shape };
}

/** What a node is called: the end of the part that it belongs to. */
export const nameNode = (shape: Shape, node: number): string =>
  node === 0 ? 'the start' : `the end of ${partNames(shape)[node - 1]}`;

/**
 * What the shape does along a stretch and up to `reach` mm of fabric beyond it, which decides what
 * would help there.
 */
function lookAt(stretch: Finding['stretch'], shape: Shape, reach = 0) {
  const nodes = nodesOf(shape);
  const place = ({ segment, at }: Spot, mm: number) =>
    segment + at + mm / sketchOf(shape)[segment].fabricMm;
  // Right at a node, the sections on both sides count.
  const beyond = Math.max(reach, 1e-3);
  const [from, to] =
    stretch === null
      ? [0, nodes.length - 1]
      : [place(stretch.from, -beyond), place(stretch.to, beyond)];
  const near = nodes.map((node, index) => ({ node, index }));
  // Everything between two nodes depends on both of them.
  const around = near.filter(({ index }) => index > from - 1 && index < to + 1);
  const [{ node: first }] = around;
  const isRound = around.every(({ node }) => isRoundOutline(node.section));
  const { aspect, squareness } = first.section;
  return {
    isRound,
    isShifted: around.some(
      ({ node: { offset } }) => offset.x !== first.offset.x || offset.y !== first.offset.y,
    ),
    isReshaped: around.some(
      ({ node: { section } }) => section.aspect !== aspect || section.squareness !== squareness,
    ),
    withExtraFabric: around.filter(({ node }) => node.fullness > 0).map(({ index }) => index),
    // Curvature is looked at from just beside a node.
    besideFree: near
      .filter(
        ({ index }) =>
          isSmooth(shape, index) &&
          [index - 1, index].some((side) => shape.segments[side].curve.kind === 'free') &&
          index > from - 0.03 &&
          index < to + 0.03,
      )
      .map(({ index }) => index),
  };
}

/** Where increases are placed, which is not in view while a part is chosen. */
const INCREASES = 'under “Increases” in “Whole object”';

/** Explains a finding about a new design in the words of someone who crochets. */
export function explain(finding: Finding, design: Design, unit: Unit): Explanation {
  const { diagnostic, stretch } = finding;
  const { gauge, shape, generation } = design;
  const isInRounds = generation.method === 'even-rounds';
  const length = (mm: number) => formatLength(mm, unit);
  const least = (mm: number) => formatLength(roundUp(mm, unit), unit);
  // Whether whole stitches can follow the shape also depends on the rows before and after.
  const nearby = 1.5 * gauge.rowHeight;
  /** What moves two places apart that are in each other's way. */
  const partLayers = ([low, high]: readonly [number, number]) => {
    const { isRound, isShifted } = lookAt(null, shape);
    if (!isRound && high - low < nearby) {
      return sentence(['make the outline rounder', 'make it wider here']);
    }
    return sentence([
      'move the two marked places apart',
      isShifted && 'change the sideways shift',
      !isRound && 'make the outlines more alike',
    ]);
  };
  const nameNodes = (nodes: readonly number[]): string => {
    const all = nodes.map((node) => nameNode(shape, node));
    return all.length === 1 ? all[0] : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`;
  };

  switch (diagnostic.kind) {
    case 'invalid-geometry':
      return {
        weight: 'stop',
        ...explainRefusal(diagnostic, shape, { length, least }),
        ...(diagnostic.problem === 'fabric-length-too-short' && {
          remedy: {
            label: `Set ${least(diagnostic.shortestMm)}`,
            shape: spaceNodes(shape, diagnostic.segment, roundUp(diagnostic.shortestMm, unit)),
          },
        }),
      };
    case 'shaping-too-fast': {
      const { direction, radiusMm } = diagnostic;
      const isWidening = direction === 'increase';
      const { isRound, withExtraFabric } = lookAt(stretch, shape, nearby);
      const hasExtraFabric = withExtraFabric.length > 0;
      const remedies = sentence([
        `spread the ${isWidening ? 'widening' : 'narrowing'} over more fabric`,
        hasExtraFabric && `reduce the extra fabric at ${nameNodes(withExtraFabric)}`,
        !hasExtraFabric && !isRound && 'make the outline rounder',
        !hasExtraFabric && isRound && isWidening && 'start it from a wider point',
      ]);
      return {
        weight: 'change',
        title: isWidening ? 'Widens too fast' : 'Narrows too fast',
        help: `Comes out ${length(2 * radiusMm)} ${isWidening ? 'narrower' : 'wider'} across. ${remedies}`,
      };
    }
    case 'count-given-up': {
      const { live, fitting, radiusMm } = diagnostic;
      // No lower value than the usual one can be chosen, so up to there only the shape can change.
      // The first stitches have none before them to be kept apart from.
      const isSpread =
        !isInRounds &&
        generation.ridgeAvoidance > USUAL_RIDGE_AVOIDANCE &&
        diagnostic.operations.from > 0;
      const { isRound, isShifted, withExtraFabric } = lookAt(stretch, shape, nearby);
      const hasExtraFabric = withExtraFabric.length > 0;
      // Even rounds only miss the count where there is no room for enough increases or decreases.
      const isSudden = isInRounds || (isRound && !isShifted && (hasExtraFabric || !isSpread));
      const onlySpread = isRound && !isShifted && !isSudden;
      return {
        weight: 'change',
        title: live < fitting ? 'A little narrower than drawn' : 'A little wider than drawn',
        help: `By ${length(2 * radiusMm)} across. ${sentence([
          !isRound && 'make the outline rounder',
          isShifted && 'let it shift sideways over a longer distance',
          isSudden && hasExtraFabric && `reduce the extra fabric at ${nameNodes(withExtraFabric)}`,
          isSpread && (onlySpread || !isRound) && `choose “Place them as usual” ${INCREASES}`,
          (isSudden || onlySpread) && 'let the size change over a longer distance',
        ])}`,
      };
    }
    case 'misplaced-shaping': {
      const { isShifted } = lookAt(stretch, shape, nearby);
      const { offCentreMm } = diagnostic;
      const amount = offCentreMm >= 1 ? `Up to ${length(offCentreMm)} off to the side. ` : '';
      return {
        weight: 'change',
        title: isShifted ? 'Straighter than drawn' : 'Rounder than drawn',
        help: `${amount}${
          isInRounds
            ? `Even rounds cannot follow it: choose “${METHOD_NAMES.spiral}” ${INCREASES}.`
            : isShifted
              ? 'Make it wider here, or let it shift sideways over a longer distance.'
              : 'Make the outline rounder, or let the size change over a longer distance.'
        }`,
      };
    }
    case 'too-narrow': {
      const isAtEnd = stretch?.to.segment === shape.segments.length - 1 && stretch.to.at === 1;
      // Closing saves the last row.
      const isShort = diagnostic.region.to - diagnostic.region.from < gauge.rowHeight;
      const canClose = isAtEnd && isShort && shape.end === 'open';
      return {
        weight: 'change',
        title: 'Too narrow to work in a spiral',
        help: `Comes out wider, with ${diagnostic.minimum} stitches around. ${sentence([
          `make it at least ${least((diagnostic.minimum * gauge.stitchWidth) / Math.PI)} across`,
          canClose && 'end it on the centre line',
        ])}`,
      };
    }
    case 'ruffle':
      return {
        weight: 'note',
        title: 'The fabric will wave',
        help: `To make it smooth, reduce the extra fabric at ${nameNodes(lookAt(stretch, shape).withExtraFabric)}.`,
      };
    case 'row-stretch': {
      const { isShifted, isReshaped } = lookAt(stretch, shape);
      const changes = [isShifted && 'shift sideways', isReshaped && 'change its outline'].filter(
        (change) => change !== false,
      );
      return {
        weight: 'change',
        title: 'Rows have to stretch',
        help: `The fabric may pucker. ${
          changes.length > 0
            ? `Let it ${changes.join(' and ')} over a longer distance.`
            : 'Make the outline rounder, or let the size change over a longer distance.'
        }`,
      };
    }
    case 'tight-curvature': {
      const { isRound, isShifted, besideFree } = lookAt(stretch, shape);
      const alongColumn =
        besideFree.length > 0
          ? [
              `pull the square handles at ${nameNodes(besideFree)} further out`,
              'choose “Corner” for the join',
            ]
          : [`let it ${isShifted ? 'shift sideways' : 'bend'} over a longer distance`];
      return {
        weight: 'change',
        title: 'Bends tighter than the fabric can',
        help: `Comes out softer. ${sentence(
          diagnostic.direction === 'along-column'
            ? alongColumn
            : ['make it wider here', !isRound && 'make the outline rounder'],
        )}`,
      };
    }
    case 'layers-touch':
      return {
        weight: 'change',
        title: 'Layers touch',
        help: `${partLayers(diagnostic.distances)} If they are meant to lie on each other, as in a folded brim, leave it.`,
      };
    case 'self-intersection':
      return {
        weight: 'change',
        title: 'The fabric runs through itself',
        help: partLayers(diagnostic.distances),
      };
    case 'invalid-work':
      return {
        weight: 'stop',
        title: 'The rest cannot be planned',
        help: 'That is a fault in the app. Go back a few steps in Crochet, or keep the old plan.',
      };
    case 'size-missed': {
      const { circumferenceMm: mm } = diagnostic;
      return {
        weight: 'change',
        title: mm > 0 ? 'Still wider than drawn' : 'Still narrower than drawn',
        help: `By ${length(Math.abs(mm))} around. Let the size change over a longer distance.`,
      };
    }
    case 'left-over': {
      const { lengthMm, stitches } = diagnostic;
      const count = Math.abs(Math.round(stitches));
      const parts = [
        Math.abs(lengthMm) >= 1 &&
          `${length(Math.abs(lengthMm))} ${lengthMm > 0 ? 'longer' : 'shorter'}`,
        count !== 0 &&
          `${count} ${count === 1 ? 'stitch' : 'stitches'} too ${stitches > 0 ? 'many' : 'few'}`,
      ].filter((part) => part !== false);
      const amount = parts.length > 0 ? `${capital(parts.join(', '))}. ` : '';
      return {
        weight: 'change',
        title: 'Ends differently than drawn',
        help: `${amount}Give the parts that are still to come more room.`,
      };
    }
  }
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const sentence = (alternatives: readonly (string | false)[]): string =>
  `${capital(alternatives.filter((one) => one !== false).join(', or '))}.`;

function explainRefusal(
  diagnostic: Extract<Diagnostic, { kind: 'invalid-geometry' }>,
  shape: Shape,
  { length, least }: Record<'length' | 'least', (mm: number) => string>,
): Pick<Explanation, 'title' | 'help'> {
  switch (diagnostic.problem) {
    case 'coincident-nodes':
      return {
        title: 'Nothing to crochet',
        help: 'Change its length or the size at its end, or remove it.',
      };
    case 'fabric-length-too-short':
      return {
        title: 'Not enough fabric',
        help: `Set at least ${least(diagnostic.shortestMm)}, or make its two ends more alike.`,
      };
    case 'fabric-length-not-met':
      return {
        title: 'The fabric length does not work out',
        help: `The closest possible is ${length(diagnostic.reachedMm)}. Measure it in height instead.`,
      };
    case 'negative-radius':
      return {
        title: 'The side crosses the centre line',
        help: `${
          shape.segments[diagnostic.segment].curve.kind === 'free'
            ? 'Pull its square handles away from the line'
            : 'Let it bulge the other way'
        }, or make it straight.`,
      };
    case 'vanishing-segment':
      return {
        title: 'The side turns back on the spot',
        help: 'Pull its square handles apart, or make it straight.',
      };
    case 'pinched':
      return {
        title: 'Closes up in the middle',
        help: 'Make it wider there, or remove the parts after it.',
      };
    case 'shorter-than-a-row':
      return {
        title: 'Too small to crochet',
        help: `It has to be at least ${least(diagnostic.shortestMm)} long.`,
      };
    case 'too-many-stitches':
      return {
        title: 'Far too large',
        help: `More than ${diagnostic.most.toLocaleString('en')} stitches. Check the sizes and the stitch size.`,
      };
  }
}

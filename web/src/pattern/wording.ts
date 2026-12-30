import type { Design, Diagnostic } from '@spiral-crochet/core';
import { sizeOf, spaceNodes } from '../shape/edits.ts';
import { nodesOf, type Shape, sketchOf } from '../shape/nodes.ts';
import { isRoundOutline } from '../shape/view.ts';
import { formatLength, roundUp, type Unit } from '../units.ts';
import type { Spot } from './spot.ts';
import type { Finding } from './summary.ts';

/**
 * - `stop`: nothing can be crocheted.
 * - `change`: it can, but the fabric will differ from the drawing.
 * - `note`: something to know about that may well be meant.
 */
export type Weight = 'stop' | 'change' | 'note';

export interface Explanation {
  readonly weight: Weight;
  readonly title: string;
  /** What happens in the fabric, and how much. */
  readonly what: string;
  readonly help: string;
  /** What helps, ready to be applied. */
  readonly remedy?: { readonly label: string; readonly shape: Shape };
}

const count = (stitches: number): string => {
  const rounded = Math.round(stitches);
  return rounded === 1 ? '1 stitch' : `${rounded} stitches`;
};
const namePoints = (indices: readonly number[]): string => {
  const names = indices.map((index) => index + 1);
  if (names.length === 1) return `point ${names[0]}`;
  return `points ${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
};
const percent = (ratio: number): string => `${Math.round(ratio * 100)} %`;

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
  const { twist, ...outline } = first.section;
  return {
    isRound,
    isShifted: around.some(
      ({ node: { offset } }) => offset.x !== first.offset.x || offset.y !== first.offset.y,
    ),
    isTwisted: !isRound && around.some(({ node }) => node.section.twist !== twist),
    isReshaped: around.some(({ node: { section } }) =>
      (Object.keys(outline) as (keyof typeof outline)[]).some(
        (key) => section[key] !== first.section[key],
      ),
    ),
    withExtraFabric: around.filter(({ node }) => node.fullness > 0).map(({ index }) => index),
    // Curvature is looked at from just beside a node.
    smooth: near
      .filter(
        ({ node, index }) =>
          index > 0 &&
          index < nodes.length - 1 &&
          node.tangent.kind === 'tangent' &&
          index > from - 0.03 &&
          index < to + 0.03,
      )
      .map(({ index }) => index),
  };
}

/** Explains a finding about a new design in the words of someone who crochets. */
export function explain(finding: Finding, design: Design, unit: Unit): Explanation {
  const { diagnostic, stretch } = finding;
  const { gauge, shape, generation } = design;
  const length = (mm: number) => formatLength(mm, unit);
  const least = (mm: number) => formatLength(roundUp(mm, unit), unit);
  // Fabric is thin, so its thickness would be lost in centimetres.
  const thin = (mm: number) => formatLength(mm, unit === 'in' ? 'in' : 'mm', 1);
  // Whether whole stitches can follow the shape also depends on the rows before and after.
  const nearby = 1.5 * gauge.rowHeight;
  /** Two places that are in each other's way: what to call them and what moves them apart. */
  const describeLayers = ([low, high]: readonly [number, number]) => {
    const { isRound, isShifted } = lookAt(null, shape);
    if (!isRound && high - low < nearby) {
      return {
        subject: 'Two sides of the outline',
        remedies: ['make the outline rounder', 'make it wider here'],
      };
    }
    const remedies = ['move the points beside the two marked places apart'];
    if (isShifted) remedies.push('change the sideways shift');
    if (!isRound) remedies.push('make the outlines more alike');
    return { subject: 'The two marked places', remedies };
  };
  const between = (segment: number) => `between points ${segment + 1} and ${segment + 2}`;

  switch (diagnostic.kind) {
    case 'invalid-geometry':
      return {
        weight: 'stop',
        ...explainRefusal(diagnostic, { length, least, between }),
        ...(diagnostic.problem === 'fabric-length-too-short' && {
          remedy: {
            label: `Set ${least(diagnostic.shortestMm)}`,
            shape: spaceNodes(shape, diagnostic.segment, roundUp(diagnostic.shortestMm, unit)),
          },
        }),
      };
    case 'open-start': {
      const across = length(sizeOf(shape, 0) / Math.PI);
      const closed = length((3 * gauge.stitchWidth) / Math.PI);
      return {
        weight: 'change',
        title: 'The start will close up',
        what: `Point 1 is drawn ${across} across, but the work starts with a magic ring, which pulls closed. ${count(diagnostic.stitches)} bunch up there instead of leaving an opening.`,
        help: `Make point 1 about ${closed} across. For a wide, flat bottom, add a point after it. Only the last point can stay open.`,
      };
    }
    case 'shaping-too-fast': {
      const { direction, stitches, radiusMm } = diagnostic;
      const isWidening = direction === 'increase';
      const { isRound, withExtraFabric } = lookAt(stretch, shape, nearby);
      const alternative =
        withExtraFabric.length > 0
          ? `, or reduce the extra fabric at ${namePoints(withExtraFabric)}`
          : !isRound
            ? ', or make the outline rounder'
            : isWidening
              ? ', or start it from a wider point'
              : '';
      return {
        weight: 'change',
        title: isWidening ? 'Widens too fast' : 'Narrows too fast',
        what: isWidening
          ? `Even increasing in every stitch leaves the edge ${count(stitches)} short here, so it comes out ${length(2 * radiusMm)} narrower across than drawn.`
          : `Even decreasing all the way round leaves ${count(stitches)} too many here, so it comes out ${length(2 * radiusMm)} wider across than drawn.`,
        help: `Spread the ${isWidening ? 'widening' : 'narrowing'} over more fabric${alternative}.`,
      };
    }
    case 'count-given-up': {
      const { live, fitting, radiusMm } = diagnostic;
      const isShort = live < fitting;
      // The first stitches have none before them to be kept apart from.
      const isSpread = generation.ridgeAvoidance > 0 && diagnostic.operations.from > 0;
      const { isRound, isShifted, withExtraFabric } = lookAt(stretch, shape, nearby);
      const hasExtraFabric = withExtraFabric.length > 0;
      const isSudden = isRound && !isShifted && (hasExtraFabric || !isSpread);
      const onlySpread = isRound && !isShifted && !isSudden;
      const reasons = [
        !isRound && 'where the outline needs them',
        isShifted && 'where the sideways shift needs them',
        isSpread && 'apart from each other',
      ].filter((reason) => reason !== false);
      const remedies = [
        !isRound && 'make the outline rounder',
        isShifted && 'let it shift sideways over a longer distance',
        isSudden && hasExtraFabric && `reduce the extra fabric at ${namePoints(withExtraFabric)}`,
        isSudden && 'let the size change over a longer distance',
        onlySpread && 'lower the spread of increases',
      ].filter((remedy) => remedy !== false);
      const second = isSpread && !isRound ? ' Lowering the spread of increases may help too.' : '';
      const reason = isSudden
        ? 'The shape changes too quickly here for whole stitches to follow.'
        : `That keeps the increases and decreases ${reasons.join(' and ')}.`;
      return {
        weight: 'change',
        title: isShort ? 'A little narrower than drawn' : 'A little wider than drawn',
        what: `There are ${count(Math.abs(live - fitting))} ${isShort ? 'fewer' : 'more'} than fit here, about ${length(2 * radiusMm)} across. ${reason}`,
        help: `${sentence(remedies)}.${second}`,
      };
    }
    case 'misplaced-shaping': {
      const { isShifted } = lookAt(stretch, shape, nearby);
      const { offCentreMm } = diagnostic;
      return {
        weight: 'change',
        title: isShifted ? 'Straighter than drawn' : 'Rounder than drawn',
        what: `The increases and decreases cannot all go where the ${isShifted ? 'sideways shift' : 'outline'} needs them${offCentreMm >= 1 ? `. The fabric ends up to ${length(offCentreMm)} off to the side` : ''}.`,
        help: isShifted
          ? 'Make it wider here, or let it shift sideways over a longer distance.'
          : 'Make the outline rounder, or let the size change over a longer distance.',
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
        what: `Fewer than ${diagnostic.minimum} stitches fit around here. It is worked with ${diagnostic.minimum}, which comes out wider than drawn.`,
        help: `Make it at least ${least((diagnostic.minimum * gauge.stitchWidth) / Math.PI)} across${canClose ? ', or pull the last round closed under “Start and end”' : ''}.`,
      };
    }
    case 'ruffle':
      return {
        weight: 'note',
        title: 'The fabric will wave',
        what: `Each round gains up to ${count(diagnostic.stitchesPerTurn)} here. Fabric stays smooth up to about ${Math.round(diagnostic.flatStitchesPerTurn)}, and the rest makes waves.`,
        help: `If you want it smooth, reduce the extra fabric at ${namePoints(lookAt(stretch, shape).withExtraFabric)}.`,
      };
    case 'row-stretch': {
      const { isShifted, isTwisted, isReshaped } = lookAt(stretch, shape);
      const changes = [
        isShifted && 'shift sideways',
        isTwisted && 'twist',
        isReshaped && 'change its outline',
      ].filter((change) => change !== false);
      return {
        weight: 'change',
        title: 'Rows have to stretch',
        what: `Rows would sit ${percent(1 - diagnostic.closest)} closer together on one side and ${percent(diagnostic.widest - 1)} further apart on another. The fabric may pucker, or stay straighter than drawn.`,
        help:
          changes.length > 0
            ? `Let it ${changes.join(' and ')} over a longer distance.`
            : 'Make the outline rounder, or let the size change over a longer distance.',
      };
    }
    case 'tight-curvature': {
      const { isRound, isShifted, isTwisted, smooth } = lookAt(stretch, shape);
      const alongColumn =
        smooth.length > 0
          ? `Pull the square handles at ${namePoints(smooth)} further out. If you want an edge there, choose “With a corner” and make the lines beside it straight.`
          : `Let it ${isShifted ? 'shift sideways' : isTwisted ? 'twist' : 'bend'} over a longer distance.`;
      return {
        weight: 'change',
        title: 'Bends tighter than the fabric can',
        what: `The curve has a radius of ${thin(diagnostic.radiusMm)} here, less than the ${thin(diagnostic.thicknessMm)} that the fabric is thick. It will come out softer.`,
        help:
          diagnostic.direction === 'along-column'
            ? alongColumn
            : `Make it wider here${isRound ? '' : ', or the outline rounder'}.`,
      };
    }
    case 'crease':
      return {
        weight: 'note',
        title: 'The edge will be soft',
        what: `The fabric turns by ${Math.round(diagnostic.degrees)}° at point ${diagnostic.node + 1}. Crochet rounds such an edge off a little.`,
        help: 'If you want no edge at all, make the point smooth.',
      };
    case 'layers-touch': {
      const { subject, remedies } = describeLayers(diagnostic.distances);
      return {
        weight: 'change',
        title: 'Layers touch',
        what: `${subject} are drawn ${thin(diagnostic.gapMm)} apart, and the fabric is ${thin(diagnostic.thicknessMm)} thick. They will push each other apart, so it comes out a little different from the drawing there.`,
        help: `${sentence(remedies)}, until there is room for the thickness. If they are meant to lie on each other, as in a folded brim, leave it as it is.`,
      };
    }
    case 'self-intersection': {
      const { subject, remedies } = describeLayers(diagnostic.distances);
      return {
        weight: 'change',
        title: 'The fabric runs through itself',
        what: `${subject} are in the same spot. The pattern can be worked, but the fabric will push itself apart there.`,
        help: `${sentence(remedies)}, until they no longer meet.`,
      };
    }
    case 'invalid-work':
    case 'size-missed':
    case 'left-over':
      throw new Error(`${diagnostic.kind} is not about a new design`);
  }
}

const sentence = (alternatives: readonly string[]): string => {
  const text = alternatives.join(', or ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

function explainRefusal(
  diagnostic: Extract<Diagnostic, { kind: 'invalid-geometry' }>,
  {
    length,
    least,
    between,
  }: Record<'length' | 'least', (mm: number) => string> &
    Record<'between', (segment: number) => string>,
): Omit<Explanation, 'weight'> {
  switch (diagnostic.problem) {
    case 'coincident-nodes':
      return {
        title: 'Nothing between two points',
        what: `Points ${diagnostic.segment + 1} and ${diagnostic.segment + 2} have the same height and the same size, so there is nothing to crochet between them.`,
        help: 'Change the height or the size of one, or remove one.',
      };
    case 'fabric-length-too-short':
      return {
        title: 'Not enough fabric',
        what: `${length(diagnostic.mm)} of fabric is set ${between(diagnostic.segment)}, but getting from one to the other takes more.`,
        help: `Set at least ${least(diagnostic.shortestMm)} there, or make the two points more alike in size, outline and sideways shift.`,
      };
    case 'fabric-length-not-met':
      return {
        title: 'The fabric length does not work out',
        what: `${length(diagnostic.mm)} of fabric is set ${between(diagnostic.segment)}. The closest possible is ${length(diagnostic.reachedMm)}.`,
        help: 'Choose “in height” for that distance instead of “along the fabric”.',
      };
    case 'negative-radius':
      return {
        title: 'The side crosses the centre line',
        what: `It would be narrower than nothing ${between(diagnostic.segment)}.`,
        help: 'Pull the square handles of that curve away from the centre line, or make it straight.',
      };
    case 'vanishing-segment':
      return {
        title: 'The side turns back on the spot',
        what: `Rows would lie on top of each other ${between(diagnostic.segment)}.`,
        help: 'Pull the handles of that curve apart, or make it straight.',
      };
    case 'pinched':
      return {
        title: 'Closes up in the middle',
        what: `Not even one stitch fits around at point ${diagnostic.node + 1}, so the work cannot go on past it.`,
        help: 'Make it wider there, or remove the points after it to end the object.',
      };
    case 'shorter-than-a-row':
      return {
        title: 'Too small to crochet',
        what: `The side is ${length(diagnostic.mm)} long, and the least that can be worked is ${least(diagnostic.shortestMm)}.`,
        help: 'Make the object larger.',
      };
    case 'too-many-stitches':
      return {
        title: 'Far too large',
        what: `It would take more than ${diagnostic.most.toLocaleString('en')} stitches.`,
        help: 'Check the sizes and the stitch size. One of them may be in the wrong unit.',
      };
  }
}

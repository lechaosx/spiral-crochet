import { type Design, type Diagnostic, partNames } from '@spiral-crochet/core';
import { USUAL_RIDGE_AVOIDANCE } from '../projects/starting-shapes.ts';
import { drawnHandle, isSmooth, sizeOf, spaceNodes, whyNotJoined } from '../shape/edits.ts';
import { nodesOf, type Shape, sketchOf } from '../shape/nodes.ts';
import { isRoundOutline } from '../shape/view.ts';
import { formatLength, roundUp, type Unit } from '../units.ts';
import type { Comparison } from './compare.ts';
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
/** What a node is called: the end of the part that it belongs to. */
export const nameNode = (shape: Shape, node: number): string =>
  node === 0 ? 'the start' : `the end of ${partNames(shape)[node - 1]}`;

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
    withHandles: near
      .filter(
        ({ index }) =>
          isSmooth(shape, index) &&
          (['in', 'out'] as const).some((side) => drawnHandle(shape, index, side) !== null) &&
          index > from - 0.03 &&
          index < to + 0.03,
      )
      .map(({ index }) => index),
  };
}

/** Where increases are placed, which is not in view while a part is chosen. */
const INCREASES = 'under “Increases” in “Whole object”';
const CHOOSE_SPIRAL = `choose “${METHOD_NAMES.spiral}” ${INCREASES}`;

/** Explains a finding about a new design in the words of someone who crochets. */
export function explain(finding: Finding, design: Design, unit: Unit): Explanation {
  const { diagnostic, stretch } = finding;
  const { gauge, shape, generation } = design;
  const isInRounds = generation.method === 'even-rounds';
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
    const remedies = ['move the two marked places apart'];
    if (isShifted) remedies.push('change the sideways shift');
    if (!isRound) remedies.push('make the outlines more alike');
    return { subject: 'The two marked places', remedies };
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
      const { direction, stitches, radiusMm } = diagnostic;
      const isWidening = direction === 'increase';
      const { isRound, withExtraFabric } = lookAt(stretch, shape, nearby);
      const alternative =
        withExtraFabric.length > 0
          ? `, or reduce the extra fabric at ${nameNodes(withExtraFabric)}`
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
      const reasons = [
        !isRound && 'where the outline needs them',
        isShifted && 'where the sideways shift needs them',
        isSpread && 'apart from each other',
      ].filter((reason) => reason !== false);
      const remedies = [
        !isRound && 'make the outline rounder',
        isShifted && 'let it shift sideways over a longer distance',
        isSudden && hasExtraFabric && `reduce the extra fabric at ${nameNodes(withExtraFabric)}`,
        onlySpread && `choose “Place them as usual” ${INCREASES}`,
        (isSudden || onlySpread) && 'let the size change over a longer distance',
      ].filter((remedy) => remedy !== false);
      const second =
        isSpread && !isRound ? ` “Place them as usual” ${INCREASES} may help too.` : '';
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
      const cause = isShifted ? 'sideways shift' : 'outline';
      return {
        weight: 'change',
        title: isShifted ? 'Straighter than drawn' : 'Rounder than drawn',
        what: `${isInRounds ? `Even rounds spread increases and decreases all the way around, and not to where the ${cause} needs them` : `The increases and decreases cannot all go where the ${cause} needs them`}${offCentreMm >= 1 ? `. The fabric ends up to ${length(offCentreMm)} off to the side` : ''}.`,
        help: isInRounds
          ? `${sentence([CHOOSE_SPIRAL])}, which follows it better.`
          : isShifted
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
        help: `Make it at least ${least((diagnostic.minimum * gauge.stitchWidth) / Math.PI)} across${canClose ? ', or let the last round be pulled closed, under “Whole object”' : ''}.`,
      };
    }
    case 'ruffle':
      return {
        weight: 'note',
        title: 'The fabric will wave',
        what: `Each round gains up to ${count(diagnostic.stitchesPerTurn)} here. Fabric stays smooth up to about ${Math.round(diagnostic.flatStitchesPerTurn)}, and the rest makes waves.`,
        help: `If you want it smooth, reduce the extra fabric at ${nameNodes(lookAt(stretch, shape).withExtraFabric)}.`,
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
      const { isRound, isShifted, isTwisted, withHandles } = lookAt(stretch, shape);
      const alongColumn =
        withHandles.length > 0
          ? `Pull the square handles at ${nameNodes(withHandles)} further out. If you want an edge there, choose “Corner” for the join and make the sides beside it straight.`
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
        what: `The fabric turns by ${Math.round(diagnostic.degrees)}° at ${nameNode(shape, diagnostic.node)}. Crochet rounds such an edge off a little.`,
        help:
          whyNotJoined(shape, diagnostic.node, 'smooth') === null
            ? 'If you want no edge at all, make the join there smooth.'
            : 'If you want no edge at all, make a side beside it free, and the join there smooth.',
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
      return {
        weight: 'stop',
        title: 'The rest cannot be planned',
        what: 'What is noted about the stitches that are made does not add up. That is a fault in the app.',
        help: 'Go back a few steps in Crochet, or keep the plan that you follow.',
      };
    case 'size-missed': {
      const { node, circumferenceMm: mm } = diagnostic;
      return {
        weight: 'change',
        title: mm > 0 ? 'Still wider than drawn' : 'Still narrower than drawn',
        what: `The edge comes out ${length(Math.abs(mm))} ${mm > 0 ? 'longer' : 'shorter'} around at ${nameNode(shape, node)}. That is too close to the stitches that are made to get there in time.`,
        help: 'Let the size change over a longer distance.',
      };
    }
    case 'left-over': {
      const { lengthMm, stitches } = diagnostic;
      const parts = [
        Math.abs(lengthMm) >= 1 &&
          `${length(Math.abs(lengthMm))} ${lengthMm > 0 ? 'longer' : 'shorter'}`,
        Math.round(stitches) !== 0 &&
          `with ${count(Math.abs(stitches))} too ${stitches > 0 ? 'many' : 'few'} around its end`,
      ].filter((part) => part !== false);
      return {
        weight: 'change',
        title: 'Ends differently than drawn',
        what: `What is made differs from the drawing, and the stitches that are left cannot make up for it. The piece ends ${parts.join(', ') || 'a little off'}.`,
        help: 'Give the parts that are still to come more room to even it out.',
      };
    }
  }
}

/** Differences in mm that are not seen in what is shown of them. */
const UNSEEN = 0.05;

/** What the two ways to make a pattern of a design mean for this one, as the pattern is shown. */
export function verdictOn(
  { spiral, 'even-rounds': rounds }: Comparison,
  { shape, gauge }: Design,
  unit: Unit,
  hasRounds: boolean,
): string {
  if (spiral.stacked === null && rounds.stacked === null) {
    return 'Nothing has to be increased or decreased here, so both ways come out the same.';
  }
  const { isRound, isShifted } = lookAt(null, shape);
  const perStitch = gauge.stitchWidth / Math.PI / 2;
  if (isShifted && rounds.furthest - spiral.furthest > perStitch) {
    return `Even rounds cannot follow a sideways shift. Here they come out up to ${formatLength(rounds.furthest, unit)} off the drawing.`;
  }
  // Above zero where even rounds are further off.
  const apart = [rounds.furthest - spiral.furthest, rounds.typical - spiral.typical];
  const isFurther = apart.some((mm) => mm > UNSEEN);
  const isCloser = apart.some((mm) => mm < -UNSEEN);
  if (!isRound && rounds.lean - spiral.lean > 1 && !(isCloser && !isFurther)) {
    return `Even rounds do not gather increases and decreases where the outline needs them. Here some stitches end up ${Math.round(rounds.lean)} places along the row from where they are drawn.`;
  }

  const isLittle = apart.every((mm) => Math.abs(mm) <= perStitch);
  const closer = isLittle
    ? 'a little closer to the drawing, by less than one stitch in a round'
    : 'closer to the drawing';
  const [steps, others] = hasRounds
    ? [rounds.stepsByRound, spiral.stepsByRound]
    : [rounds.steps, spiral.steps];
  return [
    isFurther && isCloser
      ? 'Neither comes closer to the drawing everywhere.'
      : isFurther
        ? `Stitch by stitch comes ${closer}.`
        : isCloser
          ? `Even rounds come ${closer}.`
          : 'Both come as close to the drawing.',
    hasRounds ? 'Split by round,' : 'Without the split by round,',
    steps < 0.9 * others
      ? hasRounds
        ? 'even rounds repeat more and are easier to remember.'
        : 'even rounds take fewer steps to read.'
      : others < 0.9 * steps
        ? 'stitch by stitch takes fewer steps to read.'
        : 'both take about as many steps to read.',
  ].join(' ');
}

const sentence = (alternatives: readonly string[]): string => {
  const text = alternatives.join(', or ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

function explainRefusal(
  diagnostic: Extract<Diagnostic, { kind: 'invalid-geometry' }>,
  shape: Shape,
  { length, least }: Record<'length' | 'least', (mm: number) => string>,
): Omit<Explanation, 'weight'> {
  const names = partNames(shape);
  switch (diagnostic.problem) {
    case 'coincident-nodes':
      return {
        title: 'Nothing to crochet',
        what: `${names[diagnostic.segment]} ends at the height and the size with which it begins, so there is nothing in it.`,
        help: 'Change its length or the size at its end, or remove it.',
      };
    case 'fabric-length-too-short': {
      const { segment } = diagnostic;
      const [from, to] = [segment, segment + 1].map((node) => sizeOf(shape, node));
      const isSized = length(from) !== length(to);
      return {
        title: 'Not enough fabric',
        what: `${names[segment]} is set to ${length(diagnostic.mm)} of fabric. ${isSized ? `Getting from ${length(from)} to ${length(to)} around` : 'Getting from one end to the other'} takes more.`,
        help: `Set at least ${least(diagnostic.shortestMm)} there, or make its two ends more alike in size, outline and sideways shift.`,
      };
    }
    case 'fabric-length-not-met':
      return {
        title: 'The fabric length does not work out',
        what: `${names[diagnostic.segment]} is set to ${length(diagnostic.mm)} of fabric. The closest possible is ${length(diagnostic.reachedMm)}.`,
        help: 'Measure that part in height instead of along the fabric.',
      };
    case 'negative-radius':
      return {
        title: 'The side crosses the centre line',
        what: `${names[diagnostic.segment]} would be narrower than nothing.`,
        help: `${
          shape.segments[diagnostic.segment].curve.kind === 'free'
            ? 'Pull the square handles of its side away from the centre line'
            : 'Let its side bulge the other way'
        }, or make the side straight.`,
      };
    case 'vanishing-segment':
      return {
        title: 'The side turns back on the spot',
        what: `Rows of ${names[diagnostic.segment]} would lie on top of each other.`,
        help: 'Pull the handles of its side apart, or make the side straight.',
      };
    case 'pinched':
      return {
        title: 'Closes up in the middle',
        what: `Not even one stitch fits around at ${nameNode(shape, diagnostic.node)}, so the work cannot go on past it.`,
        help: 'Make it wider there, or remove the parts after it to end the object.',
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

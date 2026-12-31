import type { PatternSummary } from '../pattern/summary.ts';
import { METHOD_NAMES } from '../pattern/text.ts';
import type { ProjectContent } from '../projects/project.ts';
import { fabricOf, sizeOf } from '../shape/edits.ts';
import { sizesOf } from '../shape/view.ts';
import { Choice, RangeField } from '../ui/fields.tsx';
import { usePreferences } from '../ui/preferences.ts';
import { formatLength } from '../units.ts';

interface WholePanelProps {
  readonly content: ProjectContent;
  readonly pattern: PatternSummary | null;
  readonly isBusy: boolean;
  /** A part of it is crocheted already. */
  readonly isBegun: boolean;
  readonly onPreview: (content: ProjectContent) => void;
  readonly onCommit: (content: ProjectContent, joins?: string) => void;
}

/** Wider openings than this are not drawn closed without gathering, in mm across. */
const CLOSABLE = 30;

/** What holds for the object as a whole. */
export function WholePanel(props: WholePanelProps) {
  const { content, pattern, isBusy, isBegun, onPreview, onCommit } = props;
  const [{ unit }, setPreferences] = usePreferences();
  const { design, startsAt } = content;
  const { shape, generation } = design;
  const setSpread = (ridgeAvoidance: number): ProjectContent => ({
    ...content,
    design: { ...design, generation: { ...generation, ridgeAvoidance } },
  });
  const isInRounds = generation.method === 'even-rounds';
  const endAcross = sizeOf(shape, shape.segments.length) / Math.PI;
  const { height, width, depth } = sizesOf(shape);
  const fabric = shape.segments.reduce((sum, _, part) => sum + fabricOf(shape, part), 0);
  const isDeep = formatLength(width, unit) !== formatLength(depth, unit);
  return (
    <>
      <h2>Whole object</h2>
      <dl className="table">
        <dt>High</dt>
        <dd>{formatLength(height, unit)}</dd>
        <dt>Wide</dt>
        <dd>
          {formatLength(width, unit)}
          {isDeep && ` × ${formatLength(depth, unit)}`}
        </dd>
        <dt>Along the fabric</dt>
        <dd>{formatLength(fabric, unit)}</dd>
        <dt>Stitches</dt>
        <dd className={isBusy ? 'busy' : ''}>
          {pattern === null ? '–' : pattern.stitches.toLocaleString('en')}
        </dd>
      </dl>
      <Choice
        label="On the drawing, the work starts"
        value={startsAt}
        options={[
          { value: 'top', label: 'At the top', isDisabled: isBegun },
          { value: 'bottom', label: 'At the bottom', isDisabled: isBegun },
        ]}
        onChange={(value) => onCommit({ ...content, startsAt: value })}
      />
      <Choice
        label="The last round is"
        value={shape.end}
        options={[
          { value: 'open', label: 'Left open' },
          { value: 'closed', label: 'Pulled closed' },
        ]}
        onChange={(end) =>
          onCommit({ ...content, design: { ...design, shape: { ...shape, end } } })
        }
        hint={
          shape.end === 'closed' && endAcross > CLOSABLE
            ? `Gathers ${formatLength(endAcross, unit)} like a pouch. For a smooth end, drag the last point to the centre line.`
            : ''
        }
        lines={2}
      />
      <RangeField
        label="Spread of increases"
        value={generation.ridgeAvoidance}
        suffix=""
        min={0}
        max={4}
        step={0.25}
        digits={2}
        onPreview={(value) => onPreview(setSpread(value))}
        onCommit={(value, joins) => onCommit(setSpread(value), joins)}
        isDisabled={isInRounds}
        hint={
          isInRounds
            ? `Only for “${METHOD_NAMES.spiral}”. Even rounds are always scattered.`
            : 'Increases right above each other form visible lines. More of this scatters them, and single rounds meet their size a little less exactly.'
        }
        lines={3}
      />
      <Choice
        label="Show sizes in"
        value={unit}
        options={[
          { value: 'cm', label: 'cm' },
          { value: 'mm', label: 'mm' },
          { value: 'in', label: 'inches' },
        ]}
        onChange={(value) => setPreferences({ unit: value })}
        hint="You can type any of them everywhere, such as 4.5 in."
      />
    </>
  );
}

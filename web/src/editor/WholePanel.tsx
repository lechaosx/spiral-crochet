import type { Asked } from '../pattern/rest.ts';
import { METHOD_NAMES } from '../pattern/text.ts';
import type { ProjectContent } from '../projects/project.ts';
import { fabricOf, sizeOf } from '../shape/edits.ts';
import { sizesOf } from '../shape/view.ts';
import { Details } from '../ui/Details.tsx';
import { Choice } from '../ui/fields.tsx';
import { Help } from '../ui/Popup.tsx';
import { usePreferences } from '../ui/preferences.ts';
import { formatLength } from '../units.ts';
import { Increases } from './Increases.tsx';

interface WholePanelProps {
  readonly content: ProjectContent;
  /** What the ways to place its increases are compared for. */
  readonly asked: Asked;
  /** A part of it is crocheted already. */
  readonly isBegun: boolean;
  readonly onCommit: (content: ProjectContent) => void;
}

/** Wider openings than this are not drawn closed without gathering, in mm across. */
const CLOSABLE = 30;

/** What holds for the object as a whole. */
export function WholePanel(props: WholePanelProps) {
  const { content, asked, isBegun, onCommit } = props;
  const [{ unit }, setPreferences] = usePreferences();
  const { design, startsAt } = content;
  const { shape, generation } = design;
  const endAcross = sizeOf(shape, shape.segments.length) / Math.PI;
  const { height, width, depth } = sizesOf(shape);
  const fabric = shape.segments.reduce((sum, _, part) => sum + fabricOf(shape, part), 0);
  const isDeep = formatLength(width, unit) !== formatLength(depth, unit);
  return (
    <>
      <div className="heading">
        <h2>Whole object</h2>
        <Help about="About sizes">
          <p>You can type cm, mm and inches everywhere, such as 4.5 in.</p>
        </Help>
      </div>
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
      </dl>
      <Details
        title="Increases"
        summary={METHOD_NAMES[generation.method]}
        help={
          <>
            <p>
              Decreases are placed the same way. Right above each other they would form visible
              lines, so both ways keep them apart as far as the shape allows.
            </p>
            <p>Changing this changes the pattern, and not the shape.</p>
          </>
        }
      >
        <Increases {...{ content, asked, onCommit }} />
      </Details>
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
        label="Show sizes in"
        value={unit}
        options={[
          { value: 'cm', label: 'cm' },
          { value: 'mm', label: 'mm' },
          { value: 'in', label: 'inches' },
        ]}
        onChange={(value) => setPreferences({ unit: value })}
      />
      {/* At the end, where nothing is below what it comes to. */}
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
    </>
  );
}

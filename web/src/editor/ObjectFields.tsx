import { type Design, isTakenAbbreviation, type StitchLabel } from '@spiral-crochet/core';
import type { ProjectContent } from '../projects/project.ts';
import { sizeOf } from '../shape/edits.ts';
import { Details } from '../ui/Details.tsx';
import { Choice, LengthField, RangeField, TextField } from '../ui/fields.tsx';
import { usePreferences } from '../ui/preferences.ts';
import { formatLength } from '../units.ts';
import { KNOWN_STITCHES, renameStitch } from './stitch-names.ts';

interface ObjectFieldsProps {
  readonly content: ProjectContent;
  readonly onPreview: (content: ProjectContent) => void;
  readonly onCommit: (content: ProjectContent, joins?: string) => void;
}

/** Wider openings than this are not drawn closed without gathering, in mm across. */
const CLOSABLE = 30;

function refuseAbbreviation(text: string): string | null {
  if (text === '') return 'Type a short name, such as DC';
  return isTakenAbbreviation(text) ? `${text} already means something else in a pattern` : null;
}

/** What holds for the whole object. */
export function ObjectFields({ content, onPreview, onCommit }: ObjectFieldsProps) {
  const [{ unit }] = usePreferences();
  const { design, startsAt } = content;
  const { shape, gauge, generation } = design;
  const change = (part: Partial<Design>): ProjectContent => ({
    ...content,
    design: { ...design, ...part },
  });
  const setGauge = (part: Partial<Design['gauge']>, joins?: string) =>
    onCommit(change({ gauge: { ...gauge, ...part } }), joins);
  const { stitch } = generation;
  const setStitch = (next: StitchLabel) =>
    onCommit(change({ generation: { ...generation, stitch: next } }));
  const setSpread = (ridgeAvoidance: number) =>
    change({ generation: { ...generation, ridgeAvoidance } });

  const endAcross = sizeOf(shape, shape.segments.length) / Math.PI;
  const swatch = unit === 'in' ? { mm: 101.6, name: '4 inches' } : { mm: 100, name: '10 cm' };
  const inSwatch = (mm: number) => Number((swatch.mm / mm).toFixed(1));
  return (
    <section className="inspector object" aria-labelledby="object-title">
      <h2 id="object-title">Whole object</h2>
      <Details
        title="Yarn and tension"
        summary={`${inSwatch(gauge.stitchWidth)} stitches in ${swatch.name}`}
      >
        <TextField
          label="Kind of stitch"
          text={stitch.name}
          suggestions={KNOWN_STITCHES.map(({ name }) => name)}
          onCommit={(name) => setStitch(renameStitch(stitch, name))}
          hint="Any stitch, as long as you work the whole piece in it."
        />
        <TextField
          label="Short name in the pattern"
          text={stitch.abbreviation}
          refuse={refuseAbbreviation}
          onCommit={(abbreviation) => setStitch({ ...stitch, abbreviation })}
        />
        <p className="hint">
          Crochet a small piece with your yarn, hook and stitch, and measure it. Measure again
          whenever you change one of them. The size of your object stays as it is, and the number of
          stitches follows.
        </p>
        <LengthField
          label="Width of 10 stitches"
          mm={gauge.stitchWidth * 10}
          unit={unit}
          min={5}
          max={1000}
          extraDigits={1}
          onCommit={(mm, joins) => setGauge({ stitchWidth: mm / 10 }, joins)}
        />
        <LengthField
          label="Height of 10 rows"
          mm={gauge.rowHeight * 10}
          unit={unit}
          min={5}
          max={1000}
          extraDigits={1}
          onCommit={(mm, joins) => setGauge({ rowHeight: mm / 10 }, joins)}
        />
        <p className="hint">
          That is {inSwatch(gauge.stitchWidth)} stitches and {inSwatch(gauge.rowHeight)} rows in{' '}
          {swatch.name}. Every piece turns out a little different, easily by a few per cent.
        </p>
        <LengthField
          label="Thickness of the fabric"
          mm={gauge.thickness}
          unit={unit}
          min={0.1}
          max={100}
          extraDigits={1}
          onCommit={(thickness, joins) => setGauge({ thickness }, joins)}
          hint="Only used to tell where a bend is too tight and where layers touch. It does not change the pattern."
        />
      </Details>
      <Details title="Start and end" summary={shape.end === 'open' ? 'Open end' : 'Closed end'}>
        <Choice
          label="On the drawing, the work starts"
          value={startsAt}
          options={[
            { value: 'top', label: 'At the top' },
            { value: 'bottom', label: 'At the bottom' },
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
          onChange={(end) => onCommit(change({ shape: { ...shape, end } }))}
          hint={
            shape.end === 'closed' && endAcross > CLOSABLE
              ? `This gathers an opening of ${formatLength(endAcross, unit)} like a pouch. For a smooth end, drag the last point to the centre line.`
              : undefined
          }
        />
      </Details>
      <Details
        title="Spread of increases"
        summary={generation.ridgeAvoidance === 0 ? 'Off' : String(generation.ridgeAvoidance)}
      >
        <RangeField
          label="Keep them apart"
          value={generation.ridgeAvoidance}
          suffix=""
          min={0}
          max={4}
          step={0.25}
          digits={2}
          onPreview={(value) => onPreview(setSpread(value))}
          onCommit={(value, joins) => onCommit(setSpread(value), joins)}
          hint="Increases right above each other form visible lines. More of this scatters them, and the size of single rounds is met a little less exactly. 0 only looks at the size."
        />
      </Details>
    </section>
  );
}

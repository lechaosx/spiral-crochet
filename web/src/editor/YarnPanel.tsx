import { type Gauge, isTakenAbbreviation } from '@spiral-crochet/core';
import { type KnownSize, knownGauge, withMaterial, withSetGauge } from '../projects/material.ts';
import type { ProjectContent } from '../projects/project.ts';
import { LengthField, NumberField, TextField } from '../ui/fields.tsx';
import { usePreferences } from '../ui/preferences.ts';
import type { Unit } from '../units.ts';
import { KNOWN_STITCHES, renameStitch } from './stitch-names.ts';

interface YarnPanelProps {
  readonly content: ProjectContent;
  readonly onCommit: (content: ProjectContent, joins?: string) => void;
}

export function materialText({ yarn, hookMm }: ProjectContent['material']): string {
  const hook = hookMm === null ? null : `${Number(hookMm.toFixed(2))} mm hook`;
  return [yarn || (hook ? 'Yarn not noted' : 'Yarn and hook not noted'), hook]
    .filter(Boolean)
    .join(', ');
}

const swatchIn = (unit: Unit) =>
  unit === 'in' ? { mm: 101.6, name: '4 inches' } : { mm: 100, name: '10 cm' };

/** What the gauge comes to in a swatch, and where it is from. */
export function gaugeText(content: ProjectContent, unit: Unit): string {
  const { gauge } = content.design;
  const swatch = swatchIn(unit);
  const [stitches, rows] = [gauge.stitchWidth, gauge.rowHeight].map((mm) =>
    Number((swatch.mm / mm).toFixed(1)),
  );
  const { stitchWidth, rowHeight } = knownGauge(content);
  const isGuess = [stitchWidth, rowHeight].some(({ origin }) => origin === 'estimate');
  return `${stitches} stitches, ${rows} rows in ${swatch.name}${isGuess ? ', estimated' : ''}`;
}

function refuseAbbreviation(text: string): string | null {
  if (text === '') return 'Type a short name, such as DC';
  return isTakenAbbreviation(text) ? `${text} already means something else in a pattern` : null;
}

/** Where a size of the gauge comes from, and how far to trust it. */
function originText({ origin, uncertainty }: KnownSize): string {
  if (origin === 'set') {
    return 'Belongs to this project: typed in here, or kept from when it was made.';
  }
  const percent = Math.round((uncertainty ?? 0) * 100);
  return origin === 'earlier-hat'
    ? `Measured on an earlier hat in this yarn, hook and stitch. Yours can easily differ by ${percent}\u00a0%.`
    : `Estimated and not measured. Yours can easily differ by ${percent}\u00a0%.`;
}

/** The yarn, the hook, the stitch, and how large a stitch comes out with them. */
export function YarnPanel({ content, onCommit }: YarnPanelProps) {
  const [{ unit }] = usePreferences();
  const { material, design } = content;
  const { gauge, generation } = design;
  const { stitch } = generation;
  const known = knownGauge(content);
  const setGauge = (part: Partial<Gauge>, joins?: string) =>
    onCommit(withSetGauge(content, part), joins);
  return (
    <>
      <h2>Yarn and tension</h2>
      <TextField
        label="Yarn"
        text={material.yarn}
        onCommit={(yarn) => onCommit(withMaterial(content, { yarn }))}
        hint="Any name that you will know it by."
      />
      <div className="pair room">
        <NumberField
          label="Hook"
          value={material.hookMm}
          suffix="mm"
          min={0.5}
          max={50}
          step={0.5}
          digits={2}
          onCommit={(hookMm, joins) => onCommit(withMaterial(content, { hookMm }), joins)}
        />
        <TextField
          label="Short name in the pattern"
          text={stitch.abbreviation}
          refuse={refuseAbbreviation}
          onCommit={(abbreviation) =>
            onCommit(withMaterial(content, { stitch: { ...stitch, abbreviation } }))
          }
        />
      </div>
      <TextField
        label="Kind of stitch"
        text={stitch.name}
        suggestions={KNOWN_STITCHES.map(({ name }) => name)}
        onCommit={(name) => onCommit(withMaterial(content, { stitch: renameStitch(stitch, name) }))}
        hint="Any stitch, as long as you work the whole piece in it."
      />
      <h3>How large it comes out</h3>
      <LengthField
        label="Width of 10 stitches"
        mm={gauge.stitchWidth * 10}
        unit={unit}
        min={5}
        max={1000}
        extraDigits={1}
        onCommit={(mm, joins) => setGauge({ stitchWidth: mm / 10 }, joins)}
        hint={originText(known.stitchWidth)}
        lines={2}
      />
      <LengthField
        label="Height of 10 rows"
        mm={gauge.rowHeight * 10}
        unit={unit}
        min={5}
        max={1000}
        extraDigits={1}
        onCommit={(mm, joins) => setGauge({ rowHeight: mm / 10 }, joins)}
        hint={originText(known.rowHeight)}
        lines={2}
      />
      <LengthField
        label="Thickness of the fabric"
        mm={gauge.thickness}
        unit={unit}
        min={0.1}
        max={100}
        extraDigits={1}
        onCommit={(thickness, joins) => setGauge({ thickness }, joins)}
        hint={originText(known.thickness)}
        lines={2}
      />
      <p className="hint">
        Only used to tell where a bend is too tight and where layers touch. It does not change the
        pattern.
      </p>
      <p className="hint">
        These sizes belong to the yarn, the hook and the stitch together, and change when you change
        one of them. Crochet a small piece and measure it: every piece turns out a little different,
        easily by a few per cent. The size of your object stays as it is, and the number of stitches
        follows.
      </p>
    </>
  );
}

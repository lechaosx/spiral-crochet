import { type Gauge, isTakenAbbreviation } from '@spiral-crochet/core';
import { knownGauge, withMaterial, withSetGauge } from '../projects/material.ts';
import type { ProjectContent } from '../projects/project.ts';
import { LengthField, NumberField, TextField } from '../ui/fields.tsx';
import { Help } from '../ui/Popup.tsx';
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
  return isTakenAbbreviation(text) ? `${text} already means something else` : null;
}

const NAMES = { stitchWidth: 'width', rowHeight: 'height', thickness: 'thickness' } as const;

const listed = (words: readonly string[]) => new Intl.ListFormat('en-GB').format(words);

/** Where the sizes of the gauge come from, and how far to trust them. */
function originText(known: ReturnType<typeof knownGauge>): string {
  const sizes = (Object.keys(NAMES) as (keyof typeof NAMES)[]).map((key) => ({
    name: NAMES[key],
    ...known[key],
  }));
  const set = sizes.filter(({ origin }) => origin === 'set');
  const others = sizes.filter(({ origin }) => origin !== 'set');
  const off = others.map(
    ({ name, uncertainty }) => `${Math.round(100 * (uncertainty ?? 0))}\u00a0% in ${name}`,
  );
  const from = {
    estimate: 'Estimated and not measured',
    'earlier-hat': 'Measured on an earlier hat in this yarn, hook and stitch',
    set: '',
  };
  const setHere = listed(set.map(({ name }) => name));
  return [
    ...others
      .slice(0, 1)
      .map(({ origin }) => `${from[origin]}. Yours can easily differ by ${listed(off)}.`),
    set.length === sizes.length
      ? 'Set for this project. Every piece still turns out a little different.'
      : set.length > 0 &&
        `${setHere.charAt(0).toUpperCase()}${setHere.slice(1)} ${set.length === 1 ? 'is' : 'are'} set for this project.`,
  ]
    .filter(Boolean)
    .join(' ');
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
      <div className="heading">
        <h2>Yarn and tension</h2>
        <Help about="About yarn and tension">
          <p>
            The yarn can have any name that you will know it by. Any kind of stitch will do, as long
            as you work the whole piece in it.
          </p>
          <p>
            The sizes belong to the yarn, the hook and the stitch together, and change when you
            change one of them. Crochet a small piece and measure it. The size of your object stays
            as it is, and the number of stitches follows.
          </p>
          <p>
            The thickness is only used to tell where a bend is too tight and where layers touch. It
            does not change the pattern.
          </p>
        </Help>
      </div>
      <TextField
        label="Yarn"
        text={material.yarn}
        onCommit={(yarn) => onCommit(withMaterial(content, { yarn }))}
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
      <LengthField
        label="Thickness of the fabric"
        mm={gauge.thickness}
        unit={unit}
        min={0.1}
        max={100}
        extraDigits={1}
        onCommit={(thickness, joins) => setGauge({ thickness }, joins)}
      />
      <p className="hint">{originText(known)}</p>
    </>
  );
}

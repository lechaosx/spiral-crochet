import { type Gauge, isTakenAbbreviation } from '@spiral-crochet/core';
import { hookText, swatchOf } from '../pattern/text.ts';
import { EARLIER_HAT, knownGauge, withMaterial, withSetGauge } from '../projects/material.ts';
import type { ProjectContent } from '../projects/project.ts';
import { LengthField, NumberField, TextField } from '../ui/fields.tsx';
import { usePreferences } from '../ui/preferences.ts';
import { Sheet } from '../ui/Sheet.tsx';
import type { Unit } from '../units.ts';
import { KNOWN_STITCHES, readStitchText, stitchText } from './stitch-names.ts';

interface YarnPanelProps {
  readonly content: ProjectContent;
  readonly onCommit: (content: ProjectContent, joins?: string) => void;
  readonly onClose: () => void;
}

/** What it is worked with, in a few words: what was noted, or else the stitch and its width. */
export function workedWith({ material, design }: ProjectContent, unit: Unit): string {
  const { yarn, hookMm } = material;
  const isNoted = yarn !== '' && yarn !== EARLIER_HAT.material.yarn;
  if (!isNoted) {
    const { stitches, size } = swatchOf(design.gauge, unit);
    return `${design.generation.stitch.abbreviation}, ${stitches} stitches in ${size}`;
  }
  return hookMm === null ? yarn : `${yarn}, ${hookText(hookMm)}`;
}

function refuseStitch(text: string): string | null {
  const { abbreviation } = readStitchText(text);
  if (abbreviation === '') return 'Type a short name, such as DC';
  return isTakenAbbreviation(abbreviation) ? `${abbreviation} already means something else` : null;
}

/** How far off the sizes can be that were not measured, or null if all were. */
function doubtAbout({ stitchWidth, rowHeight }: ReturnType<typeof knownGauge>): string | null {
  const [width, height] = [stitchWidth, rowHeight].map(({ uncertainty }) => uncertainty ?? 0);
  const off = Math.round(100 * Math.max(width, height));
  if (off === 0) return null;
  const what = width === 0 ? 'Height' : height === 0 ? 'Width' : 'Sizes';
  return `${what} can be off by ${off}\u00a0% with your yarn. Measure a small piece.`;
}

/** The yarn, the hook, the stitch, and how large a stitch comes out with them. */
export function YarnPanel({ content, onCommit, onClose }: YarnPanelProps) {
  const [{ unit }] = usePreferences();
  const { material, design } = content;
  const { gauge, generation } = design;
  const { stitch } = generation;
  const doubt = doubtAbout(knownGauge(content));
  const setGauge = (part: Partial<Gauge>, joins?: string) =>
    onCommit(withSetGauge(content, part), joins);
  return (
    <Sheet title="Yarn and stitch" from="Whole object" onClose={onClose}>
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
      </div>
      <TextField
        label="Stitch"
        text={stitchText(stitch)}
        suggestions={KNOWN_STITCHES.map(stitchText)}
        refuse={refuseStitch}
        onCommit={(text) => onCommit(withMaterial(content, { stitch: readStitchText(text) }))}
      />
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
      {doubt !== null && <p className="hint">{doubt}</p>}
    </Sheet>
  );
}

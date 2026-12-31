import type { Chosen } from '../pattern/chosen.ts';
import type { PatternSummary } from '../pattern/summary.ts';
import type { StartsAt } from '../shape/view.ts';
import type { Unit } from '../units.ts';
import { CutControls, type CutPlace } from './CutControls.tsx';
import { DifferenceLegend } from './Legend.tsx';
import { StitchBar } from './StitchBar.tsx';
import type { Picture, Sight } from './scene.ts';

const LEFT_OUT = 'Stretch, drape, stuffing and corners that soften are not shown.';

const ABOUT: Record<Picture, string> = {
  stitches: `The stitches, where their counts and size put them. ${LEFT_OUT}`,
  drawn: 'The shape the way you drew it, without stitches.',
  both: `The stitches, and the shape you drew as lines. ${LEFT_OUT}`,
  difference: LEFT_OUT,
};

interface StitchPanelProps {
  readonly pattern: PatternSummary | null;
  readonly isOld: boolean;
  readonly chosen: Chosen | null;
  readonly onChoose: (chosen: Chosen | null) => void;
  readonly picture: Picture;
  readonly hasSpiral: boolean;
  readonly place: CutPlace | null;
  readonly cut: Sight['cut'];
  readonly onCut: (place: CutPlace) => void;
  readonly onFaceCut: () => void;
  readonly startsAt: StartsAt;
  readonly unit: Unit;
}

/** What is known about the chosen stitch, and about what the object shows. */
export function StitchPanel(props: StitchPanelProps) {
  const { pattern, isOld, chosen, onChoose, picture, hasSpiral, place, cut, unit } = props;
  if (pattern === null) return <p className="hint empty">Stitches appear with the pattern.</p>;
  return (
    <>
      <h2>Stitch</h2>
      <StitchBar {...{ pattern, isOld, chosen, onChoose, unit }} />
      {place !== null && (
        <CutControls
          cut={place}
          edges={cut?.edges ?? null}
          plane={cut?.plane ?? null}
          model={pattern.object}
          startsAt={props.startsAt}
          unit={unit}
          onChange={props.onCut}
          onFace={props.onFaceCut}
        />
      )}
      <section className="object-notes">
        <h3>What the object shows</h3>
        {picture === 'difference' && (
          <DifferenceLegend model={pattern.object} unit={unit} onChoose={isOld ? null : onChoose} />
        )}
        <p className="hint">
          {ABOUT[picture]}
          {hasSpiral && ' The line follows the work of a right-handed crocheter from its start.'}
        </p>
      </section>
    </>
  );
}

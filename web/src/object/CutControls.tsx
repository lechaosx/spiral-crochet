import { Eye } from 'lucide-react';
import { useId } from 'react';
import type { Selection } from '../editor/selection.ts';
import type { StartsAt } from '../shape/view.ts';
import { Choice } from '../ui/fields.tsx';
import { formatLength, type Unit } from '../units.ts';
import type { Cut, Plane } from './cut.ts';
import { type ObjectModel, tileOf } from './model.ts';

/** Where the object is cut open: at a height, in mm from the start, or in a direction, in degrees. */
export type CutPlace =
  | { readonly kind: 'across'; readonly height: number }
  | { readonly kind: 'along'; readonly turned: number };

/** Heights count from the first point, down the page if that is at the top. */
const upFrom = (startsAt: StartsAt) => (startsAt === 'top' ? -1 : 1);

export function planeOf(cut: CutPlace, startsAt: StartsAt): Plane {
  if (cut.kind === 'across') {
    return { normal: { x: 0, y: 1, z: 0 }, at: cut.height * upFrom(startsAt) };
  }
  const angle = (cut.turned * Math.PI) / 180;
  return { normal: { x: Math.sin(angle), y: 0, z: Math.cos(angle) }, at: 0 };
}

/** Heights at which there is something to cut. */
function heightsOf({ bounds: { from, to } }: ObjectModel, startsAt: StartsAt) {
  const [a, b] = [from.y * upFrom(startsAt), to.y * upFrom(startsAt)];
  const margin = Math.min(0.5, Math.abs(b - a) / 4);
  return { least: Math.min(a, b) + margin, most: Math.max(a, b) - margin };
}

const clamp = (value: number, { least, most }: ReturnType<typeof heightsOf>) =>
  Math.min(most, Math.max(least, value));

/** A new cut goes through what is chosen, or else through the middle. */
export function startingCut(
  kind: CutPlace['kind'],
  model: ObjectModel,
  startsAt: StartsAt,
  stitch: number | null,
  selection: Selection | null,
): CutPlace {
  if (kind === 'along') return { kind, turned: 0 };
  const heights = heightsOf(model, startsAt);
  const point = selection === null ? undefined : model.drawn.points[selection.index];
  // Above the stitch, because what is above a cut is taken away.
  const chosen =
    stitch !== null ? Math.max(...tileOf(model, stitch).map(({ y }) => y)) : point?.[1];
  const height =
    chosen === undefined ? (heights.least + heights.most) / 2 : chosen * upFrom(startsAt);
  return { kind, height: clamp(height, heights) };
}

interface CutControlsProps {
  readonly cut: CutPlace;
  readonly plane: Plane | null;
  readonly edges: Cut | null;
  readonly model: ObjectModel;
  readonly startsAt: StartsAt;
  readonly unit: Unit;
  readonly onChange: (cut: CutPlace) => void;
  readonly onKind: (kind: CutPlace['kind']) => void;
  readonly onFace: () => void;
}

export function CutControls(props: CutControlsProps) {
  const { cut, plane, edges, model, startsAt, unit, onChange, onKind, onFace } = props;
  const id = useId();
  const heights = heightsOf(model, startsAt);
  const sizeOf = (pairs: Float32Array) =>
    plane === null || pairs.length === 0
      ? 'nothing'
      : extentsIn(pairs, plane)
          .map((mm) => formatLength(mm, unit))
          .join(' × ');
  return (
    <section className="cut-controls" aria-label="Cut">
      <Choice
        label="Cut open"
        isLabelHidden
        value={cut.kind}
        options={[
          { value: 'along', label: 'Lengthwise' },
          { value: 'across', label: 'Across' },
        ]}
        onChange={onKind}
      />
      <div className="field">
        <label htmlFor={id}>
          {cut.kind === 'across'
            ? `${formatLength(clamp(cut.height, heights), unit)} from the start`
            : `Turned by ${cut.turned}°`}
        </label>
        <input
          id={id}
          type="range"
          {...(cut.kind === 'across'
            ? { min: heights.least, max: heights.most, step: 0.5 }
            : { min: -180, max: 180, step: 5 })}
          value={cut.kind === 'across' ? clamp(cut.height, heights) : cut.turned}
          onChange={(event) => {
            const value = Number(event.target.value);
            onChange(
              cut.kind === 'across'
                ? { kind: 'across', height: value }
                : { kind: 'along', turned: value },
            );
          }}
        />
      </div>
      <button type="button" onClick={onFace}>
        <Eye aria-hidden="true" />
        Look straight at it
      </button>
      {edges && (
        <dl className="cut-sizes">
          <div>
            <dt>Drawn</dt>
            <dd>{sizeOf(edges.drawn)}</dd>
          </div>
          <div>
            <dt>Stitched</dt>
            <dd>{sizeOf(edges.fabric)}</dd>
          </div>
        </dl>
      )}
    </section>
  );
}

/** How wide and how deep or high a cut is, through the middle of the fabric. */
function extentsIn(pairs: Float32Array, { normal }: Plane): readonly [number, number] {
  const isAcross = normal.y !== 0;
  const [u, v] = [
    { least: Number.POSITIVE_INFINITY, most: Number.NEGATIVE_INFINITY },
    { least: Number.POSITIVE_INFINITY, most: Number.NEGATIVE_INFINITY },
  ];
  for (let i = 0; i < pairs.length; i += 3) {
    const across = isAcross ? pairs[i] : pairs[i] * normal.z - pairs[i + 2] * normal.x;
    const other = isAcross ? pairs[i + 2] : pairs[i + 1];
    u.least = Math.min(u.least, across);
    u.most = Math.max(u.most, across);
    v.least = Math.min(v.least, other);
    v.most = Math.max(v.most, other);
  }
  return [u.most - u.least, v.most - v.least];
}

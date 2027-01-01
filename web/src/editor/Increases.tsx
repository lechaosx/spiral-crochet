import type { Design, Method } from '@spiral-crochet/core';
import { useId, useRef } from 'react';
import type { Asked } from '../pattern/rest.ts';
import type { PatternMeasures } from '../pattern/summary.ts';
import { METHOD_BRIEFS, METHOD_NAMES } from '../pattern/text.ts';
import { type LatestComparison, useComparison } from '../pattern/use-comparison.ts';
import { verdictOn } from '../pattern/wording.ts';
import type { ProjectContent } from '../projects/project.ts';
import { USUAL_RIDGE_AVOIDANCE } from '../projects/starting-shapes.ts';
import { Popup } from '../ui/Popup.tsx';
import { usePreferences } from '../ui/preferences.ts';
import { formatLength, type Unit } from '../units.ts';

const METHODS: readonly Method[] = ['spiral', 'even-rounds'];

interface IncreasesProps {
  readonly content: ProjectContent;
  /** What both ways are compared for. */
  readonly asked: Asked;
  readonly onCommit: (content: ProjectContent) => void;
}

/** Where the increases and decreases go, and what the two ways to place them come to. */
export function Increases({ content, asked, onCommit }: IncreasesProps) {
  const name = useId();
  const ways = useRef<HTMLFieldSetElement>(null);
  const [{ unit }] = usePreferences();
  const both = useComparison(asked);
  const { design } = content;
  const { method, ridgeAvoidance } = design.generation;
  const placed = (change: Partial<Design['generation']>): ProjectContent => ({
    ...content,
    design: { ...design, generation: { ...design.generation, ...change } },
  });
  return (
    <>
      <fieldset ref={ways} className="ways">
        <legend className="visually-hidden">How increases and decreases are placed</legend>
        {METHODS.map((one) => (
          <label key={one}>
            <input
              type="radio"
              name={name}
              checked={one === method}
              onChange={() => onCommit(placed({ method: one }))}
            />
            <span>
              {METHOD_NAMES[one]}
              <small className="brief">{METHOD_BRIEFS[one]}</small>
            </span>
          </label>
        ))}
      </fieldset>
      <Popup label="The two ways compared" className="compare" opener="Compare the two">
        <MethodTable {...both} design={design} unit={unit} />
      </Popup>
      {method === 'spiral' && ridgeAvoidance !== USUAL_RIDGE_AVOIDANCE && (
        <>
          <p className="hint">
            {ridgeAvoidance < USUAL_RIDGE_AVOIDANCE
              ? 'In this object, more increases than usual lie right above each other.'
              : 'In this object, increases are kept apart more than usual.'}
          </p>
          <button
            type="button"
            className="compare"
            onClick={() => {
              onCommit(placed({ ridgeAvoidance: USUAL_RIDGE_AVOIDANCE }));
              // This button goes.
              ways.current?.querySelector<HTMLElement>(':checked')?.focus();
            }}
          >
            Place them as usual
          </button>
        </>
      )}
    </>
  );
}

interface MethodTableProps extends LatestComparison {
  readonly design: Design;
  readonly unit: Unit;
}

interface Row {
  readonly name: string;
  readonly show: (measures: PatternMeasures) => string;
}

/** What both ways come to for this object, side by side. */
function MethodTable(props: MethodTableProps) {
  const { comparison, isCurrent, hasFailed, design, unit } = props;
  const [{ hasRounds }] = usePreferences();
  const { method } = design.generation;
  // Differences are too small for centimetres.
  const small = (mm: number) => formatLength(mm, unit === 'in' ? 'in' : 'mm', 1);
  const groups: readonly { readonly title: string | null; readonly rows: readonly Row[] }[] = [
    {
      title: null,
      rows: [{ name: 'Stitches', show: ({ stitches }) => stitches.toLocaleString('en') }],
    },
    {
      title: 'Off the drawing',
      rows: [
        { name: 'At most', show: ({ furthest }) => small(furthest) },
        { name: 'Typically', show: ({ typical }) => small(typical) },
      ],
    },
    {
      title: 'Steps to read, repeats counted once',
      rows: [
        { name: 'Not split', show: ({ steps }) => steps.toLocaleString('en') },
        { name: 'Split by round', show: ({ stepsByRound }) => stepsByRound.toLocaleString('en') },
      ],
    },
    {
      title: 'INC or DEC right above another',
      rows: [
        {
          name: 'Share',
          show: ({ stacked }) => (stacked === null ? 'none' : `${Math.round(100 * stacked)} %`),
        },
      ],
    },
  ];
  return (
    <section className="methods" aria-busy={!isCurrent}>
      <h3 id="methods-title">The two ways compared</h3>
      <table aria-labelledby="methods-title" className={isCurrent ? '' : 'busy'}>
        <thead>
          <tr>
            <td />
            {METHODS.map((one) => (
              <th key={one} scope="col" className={one === method ? 'current' : ''}>
                {METHOD_NAMES[one]}
              </th>
            ))}
          </tr>
        </thead>
        {groups.map(({ title, rows }) => (
          <tbody key={title}>
            {title !== null && (
              <tr>
                <th scope="rowgroup" colSpan={3}>
                  {title}
                </th>
              </tr>
            )}
            {rows.map(({ name, show }) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                {METHODS.map((one) => (
                  <td key={one} className={one === method ? 'current' : ''}>
                    {comparison === null ? '–' : show(comparison[one])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
      {hasFailed ? (
        <p className="hint" role="alert">
          The two ways could not be compared because of a fault in the app. The pattern itself is
          not affected.
        </p>
      ) : (
        <p className="hint">
          {comparison === null ? '' : verdictOn(comparison, design, unit, hasRounds)}
        </p>
      )}
    </section>
  );
}

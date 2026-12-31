import type { Design, Method } from '@spiral-crochet/core';
import { useId, useMemo } from 'react';
import { countAhead } from '../crochet/ahead.ts';
import type { PatternMeasures, PatternSummary } from '../pattern/summary.ts';
import { METHOD_BRIEFS, METHOD_NAMES, summaryOf } from '../pattern/text.ts';
import type { LatestComparison } from '../pattern/use-comparison.ts';
import { verdictOn } from '../pattern/wording.ts';
import { Popup } from '../ui/Popup.tsx';
import { usePreferences } from '../ui/preferences.ts';
import { formatLength, type Unit } from '../units.ts';

const METHODS: readonly Method[] = ['spiral', 'even-rounds'];

interface WaysProps {
  readonly method: Method;
  readonly onChange: (method: Method) => void;
  readonly both: LatestComparison;
  readonly pattern: PatternSummary | null;
  readonly design: Design;
  readonly unit: Unit;
}

/** The two patterns that there are for an object, one of which is the one that is shown and made. */
export function Ways({ method, onChange, both, pattern, design, unit }: WaysProps) {
  const name = useId();
  const shaping = useMemo(
    () => (pattern === null ? { increases: 0, decreases: 0 } : countAhead(pattern, 0)),
    [pattern],
  );
  return (
    <div className="ways">
      <fieldset>
        <legend className="visually-hidden">Which pattern to crochet by</legend>
        {METHODS.map((one) => (
          <label key={one}>
            <input
              type="radio"
              name={name}
              checked={one === method}
              onChange={() => onChange(one)}
            />
            <span>
              {METHOD_NAMES[one]} <small className="brief">{METHOD_BRIEFS[one]}</small>
            </span>
          </label>
        ))}
      </fieldset>
      {/* Both have their room, so that the pattern below stays where it is. */}
      <p className="about-way">
        {METHODS.map((one) => (
          <span key={one} aria-hidden={one !== method}>
            {summaryOf(one, shaping)}
          </span>
        ))}
      </p>
      <Popup label="The two patterns compared" className="compare" opener="Compare">
        <MethodTable {...both} design={design} unit={unit} />
      </Popup>
    </div>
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
      <h3 id="methods-title">The two patterns compared</h3>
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
          The two patterns could not be compared because of a fault in the app. The pattern itself
          is not affected.
        </p>
      ) : (
        <p className="hint">
          {comparison === null ? '' : verdictOn(comparison, design, unit, hasRounds)}
        </p>
      )}
    </section>
  );
}

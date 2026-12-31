import type { Design, Method } from '@spiral-crochet/core';
import type { PatternMeasures } from '../pattern/summary.ts';
import { METHOD_NAMES } from '../pattern/text.ts';
import type { LatestComparison } from '../pattern/use-comparison.ts';
import { verdictOn } from '../pattern/wording.ts';
import { Choice } from '../ui/fields.tsx';
import { usePreferences } from '../ui/preferences.ts';
import { formatLength, type Unit } from '../units.ts';

const METHODS: readonly Method[] = ['spiral', 'even-rounds'];

interface MethodChoiceProps {
  readonly method: Method;
  readonly onChange: (method: Method) => void;
}

/** How the increases and decreases of the object are placed, and how that is read as rounds. */
export function MethodChoice({ method, onChange }: MethodChoiceProps) {
  const [{ hasRounds }, setPreferences] = usePreferences();
  return (
    <section className="method" aria-label="How the pattern is made">
      <Choice
        label="Increases and decreases"
        value={method}
        options={METHODS.map((value) => ({ value, label: METHOD_NAMES[value] }))}
        onChange={onChange}
      />
      <label className="check">
        <input
          type="checkbox"
          checked={hasRounds}
          onChange={(event) => setPreferences({ hasRounds: event.target.checked })}
        />
        Split the pattern by round
      </label>
    </section>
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
export function MethodTable(props: MethodTableProps) {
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

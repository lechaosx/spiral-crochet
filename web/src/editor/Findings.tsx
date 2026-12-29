import type { Finding } from '../pattern/summary.ts';
import type { Explanation } from '../pattern/wording.ts';
import type { Shape } from '../shape/nodes.ts';
import { WeightIcon } from './WeightIcon.tsx';

export interface FindingEntry extends Explanation {
  readonly finding: Finding;
}

interface FindingsProps {
  readonly entries: readonly FindingEntry[];
  readonly active: Finding | null;
  readonly onChoose: (finding: Finding) => void;
  readonly onRemedy: (shape: Shape) => void;
  readonly state: 'none' | 'updating' | 'current';
  readonly hasFailed: boolean;
}

export function Findings(props: FindingsProps) {
  const { entries, active, onChoose, onRemedy, state, hasFailed } = props;
  if (hasFailed) {
    return (
      <p className="findings error" role="alert">
        The pattern could not be worked out because of a fault in the app. Undo the last change, or
        try another size.
      </p>
    );
  }
  if (entries.length === 0) {
    return (
      <p className="findings" aria-busy={state !== 'current'}>
        {state === 'none' ? 'Checking the shape…' : 'This can be crocheted as drawn.'}
      </p>
    );
  }
  // One is opened out at a time, so that the others stay in sight.
  const open = entries.find(({ finding }) => finding === active) ?? entries[0];
  return (
    <ul className="findings" aria-label="About this shape" aria-busy={state !== 'current'}>
      {entries.map((entry, i) => (
        <li key={i}>
          <button
            type="button"
            aria-pressed={entry.finding === active}
            onClick={() => onChoose(entry.finding)}
          >
            <WeightIcon weight={entry.weight} />
            <span>
              <strong>{entry.title}</strong>
              {entry === open && (
                <>
                  <span>{entry.what}</span>
                  <span className="help">{entry.help}</span>
                </>
              )}
            </span>
          </button>
          {entry === open && entry.remedy && (
            <button
              type="button"
              className="remedy"
              disabled={state !== 'current'}
              onClick={() => entry.remedy && onRemedy(entry.remedy.shape)}
            >
              {entry.remedy.label}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

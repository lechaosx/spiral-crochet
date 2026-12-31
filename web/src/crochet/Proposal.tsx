import type { FindingEntry } from '../editor/Findings.tsx';
import type { PatternState, PatternSummary } from '../pattern/summary.ts';
import { Choice } from '../ui/fields.tsx';
import { countAhead } from './ahead.ts';

interface PlanCardProps {
  readonly isOpen: boolean;
  readonly state: PatternState;
  /** Which of the two plans the object shows. */
  readonly shown: 'after' | 'before';
  readonly onShow: (shown: 'after' | 'before') => void;
  readonly onOpen: (isOpen: boolean) => void;
}

/** Lies over the object as long as there is another plan to decide on. */
export function PlanCard({ isOpen, state, shown, onShow, onOpen }: PlanCardProps) {
  return (
    <div className="plan-card">
      {isOpen && state !== 'old' ? (
        <Choice
          label="On the object"
          isLabelHidden
          value={shown}
          options={[
            { value: 'after', label: 'New plan' },
            { value: 'before', label: 'Plan before' },
          ]}
          onChange={onShow}
        />
      ) : (
        <span>
          {state === 'old' ? 'The new shape cannot be crocheted' : 'A new plan for the rest'}
        </span>
      )}
      <button type="button" onClick={() => onOpen(!isOpen)}>
        {isOpen ? 'Decide later' : 'Look at it'}
      </button>
    </div>
  );
}

interface ProposalProps {
  /** The plan that is followed, and the one for the rest as it is drawn now. */
  readonly before: PatternSummary | null;
  readonly after: PatternSummary | null;
  /** Stitches that are made, in the plan before and in the new one. */
  readonly made: number;
  readonly madeThen: number;
  /** The live stitches as they were counted, if that is what changed. */
  readonly counted: number | null;
  readonly state: PatternState;
  readonly findings: readonly FindingEntry[];
  readonly onKeep: () => void;
  readonly onUse: () => void;
}

const whole = (count: number) => count.toLocaleString('en');

/** Another plan for what is still to come, to be taken or not. */
export function Proposal(props: ProposalProps) {
  const { before, after, made, madeThen, counted, state, findings, onKeep, onUse } = props;
  const isPossible = state !== 'old' && after !== null && before !== null;
  const [old, next] = isPossible ? [countAhead(before, made), countAhead(after, madeThen)] : [];
  const hasIncreases = [old, next].some((plan) => plan !== undefined && plan.increases > 0);
  const hasDecreases = [old, next].some((plan) => plan !== undefined && plan.decreases > 0);
  return (
    <div className="proposal-text" aria-busy={state === 'updating'}>
      {old === undefined || next === undefined ? (
        <p role="status">
          {state === 'updating'
            ? 'Planning the rest…'
            : 'The shape as it is now cannot be crocheted, so the plan before still holds. The Shape stage says what is wrong.'}
        </p>
      ) : (
        <>
          <p>
            {made > 0 ? (
              <>
                <strong>{whole(made)}</strong> stitches stay
                {counted !== null && `, ${counted} around as counted`}.
              </>
            ) : (
              'Nothing is crocheted yet, so all of it is new.'
            )}
          </p>
          <table className={state === 'updating' ? 'busy' : ''}>
            <thead>
              <tr>
                <th>To come</th>
                <th scope="col">Stitches</th>
                <th scope="col">Around</th>
                {hasIncreases && <th scope="col">INC</th>}
                {hasDecreases && <th scope="col">DEC</th>}
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ['New plan', next],
                  ['Plan before', old],
                ] as const
              ).map(([name, { stitches, rounds, increases, decreases }]) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  <td>{whole(stitches)}</td>
                  <td>{rounds} ×</td>
                  {hasIncreases && <td>{increases}</td>}
                  {hasDecreases && <td>{decreases}</td>}
                </tr>
              ))}
            </tbody>
          </table>
          {findings.length > 0 && (
            <p className="hint">
              Good to know:{' '}
              {findings
                .map(({ title, where }) => (where === null ? title : `${title} (${where})`))
                .join('. ')}
              .
            </p>
          )}
        </>
      )}
      <div className="actions">
        <button type="button" onClick={onKeep}>
          Keep the old plan
        </button>
        <button type="button" className="solid" disabled={state !== 'current'} onClick={onUse}>
          Use the new plan
        </button>
      </div>
    </div>
  );
}

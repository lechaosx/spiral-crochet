import { formatCount } from '@spiral-crochet/core';
import { List } from 'lucide-react';
import type { FindingEntry } from '../editor/Findings.tsx';
import type { Finding, PatternState } from '../pattern/summary.ts';
import { METHOD_NAMES } from '../pattern/text.ts';
import { Reason, ToReason } from './AcceptPanel.tsx';
import { type Change, changesByPart, type Planned } from './changes.ts';

/** Says that what is seen is not what is crocheted. */
export const PlanNotice = ({ onLook }: { readonly onLook: () => void }) => (
  <div className="plan-notice">
    <p>
      <span className="long">Your change is not</span>
      <span className="short">Not</span> in the pattern{'\u00a0'}yet
    </p>
    <button type="button" className="look" onClick={onLook}>
      Look at it
    </button>
  </div>
);

interface PlanCardProps {
  readonly state: PatternState;
  readonly onOpen: () => void;
}

/** Lies over the object as long as there is another plan that is not looked at. */
export const PlanCard = ({ state, onOpen }: PlanCardProps) => (
  <div className="plan-card">
    <span>{state === 'old' ? 'The new shape cannot be crocheted' : 'A new plan for the rest'}</span>
    <button type="button" className="look" onClick={onOpen}>
      Look at it
    </button>
  </div>
);

interface ProposalProps {
  /** The plan that is followed, and the one for the rest as it is drawn now. */
  readonly before: Planned | null;
  readonly after: Planned | null;
  /** Stitches that are made. */
  readonly made: number;
  readonly state: PatternState;
  readonly findings: readonly FindingEntry[];
  /** Goes to where something is set right, or to the shape as a whole. */
  readonly onFinding: (finding: Finding | null) => void;
  readonly onKeep: () => void;
  readonly onUse: () => void;
  /** Goes on by the old plan for now. */
  readonly onLater: () => void;
  /** Opens the list, where it is not in view. */
  readonly onList: () => void;
}

/** Another plan for what is still to come, in the place of the step until that is decided on. */
export function Proposal(props: ProposalProps) {
  const { before, after, made, state, findings } = props;
  const { onFinding, onKeep, onUse, onLater, onList } = props;
  const isOld = state === 'old';
  const isKnown = before !== null && after !== null;
  return (
    <section
      className="new-plan"
      aria-label="New plan"
      aria-busy={state === 'updating'}
      tabIndex={-1}
    >
      <div className="heading">
        <h2>{isOld ? 'Not ready yet' : 'A new plan'}</h2>
        <button type="button" className="quiet list-button" onClick={onList}>
          <List aria-hidden="true" />
          Pattern
        </button>
        <button type="button" onClick={onLater}>
          Decide later
        </button>
      </div>
      {isOld ? (
        <Reason findings={findings} />
      ) : isKnown ? (
        <>
          {made > 0 && (
            <p>
              <strong>{formatCount(made)}</strong> stitches stay.
            </p>
          )}
          <Changes
            {...{ before, after }}
            toCome={[before.pattern.stitches - made, after.pattern.stitches - made]}
            isBusy={state === 'updating'}
          />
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
      ) : (
        <p role="status">Planning the rest…</p>
      )}
      {/* They come with the text above them, which would push them down otherwise. */}
      {(isOld || isKnown) && (
        <div className="actions">
          <button type="button" onClick={onKeep}>
            Keep the old plan
          </button>
          {state === 'old' ? (
            <ToReason {...{ findings, onFinding }} />
          ) : (
            <button type="button" className="solid" disabled={state !== 'current'} onClick={onUse}>
              Use the new plan
            </button>
          )}
        </div>
      )}
    </section>
  );
}

interface ChangesProps {
  readonly before: Planned;
  readonly after: Planned;
  /** Stitches that are still to be made, by the one and by the other. */
  readonly toCome: readonly [number, number];
  readonly isBusy: boolean;
}

/** More parts than this are not listed by name, so that the buttons below stay in view. */
const LISTED = 3;

/** How much of a part is another one, from 0 to 1. */
const sizeOf = ({ before, after }: Change) =>
  before === null || after === null ? 1 : Math.abs(after - before) / Math.max(1, before, after);

/** What another plan does, by the parts of the object that it changes. */
function Changes({ before, after, toCome, isBusy }: ChangesProps) {
  const parts = changesByPart(before, after);
  const changes = parts ?? [];
  const largest = changes.toSorted((a, b) => sizeOf(b) - sizeOf(a)).slice(0, LISTED - 1);
  const listed =
    changes.length > LISTED ? changes.filter((change) => largest.includes(change)) : changes;
  const [methodBefore, method] = [before.pattern.method, after.pattern.method];
  return (
    <table className={isBusy ? 'busy' : ''}>
      <caption className="visually-hidden">
        What changes, from the plan before to the new one
      </caption>
      <tbody>
        {method !== methodBefore && (
          <tr>
            <th scope="row">INC and DEC</th>
            <td>{METHOD_NAMES[method].toLowerCase()}</td>
          </tr>
        )}
        {listed.map((change, i) => (
          <tr key={i}>
            <th scope="row">{change.part}</th>
            <td>
              <FromTo {...change} />
            </td>
          </tr>
        ))}
        {changes.length > listed.length && (
          <tr>
            <th scope="row">{changes.length - listed.length} more parts</th>
            <td>change as well</td>
          </tr>
        )}
        {parts?.length === 0 && method === methodBefore && (
          <tr>
            <th scope="row">Every part</th>
            <td>about as wide as before, INC and DEC move</td>
          </tr>
        )}
        <tr>
          <th scope="row">To come</th>
          <td>
            <FromTo counts="stitches" before={toCome[0]} after={toCome[1]} />
          </td>
        </tr>
      </tbody>
    </table>
  );
}

function FromTo({ counts, before, after }: Omit<Change, 'part'>) {
  const unit = counts === 'around' ? 'around' : 'stitches';
  if (after === null) return 'gone';
  if (before === null) return `new, ${formatCount(after)} ${unit}`;
  if (before === after) return `${formatCount(after)} ${unit}, as before`;
  return (
    <>
      {formatCount(before)} <span aria-hidden="true">→</span>
      <span className="visually-hidden"> to</span> <strong>{formatCount(after)}</strong> {unit}
    </>
  );
}

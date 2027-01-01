import type { Finding } from '../pattern/summary.ts';
import type { Explanation } from '../pattern/wording.ts';
import type { Shape } from '../shape/nodes.ts';
import type { Topic } from './selection.ts';
import { WeightIcon } from './WeightIcon.tsx';

export interface FindingEntry extends Explanation {
  readonly finding: Finding;
  /** The name of the part that it is about, or null if that is the whole object. */
  readonly where: string | null;
}

/** What is found, and where. */
export const FindingTitle = ({ title, where }: FindingEntry) => (
  <span>
    {title} {where !== null && <small>{where}</small>}
  </span>
);

/** What there is to change for a finding, which is where it leads. */
export const topicOf = ({ spots: [spot] }: Finding): Topic => {
  if (spot === undefined) return null;
  const { segment, at } = spot;
  return at === 0 || at === 1
    ? { kind: 'point', index: segment + at }
    : { kind: 'section', index: segment };
};

/** Whether something should be done about it, or decided. */
export const isUrgent = ({ weight }: FindingEntry): boolean => weight !== 'note';

interface FindingsProps {
  readonly entries: readonly FindingEntry[];
  /** The one that is opened out. */
  readonly open: FindingEntry | null;
  readonly onChoose: (finding: Finding) => void;
  readonly onRemedy: (shape: Shape) => void;
  readonly isBusy: boolean;
}

/** What there is to know about what is chosen, and about what has to be done elsewhere. */
export function Findings(props: FindingsProps) {
  const { entries, open, onChoose, onRemedy, isBusy } = props;
  if (entries.length === 0) return null;
  return (
    <div className={`findings ${open?.weight === 'stop' ? 'stop' : ''}`}>
      <ul aria-label="About this shape">
        {entries.map((entry, i) => {
          const { weight, help, remedy, finding } = entry;
          const isOpen = entry === open;
          return (
            <li key={i}>
              <button
                type="button"
                className="quiet"
                aria-expanded={isOpen}
                onClick={() => onChoose(finding)}
              >
                <WeightIcon weight={weight} />
                <FindingTitle {...entry} />
              </button>
              {isOpen && (
                <>
                  <p className="help">{help}</p>
                  {remedy && (
                    <button
                      type="button"
                      className="solid remedy"
                      disabled={isBusy}
                      onClick={() => onRemedy(remedy.shape)}
                    >
                      {remedy.label}
                    </button>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

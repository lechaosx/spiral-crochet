import { partNames } from '@spiral-crochet/core';
import { CornerDownRight, Lock, Plus } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';
import type { PatternSummary } from '../pattern/summary.ts';
import type { ProjectContent } from '../projects/project.ts';
import { addNode, addPart, canAddPart, fabricOf } from '../shape/edits.ts';
import { nodesOf, type Shape, sketchOf } from '../shape/nodes.ts';
import { extentOf } from '../shape/view.ts';
import { usePreferences } from '../ui/preferences.ts';
import { formatLength } from '../units.ts';
import type { FindingEntry } from './Findings.tsx';
import { partIn, type Topic } from './selection.ts';
import { WeightIcon } from './WeightIcon.tsx';
import { gaugeText, materialText } from './YarnPanel.tsx';

interface PartsProps {
  readonly content: ProjectContent;
  readonly topic: Topic;
  readonly onTopic: (topic: Topic) => void;
  /** Opens the drawing, for a double click. */
  readonly onEdit: () => void;
  readonly onCommit: (shape: Shape) => void;
  /** Stitches at the start and at the end of every part, where they are known. */
  readonly around: readonly (number | null)[] | null;
  readonly start: PatternSummary['start'] | null;
  readonly findings: readonly FindingEntry[];
  readonly isBusy: boolean;
  /** Parts that are crocheted, or begun. */
  readonly begun: number;
}

/** Index of the part that a finding is about, -1 for the start and null for none. */
const partOfFinding = ({ finding: { spots } }: FindingEntry): number | null => {
  const [spot] = spots;
  if (spot === undefined) return null;
  return spot.segment === 0 && spot.at === 0 ? -1 : spot.segment;
};

/** The object in the order in which it is worked, and what it is worked with. */
export function Parts(props: PartsProps) {
  const { content, topic, onTopic, onEdit, onCommit, around, start, findings, isBusy } = props;
  const { begun } = props;
  const [{ unit }] = usePreferences();
  const { shape } = content.design;
  const names = partNames(shape);
  const nodes = nodesOf(shape);
  const chosen = partIn(topic);
  const list = useRef<HTMLElement>(null);
  /** The second click can meet a part that the first one has added. */
  const firstPressed = useRef<Element | null>(null);
  /** Where the list was pressed to choose what is chosen now. */
  const pressedAt = useRef<number | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: it is found by how it is marked
  useEffect(() => {
    const row = list.current?.querySelector('[aria-pressed="true"]');
    if (!list.current || !row) return;
    row.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (pressedAt.current === null) return;
    // It stays under the finger, where a second tap would meet the next one otherwise.
    const { left, right } = row.getBoundingClientRect();
    const x = pressedAt.current;
    pressedAt.current = null;
    list.current.scrollLeft -= Math.max(0, x + 1 - right) + Math.min(0, x - 1 - left);
  }, [topic]);
  const row = (part: number, picture: ReactNode, name: string, about: string) => {
    const finding = findings.find((entry) => partOfFinding(entry) === part);
    const count = around?.[part + 1];
    return (
      <button
        type="button"
        className="row"
        aria-pressed={chosen === part}
        onClick={(event) => {
          pressedAt.current = event.detail > 0 ? event.clientX : null;
          onTopic(part < 0 ? { kind: 'point', index: 0 } : { kind: 'section', index: part });
        }}
        onDoubleClick={(event) => {
          if (event.currentTarget === firstPressed.current) onEdit();
        }}
      >
        {picture}
        <span className="row-text">
          <span className="row-name">{name}</span>
          <small>{about}</small>
        </span>
        {finding && <WeightIcon weight={finding.weight} />}
        {begun > 0 && part < begun && <Lock className="locked" aria-label="Crocheted" />}
        <span className={`count ${isBusy ? 'busy' : ''}`}>
          {count?.toLocaleString('en') ?? '–'}
          <span className="visually-hidden"> stitches around</span>
        </span>
      </button>
    );
  };
  return (
    <>
      <nav
        ref={list}
        className="parts"
        aria-label="Parts of the object"
        onMouseDown={({ detail, target }) => {
          if (detail === 1) firstPressed.current = (target as Element).closest('button');
        }}
      >
        <button
          type="button"
          className="row whole"
          aria-pressed={topic === null}
          onClick={() => onTopic(null)}
        >
          <span className="row-name">Whole object</span>
          <small>around</small>
        </button>
        <ol>
          <li>
            {row(
              -1,
              <StartPicture />,
              'Start',
              start === null ? 'The first stitches' : start === 'chain' ? 'Chain' : 'Magic ring',
            )}
          </li>
          {names.map((name, part) => {
            const extra = Math.round(100 * nodes[part + 1].fullness);
            const length = `${formatLength(fabricOf(shape, part), unit)} long`;
            return (
              <li key={part}>
                {row(
                  part,
                  <PartPicture shape={shape} part={part} isUpright={content.startsAt === 'top'} />,
                  name,
                  extra > 0 ? `${length}, ${extra} % extra` : length,
                )}
              </li>
            );
          })}
        </ol>
        <button
          type="button"
          className="quiet add"
          disabled={!canAddPart(shape)}
          onClick={(event) => {
            pressedAt.current = event.detail > 0 ? event.clientX : null;
            onCommit(addPart(shape));
            onTopic({ kind: 'point', index: names.length + 1 });
          }}
        >
          <CornerDownRight aria-hidden="true" />
          <span className="short" aria-hidden="true">
            Add
          </span>
          <span className="long">
            {canAddPart(shape) ? 'Add a part at the end' : 'Nothing can follow a closed end'}
          </span>
        </button>
        <button
          type="button"
          className="row yarn"
          aria-pressed={topic?.kind === 'yarn'}
          onClick={() => onTopic({ kind: 'yarn' })}
        >
          <HookPicture />
          <span className="row-text">
            <span className="row-name">{materialText(content.material)}</span>
            <small>{gaugeText(content, unit)}</small>
          </span>
        </button>
      </nav>
      <button
        type="button"
        className="quiet split"
        disabled={chosen === null || chosen < 0 || chosen < begun}
        title={chosen === null || chosen < 0 ? 'Choose the part to split first' : undefined}
        onClick={() => {
          if (chosen === null) return;
          onCommit(addNode(shape, chosen, 0.5));
          onTopic({ kind: 'section', index: chosen });
        }}
      >
        <Plus aria-hidden="true" />
        <span>
          {chosen === null || chosen < 0 ? 'Split a part in two' : `Split ${names[chosen]} in two`}
        </span>
      </button>
    </>
  );
}

const HookPicture = () => (
  <svg className="hook-picture" viewBox="0 0 20 20" aria-hidden="true">
    <path d="M2 18 14.5 5.5M12.2 4.2c1.2-2 4-2.2 5-.7s-.2 3.6-2 3" />
  </svg>
);

const StartPicture = () => (
  <svg className="part-picture" viewBox="0 0 30 30" aria-hidden="true">
    <circle className="ring" cx="15" cy="15" r="7" />
  </svg>
);

interface PartPictureProps {
  readonly shape: Shape;
  readonly part: number;
  /** Whether the work goes down the page. */
  readonly isUpright: boolean;
}

function PartPicture({ shape, part, isUpright }: PartPictureProps) {
  const rows = sketchOf(shape)[part].rows.map((row) => ({
    ...extentOf(row, shape, 'front'),
    y: isUpright ? row.z : -row.z,
  }));
  const [ys, xs] = [rows.map(({ y }) => y), rows.flatMap(({ left, right }) => [left, right])];
  const [top, left] = [Math.min(...ys), Math.min(...xs)];
  const [height, width] = [Math.max(...ys) - top, Math.max(...xs) - left];
  const scale = 28 / Math.max(height, width, 1);
  const place = (x: number, y: number) =>
    `${(15 + (x - left - width / 2) * scale).toFixed(1)},${(15 + (y - top - height / 2) * scale).toFixed(1)}`;
  const outline = [
    ...rows.map(({ right, y }) => place(right, y)),
    ...rows.toReversed().map((row) => place(row.left, row.y)),
  ];
  return (
    <svg className="part-picture" viewBox="0 0 30 30" aria-hidden="true">
      <polygon points={outline.join(' ')} />
    </svg>
  );
}

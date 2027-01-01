import { partNames } from '@spiral-crochet/core';
import { Lock, Plus } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { ProjectContent } from '../projects/project.ts';
import { addPart, canAddPart, fabricOf } from '../shape/edits.ts';
import { nodesOf, type Shape, sketchOf } from '../shape/nodes.ts';
import { extentOf } from '../shape/view.ts';
import { usePreferences } from '../ui/preferences.ts';
import { CloseButton } from '../ui/Sheet.tsx';
import { formatLength } from '../units.ts';
import { type FindingEntry, topicOf } from './Findings.tsx';
import { asPart, isSelected, selectionIn, type Topic } from './selection.ts';
import { WeightIcon } from './WeightIcon.tsx';

interface PartsProps {
  readonly content: ProjectContent;
  readonly topic: Topic;
  readonly onTopic: (topic: Topic) => void;
  /** Opens the drawing, for a double click. */
  readonly onEdit: () => void;
  readonly onCommit: (shape: Shape) => void;
  /** Stitches at the start and at the end of every part, where they are known. */
  readonly around: readonly (number | null)[] | null;
  readonly findings: readonly FindingEntry[];
  readonly isBusy: boolean;
  /** Parts that are crocheted, or begun. */
  readonly begun: number;
  /** All of it is, so nothing can be changed any more. */
  readonly isAllKept: boolean;
  /** Closes the list, where it is opened. */
  readonly onClose: () => void;
}

/** The object in the order in which it is worked. */
export function Parts(props: PartsProps) {
  const { content, topic, onTopic, onEdit, onCommit, around, findings, isBusy } = props;
  const { begun, isAllKept, onClose } = props;
  const [{ unit }] = usePreferences();
  const { shape } = content.design;
  const names = partNames(shape);
  const canAdd = canAddPart(shape);
  const nodes = nodesOf(shape);
  const selection = selectionIn(topic);
  const list = useRef<HTMLElement>(null);
  /** The second click can meet a part that the first one has added. */
  const firstPressed = useRef<Element | null>(null);
  useEffect(() => {
    const row = list.current?.querySelector('[aria-pressed="true"]');
    row?.scrollIntoView({ block: 'nearest' });
    if (topic?.kind === 'parts') list.current?.querySelector<HTMLElement>('.row')?.focus();
  }, [topic]);
  return (
    <nav
      ref={list}
      className="parts"
      aria-label="Parts of the object"
      onMouseDown={({ detail, target }) => {
        if (detail === 1) firstPressed.current = (target as Element).closest('button');
      }}
    >
      <div className="list-head">
        <CloseButton onClose={onClose} />
      </div>
      <ol>
        {names.map((name, part) => {
          const extra = Math.round(100 * nodes[part + 1].fullness);
          const length = formatLength(fabricOf(shape, part), unit);
          const stitches = around?.[part + 1]?.toLocaleString('en');
          const isChosen = isSelected(selection, 'section', part);
          // What is found at a point is shown at the part that ends there.
          const finding = findings.find(({ finding: one }) =>
            isSelected(selectionIn(asPart(topicOf(one))), 'section', part),
          );
          return (
            <li key={part}>
              <button
                type="button"
                className="row"
                aria-pressed={isChosen}
                onClick={({ detail }) => {
                  if (!isChosen) onTopic({ kind: 'section', index: part });
                  else if (detail < 2) onTopic(null);
                }}
                onDoubleClick={(event) => {
                  if (event.currentTarget === firstPressed.current) onEdit();
                }}
              >
                <PartPicture shape={shape} part={part} isUpright={content.startsAt === 'top'} />
                <span className="row-text">
                  <span className="row-name">
                    <span>{name}</span>
                    {extra > 0 && (
                      <small title="Extra fabric">
                        +{extra} %<span className="visually-hidden"> extra fabric</span>
                      </small>
                    )}
                  </span>
                  <small>
                    {`${length}\u00a0long`}
                    {stitches && (
                      <span className={isBusy ? 'busy' : undefined}>
                        {`, ${stitches}\u00a0st\u00a0around`}
                      </span>
                    )}
                  </small>
                </span>
                {finding && <WeightIcon weight={finding.weight} />}
                {part < begun && <Lock className="locked" aria-label="Crocheted" />}
              </button>
            </li>
          );
        })}
      </ol>
      <button
        type="button"
        className="row add"
        title={canAdd ? 'Add a part' : 'Nothing can follow a closed end'}
        disabled={!canAdd || isAllKept}
        onClick={() => {
          onCommit(addPart(shape));
          onTopic({ kind: 'section', index: names.length });
        }}
      >
        <Plus aria-hidden="true" />
        <span className="visually-hidden">Add a part</span>
      </button>
    </nav>
  );
}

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

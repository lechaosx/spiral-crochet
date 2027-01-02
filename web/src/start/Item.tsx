import { formatCount, partNames } from '@spiral-crochet/core';
import { Copy, Download, Ellipsis, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { addressOf } from '../address.ts';
import { Progress } from '../crochet/CrochetPanel.tsx';
import { howFar } from '../crochet/steps.ts';
import { Picture } from '../object/Picture.tsx';
import type { Project } from '../projects/project.ts';
import { followed, movesMade, partAt } from '../projects/work.ts';
import { downloadProject } from '../ui/download.ts';
import { closePopup, Popup } from '../ui/Popup.tsx';

interface ItemProps {
  readonly project: Project;
  readonly isUnsaved: boolean;
  /** It has just come back from among the deleted ones, where the focus was. */
  readonly isBroughtBack: boolean;
  readonly onRename: (name: string) => void;
  readonly onDuplicate: () => void;
  readonly onDelete: () => void;
  readonly onRestore: () => void;
}

/** How far a project is. Null if nothing is begun, or if it is damaged. */
function progressOf({ work, design }: Project) {
  if (!work) return null;
  try {
    const plan = followed(work);
    const { isDone, ...count } = howFar(work);
    const part = partNames(design.shape)[partAt(plan, movesMade(work))] ?? '';
    return { ...count, isDone, part: isDone ? 'Finished' : part };
  } catch {
    return null;
  }
}

/** The object that was worked on last, to go on with. */
export function LargeItem(props: ItemProps) {
  const { project, isUnsaved } = props;
  const { id, design } = project;
  const root = useRef<HTMLElement>(null);
  const { field, menu, back } = useActions(props, root);
  const progress = progressOf(project);
  const isFinished = progress?.isDone === true;
  return (
    <section ref={root} className="last" aria-label="Worked on last">
      <div className="heading">
        {field || <h2 className={back ? 'gone' : undefined}>{design.name}</h2>}
        {menu}
      </div>
      {progress && <Progress {...progress} />}
      {isUnsaved && !back && <small className="error">Not saved in this browser</small>}
      {back || (
        <a className="button solid" href={addressOf(id, false)}>
          {isFinished ? 'Open' : `Go on ${project.work ? 'crocheting' : 'designing'}`}
        </a>
      )}
    </section>
  );
}

/** One of the others. */
export function ItemRow(props: ItemProps) {
  const { project, isUnsaved } = props;
  const { id, design } = project;
  const root = useRef<HTMLLIElement>(null);
  const { field, menu, back } = useActions(props, root);
  const progress = progressOf(project);
  const count = progress && `${formatCount(progress.made)} of ${formatCount(progress.total)}`;
  const state = project.work ? count : 'Not begun';
  const content = (
    <>
      <Picture id={id} of={project} />
      {field || (
        <>
          <strong title={design.name}>{design.name}</strong>
          {isUnsaved && !back ? (
            <small className="error">Not saved</small>
          ) : (
            <small>{back ? 'Deleted' : progress?.isDone ? progress.part : state}</small>
          )}
        </>
      )}
    </>
  );
  return (
    <li ref={root}>
      {field || back ? (
        <div className={`item ${back ? 'gone' : ''}`}>{content}</div>
      ) : (
        <a className="item" href={addressOf(id, false)}>
          {content}
        </a>
      )}
      {menu}
      {back}
    </li>
  );
}

/** What can be done with an object: what opens for it, the field for another name, the way back. */
function useActions(props: ItemProps, root: RefObject<HTMLElement | null>) {
  const { project, isBroughtBack, onRename, onDuplicate, onDelete, onRestore } = props;
  const { name } = project.design;
  const [typed, setTyped] = useState<string | null>(null);
  const isDeleted = project.deletedAt !== null;
  const form = isDeleted ? 'deleted' : typed === null ? 'there' : 'named';
  const before = useRef(isBroughtBack ? 'deleted' : form);
  useEffect(() => {
    // What had the focus is gone with the form before.
    if (before.current !== form && document.activeElement === document.body) {
      root.current?.querySelector<HTMLElement>('a, .bring-back')?.focus();
    }
    before.current = form;
  }, [form, root]);

  const finish = () => {
    if (typed !== null && typed !== name) onRename(typed);
    setTyped(null);
  };
  const action = (label: string, icon: ReactNode, act: () => void) => (
    <button
      type="button"
      className="quiet"
      onClick={({ currentTarget }) => {
        closePopup(currentTarget);
        act();
      }}
    >
      {icon}
      {label}
    </button>
  );
  return {
    field: form === 'named' && (
      <input
        aria-label="New name"
        // biome-ignore lint/a11y/noAutofocus: it appears because the user asked to type here
        autoFocus
        value={typed ?? ''}
        onChange={(event) => setTyped(event.target.value)}
        onFocus={(event) => event.target.select()}
        onBlur={finish}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            // Otherwise it presses what gets the focus after this.
            event.preventDefault();
            finish();
          }
          if (event.key === 'Escape') setTyped(null);
        }}
      />
    ),
    menu: !isDeleted && (
      <Popup
        label={`What to do with ${name}`}
        className="icon quiet"
        opener={
          <>
            <Ellipsis aria-hidden="true" />
            <span className="visually-hidden">Rename, copy, export or delete {name}</span>
          </>
        }
      >
        {action('Rename', <Pencil aria-hidden="true" />, () => setTyped(name))}
        {action('Duplicate', <Copy aria-hidden="true" />, onDuplicate)}
        {action('Export', <Download aria-hidden="true" />, () => downloadProject(project))}
        {action('Delete', <Trash2 aria-hidden="true" />, onDelete)}
      </Popup>
    ),
    back: isDeleted && <BringBack name={name} onClick={onRestore} />,
  };
}

export const BringBack = ({ name, onClick }: { name: string; onClick: () => void }) => (
  <button type="button" className="bring-back" onClick={onClick}>
    <RotateCcw aria-hidden="true" />
    Bring it back
    <span className="visually-hidden"> {name}</span>
  </button>
);

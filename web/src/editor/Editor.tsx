import { ArrowLeft, Download, Redo2, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { undo as back, commit, redo as forth, type History, startHistory } from '../history.ts';
import { ObjectView } from '../object/ObjectView.tsx';
import { type Chosen, chosenIn } from '../pattern/chosen.ts';
import type { Finding } from '../pattern/summary.ts';
import { useResult } from '../pattern/use-result.ts';
import { explain } from '../pattern/wording.ts';
import { type Project, type ProjectContent, renamed } from '../projects/project.ts';
import type { ProjectStorage } from '../projects/storage.ts';
import { nodesOf, type Shape } from '../shape/nodes.ts';
import { KeepDetailsOpen } from '../ui/Details.tsx';
import { downloadProject } from '../ui/download.ts';
import { Choice } from '../ui/fields.tsx';
import { usePreferences } from '../ui/preferences.ts';
import { Drawing } from './Drawing.tsx';
import { Findings } from './Findings.tsx';
import { Inspector } from './Inspector.tsx';
import { ObjectFields } from './ObjectFields.tsx';
import { PatternPanel } from './PatternPanel.tsx';
import type { Selection } from './selection.ts';

interface EditorProps {
  readonly project: Project;
  readonly storage: ProjectStorage;
}

const contentOf = ({ design, startsAt }: Project): ProjectContent => ({ design, startsAt });

export function Editor({ project, storage }: EditorProps) {
  const [history, setHistory] = useState<History<ProjectContent>>(() =>
    startHistory(contentOf(project)),
  );
  /** What a drag or a slider has come to while it is held. */
  const [held, setHeld] = useState<ProjectContent | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [activeFinding, setActiveFinding] = useState<Finding | null>(null);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [tab, setTab] = useState<Tab>('shape');
  const [{ unit, hasRounds }, setPreferences] = usePreferences();
  const takeOver = useCallback(
    (saved: ProjectContent) => setHistory((before) => commit(before, saved)),
    [],
  );
  const { saving, save } = useSaving(project, history.present, storage, takeOver);

  const content = held ?? history.present;
  const { design, startsAt } = content;
  const { shape } = design;
  const latest = useResult(content);
  const { result, of: explained, isCurrent, pattern, hasFailed } = latest;

  const change = useCallback((next: ProjectContent, joins?: string) => {
    setHeld(null);
    setHistory((before) => commit(before, next, joins ?? null));
  }, []);
  const withShape = useCallback(
    (next: Shape): ProjectContent => ({
      ...history.present,
      design: { ...history.present.design, shape: next },
    }),
    [history.present],
  );
  const previewShape = useCallback(
    (next: Shape | null) => setHeld(next && withShape(next)),
    [withShape],
  );
  const commitShape = useCallback(
    (next: Shape, joins?: string) => change(withShape(next), joins),
    [change, withShape],
  );
  // What is held is not in the history yet, so letting go of it is a step of its own.
  const isHeld = held !== null;
  const undo = useCallback(() => {
    setHeld(null);
    if (!isHeld) setHistory(back);
  }, [isHeld]);
  const redo = useCallback(() => {
    setHeld(null);
    if (!isHeld) setHistory(forth);
  }, [isHeld]);

  // Undoing can take the selected point away.
  const points = nodesOf(shape).length;
  const isSelectionThere =
    selection !== null && selection.index < (selection.kind === 'point' ? points : points - 1);
  const shownSelection = isSelectionThere ? selection : null;

  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      const isTyping = event.target instanceof HTMLElement && 'typing' in event.target.dataset;
      if (!(event.ctrlKey || event.metaKey) || isTyping) return;
      const key = event.key.toLowerCase();
      if (key === 'z' || key === 'y') {
        event.preventDefault();
        if (key === 'y' || event.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [undo, redo]);

  useEffect(() => {
    document.title = `${design.name} – Spiral Crochet`;
  }, [design.name]);

  const entries = useMemo(
    () =>
      result === null || explained === null
        ? []
        : result.findings
            .map((finding) => ({ finding, ...explain(finding, explained.design, unit) }))
            .sort((a, b) => WEIGHTS.indexOf(a.weight) - WEIGHTS.indexOf(b.weight)),
    [result, explained, unit],
  );
  const around = pattern !== null && result?.pattern === pattern ? pattern.around : null;
  const editing = {
    shape,
    selection: shownSelection,
    onSelect: setSelection,
    onPreview: previewShape,
    onCommit: commitShape,
    around: around?.length === points ? around : null,
  };
  const patternState = !isCurrent ? 'updating' : result?.pattern ? 'current' : 'old';
  const lines = useMemo(
    () => (hasRounds ? pattern?.rounds.flatMap((round) => round.lines) : pattern?.lines) ?? [],
    [pattern, hasRounds],
  );
  const shownStitch = useMemo(
    () => chosen && pattern && chosenIn(pattern.lines, chosen),
    [chosen, pattern],
  );
  const place =
    shownStitch !== null && pattern !== null && patternState !== 'old'
      ? pattern.object.stitches.place[shownStitch.stitch]
      : null;
  const stitchAt = useMemo(() => {
    if (place === null) return null;
    const segment = Math.min(points - 2, Math.floor(place));
    return { segment, at: Math.min(1, place - segment) };
  }, [place, points]);
  const showPattern = useCallback(() => setTab('pattern'), []);
  const showObject = useCallback(() => setTab('object'), []);

  return (
    <div className="editor" data-tab={tab}>
      <header className="bar">
        <h1 className="visually-hidden">{design.name}</h1>
        <a className="button icon" href="#/" title="All objects">
          <ArrowLeft aria-hidden="true" />
          <span className="visually-hidden">All objects</span>
        </a>
        <NameField name={design.name} onRename={(name) => change(renamed(history.present, name))} />
        <p
          className={`saving ${saving === 'saved' || saving === 'saving' ? '' : 'error'}`}
          role="status"
        >
          {SAVING[saving]}
        </p>
        {saving === 'deleted' && (
          <button type="button" className="restore" onClick={save}>
            Bring it back
          </button>
        )}
        <button
          type="button"
          className="icon"
          title="Undo (Ctrl+Z)"
          disabled={history.past.length === 0}
          onClick={undo}
        >
          <Undo2 aria-hidden="true" />
          <span className="visually-hidden">Undo</span>
        </button>
        <button
          type="button"
          className="icon"
          title="Redo (Ctrl+Shift+Z)"
          disabled={history.future.length === 0}
          onClick={redo}
        >
          <Redo2 aria-hidden="true" />
          <span className="visually-hidden">Redo</span>
        </button>
        <button
          type="button"
          className="export"
          title="Save the project to a file, to keep it or open it on another computer"
          onClick={() => downloadProject(history.present)}
        >
          <Download aria-hidden="true" />
          <span>Export</span>
        </button>
      </header>
      <main>
        <div className="stage">
          <Drawing
            {...editing}
            startsAt={startsAt}
            findings={entries}
            activeFinding={activeFinding}
            onFinding={setActiveFinding}
            stitchAt={stitchAt}
          />
          <Findings
            entries={entries}
            active={activeFinding}
            state={result === null ? 'none' : isCurrent ? 'current' : 'updating'}
            hasFailed={hasFailed}
            onRemedy={commitShape}
            onChoose={(finding) => {
              setActiveFinding(finding === activeFinding ? null : finding);
              const [spot] = finding.spots;
              if (spot === undefined || finding === activeFinding) return;
              const { segment, at } = spot;
              setSelection(
                at === 0 || at === 1
                  ? { kind: 'point', index: segment + at }
                  : { kind: 'section', index: segment },
              );
            }}
          />
        </div>
        <ObjectView
          pattern={pattern}
          lines={lines}
          state={patternState}
          startsAt={startsAt}
          selection={shownSelection}
          chosen={shownStitch}
          onChoose={setChosen}
          onShowPattern={showPattern}
        />
        <div className="fields">
          <KeepDetailsOpen>
            <Inspector {...editing} />
            <ObjectFields content={content} onPreview={setHeld} onCommit={change} />
          </KeepDetailsOpen>
          <section className="inspector">
            <Choice
              label="Show sizes in"
              value={unit}
              options={[
                { value: 'cm', label: 'cm' },
                { value: 'mm', label: 'mm' },
                { value: 'in', label: 'inches' },
              ]}
              onChange={(value) => setPreferences({ unit: value })}
              hint="You can type any of them everywhere, such as 4.5 in."
            />
          </section>
        </div>
        <PatternPanel
          design={design}
          pattern={pattern}
          state={patternState}
          chosen={shownStitch}
          onChoose={setChosen}
          isShown={tab === 'pattern'}
          onShowObject={showObject}
        />
      </main>
      <nav className="tabs" aria-label="Parts of the project">
        {TABS.map(([name, label]) => (
          <button key={name} type="button" aria-pressed={tab === name} onClick={() => setTab(name)}>
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}

type Tab = 'shape' | 'object' | 'pattern';

const TABS: readonly (readonly [Tab, string])[] = [
  ['shape', 'Shape'],
  ['object', 'Object'],
  ['pattern', 'Pattern'],
];

const WEIGHTS = ['stop', 'change', 'note'];

const SAVING = {
  saved: 'Saved',
  saving: 'Saving…',
  failed: 'Not saved in this browser. Export the project to keep it.',
  deleted: 'Deleted in another window.',
};

/**
 * Saves every finished edit at once, and takes over what another window saves of the same project.
 */
function useSaving(
  project: Project,
  content: ProjectContent,
  storage: ProjectStorage,
  onTakeOver: (content: ProjectContent) => void,
) {
  const [saving, setSaving] = useState<keyof typeof SAVING>(() =>
    storage.isUnsaved(project.id) ? 'failed' : 'saved',
  );
  /** What the browser holds, or will once the saving under way is done. */
  const stored = useRef(content);

  const save = useCallback(() => {
    stored.current = content;
    setSaving('saving');
    const settle = (outcome: 'saved' | 'failed') => () => {
      if (stored.current === content) setSaving(outcome);
    };
    storage
      .save({ ...project, ...content, editedAt: Date.now(), deletedAt: null })
      .then(settle('saved'), settle('failed'));
  }, [content, project, storage]);
  useEffect(() => {
    if (content !== stored.current) save();
  }, [content, save]);

  useEffect(
    () =>
      storage.onChange(async (id) => {
        if (id !== project.id) return;
        const found = await storage.load(id);
        if (found === undefined || found.deletedAt !== null) return setSaving('deleted');
        setSaving(storage.isUnsaved(id) ? 'failed' : 'saved');
        const saved = contentOf(found);
        if (JSON.stringify(saved) === JSON.stringify(stored.current)) return;
        stored.current = saved;
        onTakeOver(saved);
      }),
    [project.id, storage, onTakeOver],
  );
  return { saving, save };
}

function NameField({ name, onRename }: { name: string; onRename: (name: string) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  const finish = () => {
    if (typed !== null && typed !== name) onRename(typed);
    setTyped(null);
  };
  return (
    <input
      className="name"
      aria-label="Name of the object"
      data-typing={typed !== null || undefined}
      value={typed ?? name}
      onChange={(event) => setTyped(event.target.value)}
      onBlur={finish}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') setTyped(null);
      }}
    />
  );
}

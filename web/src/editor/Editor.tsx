import { type Method, partNames } from '@spiral-crochet/core';
import { ArrowLeft, Download, Ellipsis, Magnet, PencilRuler } from 'lucide-react';
import {
  Fragment,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import { addressOf } from '../address.ts';
import { undo as back, commit, redo as forth, type History, startHistory } from '../history.ts';
import { CutControls, type CutPlace, planeOf, startingCut } from '../object/CutControls.tsx';
import { cutThrough } from '../object/cut.ts';
import { MethodChoice, MethodTable } from '../object/Methods.tsx';
import { ObjectView } from '../object/ObjectView.tsx';
import { partOfStitch, stitchesOfParts } from '../object/parts.ts';
import { StitchPanel } from '../object/StitchPanel.tsx';
import { StitchSteps } from '../object/StitchSteps.tsx';
import type { ObjectScene, Picture } from '../object/scene.ts';
import { type Chosen, chosenIn, lineOf, samePlace, walk } from '../pattern/chosen.ts';
import type { Finding, PatternState } from '../pattern/summary.ts';
import { patternSheet } from '../pattern/text.ts';
import { useComparison } from '../pattern/use-comparison.ts';
import { useResult } from '../pattern/use-result.ts';
import { explain } from '../pattern/wording.ts';
import { knownGauge } from '../projects/material.ts';
import { contentOf, type Project, type ProjectContent, renamed } from '../projects/project.ts';
import type { ProjectStorage } from '../projects/storage.ts';
import type { Shape } from '../shape/nodes.ts';
import type { SeenFrom } from '../shape/view.ts';
import { KeepDetailsOpen } from '../ui/Details.tsx';
import { downloadProject } from '../ui/download.ts';
import { Choice, NameField } from '../ui/fields.tsx';
import { HistoryButtons } from '../ui/HistoryButtons.tsx';
import { leaveField } from '../ui/leave-field.ts';
import { usePreferences } from '../ui/preferences.ts';
import { ThemeButton } from '../ui/ThemeButton.tsx';
import { useUndoKeys } from '../ui/use-undo-keys.ts';
import { useWalkKeys } from '../ui/use-walk-keys.ts';
import { Drawing } from './Drawing.tsx';
import { type FindingEntry, Findings } from './Findings.tsx';
import { FromAbove } from './FromAbove.tsx';
import { Line, type Slider } from './Line.tsx';
import { PartPanel, StartPanel } from './PartPanel.tsx';
import { Parts } from './Parts.tsx';
import { PatternPanel } from './PatternPanel.tsx';
import { PrintSheet } from './PrintSheet.tsx';
import { partIn, selectionIn, type Topic } from './selection.ts';
import { type Saving, useSaving } from './use-saving.ts';
import { WeightIcon } from './WeightIcon.tsx';
import { WholePanel } from './WholePanel.tsx';
import { YarnPanel } from './YarnPanel.tsx';

interface EditorProps {
  readonly project: Project;
  readonly storage: ProjectStorage;
  /** Goes straight to the drawing. */
  readonly startsDrawing: boolean;
}

type Plane = SeenFrom | 'above';

const WEIGHTS = ['stop', 'change', 'note'];

/** Tells findings apart from one result to the next, in which their numbers may be others. */
const keyOf = ({ diagnostic }: Finding): string => {
  const { kind } = diagnostic;
  const segment = 'segment' in diagnostic ? diagnostic.segment : '';
  const node = 'node' in diagnostic ? diagnostic.node : '';
  return `${kind} ${segment} ${node}`;
};

const topicOf = ({ spots }: Finding): Topic => {
  const [spot] = spots;
  if (spot === undefined) return null;
  const { segment, at } = spot;
  return at === 0 || at === 1
    ? { kind: 'point', index: segment + at }
    : { kind: 'section', index: segment };
};

export function Editor({ project, storage, startsDrawing }: EditorProps) {
  const [history, setHistory] = useState<History<ProjectContent>>(() =>
    startHistory(contentOf(project)),
  );
  /** What a drag or a slider has come to while it is held. */
  const [held, setHeld] = useState<ProjectContent | null>(null);
  const [stage, setStage] = useState<'shape' | 'stitches'>('shape');
  const [isDrawing, setDrawing] = useState(startsDrawing);
  const [plane, setPlane] = useState<Plane>('front');
  const [wantedTopic, setTopic] = useState<Topic>(null);
  const [openFinding, setOpenFinding] = useState<string | null>(null);
  const [proposed, setProposed] = useState<Shape | null>(null);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [picture, setPicture] = useState<Picture>('stitches');
  const [hasSpiral, setSpiral] = useState(false);
  const [cutPlace, setCutPlace] = useState<CutPlace | null>(null);
  const [isUpTo, setUpTo] = useState(false);
  /** The choice is being dragged along the line. */
  const [isSliding, setSliding] = useState(false);
  /** Which of the two is in view where there is no room for both. */
  const [stitchTab, setStitchTab] = useState<'stitch' | 'pattern'>('stitch');
  const [hasExtras, setExtras] = useState(false);
  const [{ unit, hasRounds, isSnapping }, setPreferences] = usePreferences();
  const view = useRef<ObjectScene | null>(null);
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
  const compared = useComparison(content, stage === 'stitches');

  // Another way to make the pattern numbers its stitches differently, so the choice keeps its place.
  const [patternBefore, setPatternBefore] = useState(pattern);
  if (pattern !== patternBefore) {
    setPatternBefore(pattern);
    const isOtherWay = pattern?.method !== patternBefore?.method;
    if (isOtherWay && pattern && patternBefore && chosen !== null && chosen.by === undefined) {
      setChosen({ stitch: samePlace(patternBefore.object, pattern.object, chosen.stitch) });
    }
  }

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
  const chooseMethod = (method: Method) => {
    const { design } = history.present;
    change({
      ...history.present,
      design: { ...design, generation: { ...design.generation, method } },
    });
  };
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
  useUndoKeys(undo, redo);

  useEffect(() => {
    document.title = `${design.name} – Spiral Crochet`;
  }, [design.name]);
  useEffect(() => {
    // A reload leads back to it.
    window.history.replaceState(null, '', addressOf(project.id, isDrawing));
  }, [project.id, isDrawing]);

  const namesText = JSON.stringify(partNames(shape));
  // Most edits leave the names alone, and then nothing that shows them has to be drawn again.
  const names = useMemo((): readonly string[] => JSON.parse(namesText), [namesText]);
  const count = names.length;
  // Undoing can take away what was chosen.
  const wanted = selectionIn(wantedTopic);
  const isGone = wanted !== null && wanted.index >= count + (wanted.kind === 'point' ? 1 : 0);
  const topic = isGone ? null : wantedTopic;
  const selection = selectionIn(topic);
  const part = partIn(topic);

  const entries = useMemo(
    (): readonly FindingEntry[] =>
      result === null || explained === null
        ? []
        : result.findings
            .map((finding) => ({ finding, ...explain(finding, explained.design, unit) }))
            .sort((a, b) => WEIGHTS.indexOf(a.weight) - WEIGHTS.indexOf(b.weight)),
    [result, explained, unit],
  );
  const open = entries.find(({ finding }) => keyOf(finding) === openFinding) ?? entries[0] ?? null;
  const right = useRef<HTMLElement>(null);
  const showFinding = useCallback((finding: Finding) => {
    flushSync(() => {
      setOpenFinding(keyOf(finding));
      setTopic(topicOf(finding));
      setStage('shape');
    });
    // On a phone it is below the fields.
    right.current?.querySelector('.findings [aria-expanded="true"]')?.scrollIntoView();
  }, []);
  const choosePart = useCallback((index: number) => setTopic({ kind: 'section', index }), []);
  const proposal = entries.some(({ remedy }) => remedy?.shape === proposed) ? proposed : null;

  const state: PatternState = !isCurrent ? 'updating' : result?.pattern ? 'current' : 'old';
  /** Null if it is of a shape from before the one that cannot be crocheted. */
  const counted = result?.pattern === pattern ? pattern : null;
  const around = counted?.around.length === count + 1 ? counted.around : null;
  const lines = useMemo(
    () => (hasRounds ? pattern?.byRound : pattern?.sections)?.flatMap((one) => one.lines) ?? [],
    [pattern, hasRounds],
  );
  const shownStitch = useMemo(
    () => (state === 'old' ? null : chosen && pattern && chosenIn(lines, chosen)),
    [state, chosen, pattern, lines],
  );

  const cutPlane = useMemo(() => cutPlace && planeOf(cutPlace, startsAt), [cutPlace, startsAt]);
  const model = pattern?.object ?? null;
  const cut = useMemo(
    () => cutPlane && model && { plane: cutPlane, edges: cutThrough(model, cutPlane) },
    [cutPlane, model],
  );
  const cutKind = cutPlace?.kind;
  const cutOpen = (kind: CutPlace['kind']) => {
    if (model === null) return;
    setCutPlace(startingCut(kind, model, startsAt, shownStitch?.stitch ?? null, selection));
    // Where there is no room for both, it is moved on the panel of the stitch.
    setStitchTab('stitch');
  };
  useEffect(() => {
    // It takes the front half away, which is open to view from the front alone.
    if (cutKind === 'along') view.current?.faceCut();
  }, [cutKind]);

  const isShape = stage === 'shape';
  const isFlat = isShape && isDrawing;
  const kind = !isShape
    ? 'stitch'
    : part === null
      ? (topic?.kind ?? 'whole')
      : part < 0
        ? 'start'
        : 'part';
  // biome-ignore lint/correctness/useExhaustiveDependencies: a panel of another kind starts at its top
  useLayoutEffect(() => {
    // One of the two scrolls, which depends on the size of the window.
    right.current?.scrollTo(0, 0);
    right.current?.querySelector('.panel')?.scrollTo(0, 0);
  }, [kind]);
  const marked = useMemo(
    () =>
      isShape || shownStitch === null
        ? null
        : { stitch: shownStitch.stitch, stretch: lines[lineOf(lines, shownStitch)].stitches },
    [isShape, shownStitch, lines],
  );
  const shownAt = shownStitch?.stitch ?? null;
  const goOn = useCallback(
    (key: string) => {
      if (shownAt === null || model === null) return;
      const next = walk(model.stitches, shownAt, key, startsAt);
      if (next !== null) setChosen({ stitch: next });
    },
    [shownAt, model, startsAt],
  );
  const letGo = useCallback(() => setChosen(null), []);
  useWalkKeys(isShape || shownAt === null ? null : goOn, letGo);
  const slider = useMemo(
    (): Slider => ({
      onStitch: (stitch) => setChosen({ stitch }),
      onHold: setSliding,
      onWalk: goOn,
      onLetGo: letGo,
    }),
    [goOn, letGo],
  );
  const tinted = useMemo(
    () =>
      isShape && model !== null && part !== null && part >= 0
        ? (stitchesOfParts(model, count)[part] ?? null)
        : null,
    [isShape, model, part, count],
  );
  const pick = (stitch: number | null) => {
    leaveField();
    if (!isShape) {
      if (state !== 'old') setChosen(stitch === null ? null : { stitch });
      return;
    }
    setTopic(
      stitch === null || model === null
        ? null
        : { kind: 'section', index: partOfStitch(model, stitch, count) },
    );
  };

  const sheet = () => {
    if (pattern !== null && state === 'current') {
      return patternSheet(design, pattern, { hasRounds, unit });
    }
    return state === 'updating'
      ? 'The pattern is still being worked out. Print again in a moment.'
      : 'This shape has no pattern, because it cannot be crocheted as drawn.';
  };

  const drawing = {
    shape,
    selection,
    onSelect: setTopic,
    onPreview: previewShape,
    onCommit: commitShape,
  };
  const isBusy = state === 'updating';
  const panel = {
    shape,
    around,
    isBusy,
    onPreview: previewShape,
    onCommit: commitShape,
  };
  const gauge = knownGauge(content);

  const about = (): ReactNode => {
    if (topic?.kind === 'yarn') return <YarnPanel content={content} onCommit={change} />;
    if (part === null) {
      return (
        <WholePanel
          content={content}
          pattern={pattern}
          isBusy={isBusy}
          onPreview={setHeld}
          onCommit={change}
        />
      );
    }
    if (part < 0) return <StartPanel {...panel} start={pattern?.start ?? null} />;
    return (
      <PartPanel
        {...panel}
        part={part}
        chosen={selection?.kind === 'point' ? 'end' : 'side'}
        stitchWidth={gauge.stitchWidth}
        rowHeight={design.gauge.rowHeight}
        onTopic={setTopic}
      />
    );
  };

  return (
    <div
      className="editor"
      data-stage={stage}
      data-mode={isFlat ? 'drawing' : '3d'}
      data-tab={stitchTab}
      onPointerDownCapture={(event) => {
        if (hasExtras && !(event.target as Element).closest('.extras, .more-button')) {
          setExtras(false);
        }
      }}
    >
      <header className="top">
        <h1 className="visually-hidden">{design.name}</h1>
        <a className="button icon quiet" href="#/" title="All objects">
          <ArrowLeft aria-hidden="true" />
          <span className="visually-hidden">All objects</span>
        </a>
        <nav className="stages" aria-label="Stages">
          <button type="button" aria-pressed={isShape} onClick={() => setStage('shape')}>
            Shape
          </button>
          <button type="button" aria-pressed={!isShape} onClick={() => setStage('stitches')}>
            Stitches
          </button>
        </nav>
        <HistoryButtons
          canUndo={history.past.length > 0 || isHeld}
          canRedo={history.future.length > 0}
          onUndo={undo}
          onRedo={redo}
        />
        <Chip entry={entries[0] ?? null} count={entries.length} onShow={showFinding} />
        <button
          type="button"
          className="icon quiet more-button"
          aria-expanded={hasExtras}
          onClick={() => setExtras(!hasExtras)}
        >
          <Ellipsis aria-hidden="true" />
          <span className="visually-hidden">Name, colours and file</span>
        </button>
        <div className={`extras ${hasExtras ? 'open' : ''}`}>
          <NameField
            label="Name of the object"
            name={design.name}
            onRename={(name) => change(renamed(history.present, name))}
          />
          <ThemeButton />
          <button
            type="button"
            className="export"
            title="Save the object to a file, to keep it or open it on another computer"
            onClick={() => downloadProject(history.present)}
          >
            <Download aria-hidden="true" />
            Export
          </button>
        </div>
      </header>

      <aside className="left" aria-label={isShape ? 'Parts' : 'Pattern'}>
        {isShape ? (
          <Parts
            content={content}
            topic={topic}
            onTopic={setTopic}
            onEdit={() => setDrawing(true)}
            onCommit={commitShape}
            around={around}
            start={pattern?.start ?? null}
            findings={entries}
            isBusy={isBusy}
          />
        ) : (
          <PatternPanel
            design={design}
            pattern={pattern}
            state={state}
            chosen={shownStitch}
            onChoose={setChosen}
            onWalk={goOn}
            isShown={stitchTab === 'pattern'}
            sheet={sheet}
          />
        )}
      </aside>

      <main className="middle">
        <div className="mode-bar" role="toolbar" aria-label={isFlat ? 'Drawing' : 'Object'}>
          {isFlat ? (
            <>
              <strong>Drawing</strong>
              <Choice<Plane>
                label="Seen from"
                isLabelHidden
                value={plane}
                options={[
                  { value: 'front', label: 'Front' },
                  { value: 'side', label: 'Side' },
                  { value: 'above', label: 'Above' },
                ]}
                onChange={setPlane}
              />
              <button
                type="button"
                className="snap"
                aria-pressed={isSnapping}
                disabled={plane === 'above'}
                title={
                  plane === 'above'
                    ? 'Outlines have nothing to line up with'
                    : 'Points line up with each other and with round sizes. Hold Alt for the opposite.'
                }
                onClick={() => setPreferences({ isSnapping: !isSnapping })}
              >
                <Magnet aria-hidden="true" />
                Snap
              </button>
              <button type="button" className="done" onClick={() => setDrawing(false)}>
                Done
              </button>
            </>
          ) : isShape ? (
            <>
              <button type="button" className="edit" onClick={() => setDrawing(true)}>
                <PencilRuler aria-hidden="true" />
                <span>
                  Edit<span className="rest"> drawing</span>
                </span>
              </button>
              <span className="hint">Drag turns the object. A double click draws that part.</span>
            </>
          ) : (
            <>
              <Choice<Picture>
                label="Show"
                isLabelHidden
                value={picture}
                options={[
                  { value: 'stitches', label: 'Stitches' },
                  { value: 'difference', label: 'Off the shape' },
                ]}
                onChange={setPicture}
              />
              <button type="button" aria-pressed={hasSpiral} onClick={() => setSpiral(!hasSpiral)}>
                Spiral
              </button>
              <button
                type="button"
                aria-pressed={cutPlace !== null}
                disabled={model === null}
                onClick={() => (cutPlace === null ? cutOpen('along') : setCutPlace(null))}
              >
                Cut open
              </button>
            </>
          )}
        </div>
        <div className="mat">
          <ObjectView
            pattern={pattern}
            state={state}
            startsAt={startsAt}
            picture={isShape ? 'stitches' : picture}
            hasSpiral={!isShape && hasSpiral}
            cut={isShape ? null : cut}
            chosen={marked}
            isUpToChosen={isUpTo}
            isHeld={isSliding}
            selection={isShape ? selection : null}
            part={tinted}
            isHidden={isFlat}
            onChoose={pick}
            onWalk={goOn}
            onOpen={(stitch) => {
              if (!isShape) return;
              pick(stitch);
              setDrawing(true);
            }}
            view={view}
          />
          {isFlat && plane === 'above' && <FromAbove {...drawing} />}
          {isFlat && plane !== 'above' && (
            <Drawing
              {...drawing}
              startsAt={startsAt}
              seenFrom={plane}
              findings={entries}
              activeFinding={open?.finding ?? null}
              onFinding={showFinding}
              proposal={proposal}
            />
          )}
        </div>
      </main>

      {!isShape && (
        <div className="switch">
          <Choice
            label="In view below the object"
            isLabelHidden
            value={stitchTab}
            options={[
              { value: 'stitch', label: 'Stitch' },
              { value: 'pattern', label: 'Pattern' },
            ]}
            onChange={setStitchTab}
          />
        </div>
      )}
      <aside
        ref={right}
        className="right"
        aria-label={isShape ? 'What is chosen' : 'The chosen stitch'}
      >
        {isShape ? (
          <>
            <div className="panel">
              <KeepDetailsOpen>
                <Fragment key={part ?? topic?.kind}>{about()}</Fragment>
              </KeepDetailsOpen>
            </div>
            <Findings
              entries={entries}
              open={open}
              state={result === null ? 'none' : isCurrent ? 'current' : 'updating'}
              hasFailed={hasFailed}
              onRemedy={(next) => {
                setProposed(null);
                commitShape(next);
              }}
              onPropose={setProposed}
              onChoose={showFinding}
            />
          </>
        ) : (
          <>
            <div className="panel">
              <StitchPanel
                pattern={pattern}
                chosen={shownStitch}
                line={shownStitch && (lines[lineOf(lines, { stitch: shownStitch.stitch })] ?? null)}
                onChoose={setChosen}
                unit={unit}
                isOld={state === 'old'}
              >
                <MethodTable {...compared} design={design} unit={unit} />
              </StitchPanel>
            </div>
            {cutPlace !== null && model !== null && (
              <CutControls
                cut={cutPlace}
                edges={cut?.edges ?? null}
                plane={cut?.plane ?? null}
                model={model}
                startsAt={startsAt}
                unit={unit}
                onChange={setCutPlace}
                onKind={cutOpen}
                onFace={() => view.current?.faceCut()}
              />
            )}
            <MethodChoice method={design.generation.method} onChange={chooseMethod} />
          </>
        )}
      </aside>

      <footer className="bottom">
        <div className="totals">
          {isShape || pattern === null ? (
            <p className={isBusy ? 'busy' : ''}>
              <strong>{counted === null ? '–' : counted.stitches.toLocaleString('en')}</strong>{' '}
              stitches
              <small>
                {counted === null
                  ? state === 'old'
                    ? 'no pattern for this shape'
                    : 'no pattern yet'
                  : `${counted.object.rounds.length.toLocaleString('en')} times around`}
              </small>
            </p>
          ) : (
            <>
              <StitchSteps
                pattern={pattern}
                chosen={shownStitch}
                onChoose={setChosen}
                onWalk={goOn}
                isUpTo={isUpTo}
                onUpTo={setUpTo}
                isOld={state === 'old'}
              />
              <p className="of-all">of {pattern.stitches.toLocaleString('en')}</p>
            </>
          )}
          <SavingStatus saving={saving} onSave={save} />
        </div>
        <Line
          pattern={pattern}
          state={state}
          startsAt={startsAt}
          names={names}
          findings={entries}
          part={isShape ? part : null}
          onPart={isShape ? choosePart : null}
          stitch={isShape ? null : shownAt}
          slider={isShape ? null : slider}
        />
      </footer>
      <PrintSheet sheet={sheet} />
    </div>
  );
}

interface ChipProps {
  /** The weightiest one. */
  readonly entry: FindingEntry | null;
  readonly count: number;
  readonly onShow: (finding: Finding) => void;
}

/** Says in every stage that there is something to know. Its room is there without it. */
const Chip = ({ entry, count, onShow }: ChipProps) => (
  <div className="chip">
    {entry && (
      <button
        type="button"
        className="quiet"
        title={entry.title}
        onClick={() => onShow(entry.finding)}
      >
        <WeightIcon weight={entry.weight} />
        <span>{entry.title}</span>
        {count > 1 && <small>+{count - 1}</small>}
      </button>
    )}
  </div>
);

const SAVING: Record<Saving, string> = {
  saved: 'Saved',
  saving: 'Saving…',
  failed: 'Not saved in this browser. Export the object to keep it.',
  deleted: 'Deleted in another window.',
};

const SavingStatus = ({ saving, onSave }: { saving: Saving; onSave: () => void }) => (
  <div className="saving">
    <p className={saving === 'failed' || saving === 'deleted' ? 'error' : ''} role="status">
      {SAVING[saving]}
    </p>
    {saving === 'deleted' && (
      <button type="button" onClick={onSave}>
        Bring it back
      </button>
    )}
  </div>
);

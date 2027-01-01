import { formatCount, partNames } from '@spiral-crochet/core';
import {
  ArrowLeft,
  Check,
  ChevronUp,
  LocateFixed,
  Maximize,
  PencilRuler,
  Share,
} from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { addressOf } from '../address.ts';
import { AcceptPanel, ToReason } from '../crochet/AcceptPanel.tsx';
import { CrochetPanel } from '../crochet/CrochetPanel.tsx';
import { StepPanel } from '../crochet/StepPanel.tsx';
import type { Step } from '../crochet/steps.ts';
import { useCrochet } from '../crochet/use-crochet.ts';
import { useWakeLock } from '../crochet/use-wake-lock.ts';
import { undo as back, commit, redo as forth, type History } from '../history.ts';
import { ObjectView } from '../object/ObjectView.tsx';
import { partOfStitch } from '../object/parts.ts';
import type { ObjectScene } from '../object/scene.ts';
import type { Seen } from '../object/viewpoint.ts';
import type { Finding } from '../pattern/summary.ts';
import { patternSheet, workedBy } from '../pattern/text.ts';
import { explain } from '../pattern/wording.ts';
import {
  contentOf,
  type Edited,
  type Project,
  type ProjectContent,
  renamed,
} from '../projects/project.ts';
import type { ProjectStorage } from '../projects/storage.ts';
import { begin, goBack, goTo, isAlike, isSameObject, partAt } from '../projects/work.ts';
import { withPartsOf } from '../shape/edits.ts';
import type { Shape } from '../shape/nodes.ts';
import type { SeenFrom } from '../shape/view.ts';
import { KeepDetailsOpen } from '../ui/Details.tsx';
import { downloadProject } from '../ui/download.ts';
import { Choice, NameField } from '../ui/fields.tsx';
import { HistoryButtons } from '../ui/HistoryButtons.tsx';
import { leaveField } from '../ui/leave-field.ts';
import { Popup } from '../ui/Popup.tsx';
import { usePreferences } from '../ui/preferences.ts';
import { Settings } from '../ui/Settings.tsx';
import { useUndoKeys } from '../ui/use-undo-keys.ts';
import { useWalkKeys } from '../ui/use-walk-keys.ts';
import { Drawing } from './Drawing.tsx';
import { type FindingEntry, Findings, isUrgent, topicOf } from './Findings.tsx';
import { FromAbove } from './FromAbove.tsx';
import { PartPanel, StartPanel } from './PartPanel.tsx';
import { Parts } from './Parts.tsx';
import type { Made } from './PatternLines.tsx';
import { PatternPanel } from './PatternPanel.tsx';
import { PrintSheet } from './PrintSheet.tsx';
import { ShareWays } from './Share.tsx';
import { Sizes } from './Sizes.tsx';
import { SnapButton } from './SnapButton.tsx';
import { partIn, selectionIn, type Topic } from './selection.ts';
import { ShowAllButton } from './sheet.tsx';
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

type Stage = 'design' | 'crochet';
type Plane = SeenFrom | 'above';

const WEIGHTS = ['stop', 'change', 'note'];

/** Tells findings apart from one result to the next, in which their numbers may be others. */
const keyOf = ({ diagnostic }: Finding): string => {
  const { kind } = diagnostic;
  const segment = 'segment' in diagnostic ? diagnostic.segment : '';
  const node = 'node' in diagnostic ? diagnostic.node : '';
  return `${kind} ${segment} ${node}`;
};

export function Editor({ project, storage, startsDrawing }: EditorProps) {
  const [history, setHistory] = useState<History<ProjectContent>>(() => ({
    past: project.past,
    present: contentOf(project),
    future: project.future,
    open: null,
  }));
  /** What a drag or a slider has come to while it is held. */
  const [held, setHeld] = useState<ProjectContent | null>(null);
  const [work, setWork] = useState(project.work);
  const [stage, setStage] = useState<Stage>(
    project.work !== null && !startsDrawing ? 'crochet' : 'design',
  );
  /** A button led to what is in view, and other ones are now where a second press would meet them. */
  const [isLed, setLed] = useState(false);
  const [isDrawing, setDrawing] = useState(startsDrawing);
  /** The size that the drawing was opened to type, by its key there. */
  const [typedSize, setTypedSize] = useState<string | null>(null);
  const [plane, setPlane] = useState<Plane>('front');
  const [wantedTopic, setTopic] = useState<Topic>(null);
  const [openFinding, setOpenFinding] = useState<string | null>(null);
  /** The last edit would have changed what is begun. */
  const [isRefused, setRefused] = useState(false);
  /** The step that is looked at in Crochet, by a move that it has. */
  const [chosen, setChosen] = useState<number | null>(null);
  /** The list is open where it would take the place of the step. */
  const [isListed, setListed] = useState(false);
  /** All about the chosen part is in view, where there is room for its sizes alone else. */
  const [isFull, setFull] = useState(false);
  const [lookingAt, setLookingAt] = useState<Seen>('front');
  const [{ unit, step: stepSize, isSnapping }, setPreferences] = usePreferences();
  const view = useRef<ObjectScene | null>(null);
  const sizes = useRef<HTMLDivElement>(null);
  const showAllOfDrawing = useRef(() => {});
  const takeOver = useCallback(({ work: saved, past, future, ...drawn }: Edited) => {
    setHistory(({ present }) => ({
      present: isAlike(present, drawn) ? present : drawn,
      ...{ past, future, open: null },
    }));
    // Plans that stay the same do not have to be worked out again at every step in another window.
    setWork((before) =>
      saved && before && JSON.stringify(before.plans) === JSON.stringify(saved.plans)
        ? { ...saved, plans: before.plans }
        : saved,
    );
  }, []);
  const { past, present, future } = history;
  const edited = useMemo(
    (): Edited => ({ ...present, work, past, future }),
    [present, work, past, future],
  );
  const { saving, save } = useSaving(project, edited, storage, takeOver);

  const content = held ?? history.present;
  const { design, startsAt } = content;
  const { shape } = design;
  const { latest, state, steps, now } = useCrochet(content, held !== null, work, setWork);
  const { result, of: explained, pattern, hasFailed } = latest;

  const isDesign = stage === 'design';
  const isCrochet = !isDesign;
  const begun = now?.begun ?? 0;
  const plan = now?.plan ?? null;
  const isAllKept = now?.isAllKept === true;
  /** A shape in which what is begun stays as it is crocheted. Null if it cannot. */
  const keepBegun = useCallback(
    (next: Shape) => (plan === null ? next : withPartsOf(plan.content.design.shape, next, begun)),
    [plan, begun],
  );
  const allowed = useCallback(
    (next: ProjectContent): ProjectContent | null => {
      if (plan === null || isSameObject(next, plan.content)) return next;
      const shape = isAllKept ? null : keepBegun(next.design.shape);
      if (shape === null) return null;
      return { ...next, startsAt: plan.content.startsAt, design: { ...next.design, shape } };
    },
    [plan, isAllKept, keepBegun],
  );
  // Who goes on by the pattern from before a change that cannot be crocheted comes to parts that were
  // changed, and those are as they are crocheted.
  const crocheted = useMemo(() => {
    if (plan === null) return present;
    const { shape, gauge, generation } = plan.content.design;
    const { method } = generation;
    const next = allowed(present) ?? {
      ...present,
      startsAt: plan.content.startsAt,
      design: {
        ...{ ...present.design, shape },
        ...(isAllKept && { gauge, generation: { ...present.design.generation, method } }),
      },
    };
    return isAlike(next, present) ? present : next;
  }, [plan, allowed, isAllKept, present]);
  if (crocheted !== present) {
    setHistory((before) => ({ ...before, present: crocheted }));
  }
  const change = useCallback(
    (next: ProjectContent, joins?: string) => {
      const kept = allowed(next);
      // What is seen at the end of a drag is what comes, also if it could not go on.
      const taken = kept ?? held;
      // Letting go where a drag was refused brings nothing new, so what was said about it holds.
      if (kept === null || !isSameObject(next, content)) setRefused(kept === null);
      setHeld(null);
      if (taken !== null) setHistory((before) => commit(before, taken, joins ?? null));
    },
    [allowed, held, content],
  );
  const withShape = useCallback(
    (next: Shape): ProjectContent => ({
      ...history.present,
      design: { ...history.present.design, shape: next },
    }),
    [history.present],
  );
  const previewShape = useCallback(
    (next: Shape | null) => {
      const kept = next && allowed(withShape(next));
      setRefused(next !== null && kept === null);
      if (next === null || kept !== null) setHeld(kept);
    },
    [withShape, allowed],
  );
  const commitShape = useCallback(
    (next: Shape, joins?: string) => change(withShape(next), joins),
    [change, withShape],
  );
  // What is held is not in the history yet, so letting go of it is a step of its own.
  const isHeld = held !== null;
  const [before] = past.slice(-1);
  const [after] = future;
  const isPossible = (next: ProjectContent | undefined) => {
    if (next === undefined) return false;
    const kept = allowed(next);
    return kept?.design.shape === next.design.shape && kept.startsAt === next.startsAt;
  };
  // They are about the design, and nothing in Crochet may change that unseen.
  const canUndo = isDesign && (isHeld || isPossible(before));
  const canRedo = isDesign && isPossible(after);
  const undo = useCallback(() => {
    setHeld(null);
    if (!isHeld && canUndo) setHistory(back);
  }, [isHeld, canUndo]);
  const redo = useCallback(() => {
    setHeld(null);
    if (!isHeld && canRedo) setHistory(forth);
  }, [isHeld, canRedo]);
  useUndoKeys(undo, redo);
  useWakeLock(isCrochet && work !== null);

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
            .map((finding) => {
              const about = partIn(topicOf(finding));
              const where =
                about === null
                  ? null
                  : about < 0
                    ? 'Start'
                    : partNames(explained.design.shape)[about];
              return { finding, where, ...explain(finding, explained.design, unit) };
            })
            .sort((a, b) => WEIGHTS.indexOf(a.weight) - WEIGHTS.indexOf(b.weight)),
    [result, explained, unit],
  );
  const urgent = entries.filter(isUrgent);
  const hasFindings = part !== null || topic === null;
  // Notes that need no action would only be in the way of drawing.
  const here = (isDrawing ? urgent : entries).filter(
    ({ finding }) => hasFindings && partIn(topicOf(finding)) === part,
  );
  const open = here.find(({ finding }) => keyOf(finding) === openFinding) ?? here[0] ?? null;
  const right = useRef<HTMLElement>(null);
  const showFinding = useCallback((finding: Finding) => {
    flushSync(() => {
      setOpenFinding(keyOf(finding));
      setTopic(topicOf(finding));
      setFull(true);
      setStage('design');
    });
    right.current?.querySelector('.findings [aria-expanded="true"]')?.scrollIntoView();
  }, []);
  const chooseTopic = useCallback((next: Topic) => {
    setTopic(next);
    setFull(false);
  }, []);
  /** The panel takes the focus along, which the point on the drawing keeps when it leads there. */
  const openStart = () => {
    flushSync(() => setTopic({ kind: 'point', index: 0 }));
    right.current?.querySelector<HTMLElement>('.start-panel')?.focus({ preventScroll: true });
  };
  /** Goes back to where what is chosen was opened from, and the focus to what led away from there. */
  const close = () => {
    const isStart = part !== null && part < 0;
    const from = isStart ? 'start' : selection === null ? topic?.kind : 'parts';
    const isInside = right.current?.contains(document.activeElement);
    flushSync(() => (isStart ? setTopic({ kind: 'section', index: 0 }) : chooseTopic(null)));
    // What the first part was opened from has the focus once its start is closed.
    if (isStart ? !isInside : document.activeElement !== document.body) return;
    right.current?.querySelector<HTMLElement>(`.to-${from} button`)?.focus();
  };
  const canLeave = isDesign && !isDrawing && topic !== null;
  useEffect(() => {
    if (!canLeave) return;
    const press = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      close();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  });

  /** One goes on by the last pattern that there was, as long as there is no other. */
  const isByOld = isCrochet && state === 'old' && plan !== null;
  const seenState = isByOld ? 'current' : state;
  const seenContent = isByOld ? plan.content : content;
  const seenNames = useMemo(() => partNames(seenContent.design.shape), [seenContent]);

  /** Null if it is of a shape from before the one that cannot be crocheted. */
  const counted = state === 'old' ? null : pattern;
  const around = counted?.around.length === count + 1 ? counted.around : null;
  const model = pattern?.object ?? null;
  const isFlat = isDesign && isDrawing;

  /** The step that is looked at, unless that is the one to do. */
  const canLook = isCrochet && seenState !== 'old' && steps !== null;
  const walkedTo =
    canLook && chosen !== null ? steps.findLastIndex(({ first }) => first <= chosen) : null;
  const next = now?.steps[now.index] ?? null;
  const looked = walkedTo === null || walkedTo === now?.index ? null : (steps?.[walkedTo] ?? null);
  const lit = isCrochet ? (looked ?? next) : null;
  /** The stitch at the hook, which is the last one once all are made. */
  const hook = isCrochet && now ? Math.min(now.made, now.total - 1) : null;
  const letGo = useCallback(() => setChosen(null), []);
  const goOn = useCallback(
    (key: string) => {
      if (!canLook) return;
      const last = steps.length - 1;
      const from = walkedTo ?? now?.index ?? -1;
      const targets: Record<string, number> = {
        ArrowRight: from + 1,
        ArrowDown: from + 1,
        ArrowLeft: from - 1,
        ArrowUp: from - 1,
        Home: 0,
        End: last,
      };
      const target = Math.min(last, Math.max(0, targets[key] ?? from));
      setChosen(steps[target].first);
    },
    [canLook, steps, walkedTo, now?.index],
  );
  useWalkKeys(walkedTo === null ? null : goOn, letGo);
  /** The stitches of each part, where parts are what is chosen. */
  const parts = isDesign ? (pattern?.parts ?? null) : null;
  const pick = (stitch: number | null) => {
    leaveField();
    if (isCrochet) {
      const step = canLook && stitch !== null && steps.findLast((one) => one.stitch <= stitch);
      setChosen(step ? step.first : null);
      return;
    }
    chooseTopic(
      stitch === null || parts === null
        ? null
        : { kind: 'section', index: partOfStitch(parts, stitch) },
    );
  };

  /** Whether a press on a stitch is the second one on the part that it is in. */
  const isChosen = (stitch: number | null) =>
    stitch !== null && parts !== null && partOfStitch(parts, stitch) === part;

  const sheet = () => {
    if (pattern !== null && seenState === 'current') {
      return patternSheet(seenContent, pattern, { hasRounds: stepSize === 'round', unit });
    }
    return seenState === 'updating'
      ? 'The pattern is still being worked out. Print again in a moment.'
      : 'This shape cannot be crocheted as drawn.';
  };

  const drawing = {
    shape,
    selection,
    onSelect: setTopic,
    onPreview: previewShape,
    onCommit: commitShape,
    begun,
    showAll: showAllOfDrawing,
  };
  const isBusy = state === 'updating';
  const panel = {
    shape,
    onPreview: previewShape,
    onCommit: commitShape,
    begun,
    onClose: close,
  };

  /** Opens the drawing, to type one of its sizes if it has a key. */
  const draw = (size: string | null = null) => {
    setTypedSize(size);
    if (size !== null) {
      const [kind, index] = size.split(' ');
      setTopic({ kind: kind === 'size' ? 'point' : 'section', index: Number(index) });
      setPlane('front');
    }
    setDrawing(true);
  };
  const goToStage = (next: Stage) => {
    leaveField();
    setStage(next);
    setLed(false);
    setListed(false);
    // What is looked at before the start is found again, and after it the place of the work is.
    if (work !== null) letGo();
  };
  const goToFinding = (finding: Finding | null) => {
    if (finding) showFinding(finding);
    else goToStage('design');
    setLed(true);
  };
  const accept = () => {
    if (state !== 'current' || !result?.plan) return;
    setWork(begin({ content: present, ...result.plan }));
    returnToWork();
    // Otherwise the browser may clear what it holds when it runs out of room.
    void navigator.storage?.persist?.();
  };
  const returnToWork = () => {
    flushSync(() => {
      letGo();
      setListed(false);
      setLed(true);
    });
    // The button that was pressed is gone.
    right.current?.querySelector<HTMLElement>('.done')?.focus();
  };
  const goFrom = (moves: number) => {
    if (work === null) return;
    setWork(goTo(work, moves));
    letGo();
  };
  const isAway = now !== null && (isListed || looked !== null);
  const openList = () => {
    setListed(true);
    setLed(true);
  };
  const made = useMemo((): Made | null => now && { next }, [now, next]);
  const partOf = ({ first }: Step) => {
    const starts = plan?.starts ?? pattern?.starts ?? [];
    return seenNames[partAt({ starts }, first)] ?? '';
  };
  const { abbreviation } = seenContent.design.generation.stitch;
  /** What is known about the step that is looked at, or else about the one to do. */
  const aboutStep = (step: Step) => (
    <StepPanel
      step={step}
      part={partOf(step)}
      distanceMm={model?.stitches.distance[step.stitch] ?? 0}
      abbreviation={abbreviation}
      unit={unit}
      isBusy={looked === null || now?.isPlanning === true}
      onHere={
        now &&
        (() => {
          goFrom(step.first);
          returnToWork();
        })
      }
      onClose={now ? returnToWork : letGo}
    />
  );
  const turnBack = ({ currentTarget }: { currentTarget: HTMLElement }, turn: () => void) => {
    turn();
    // The button is gone once the object is seen so.
    currentTarget.closest('.mat')?.querySelector<HTMLElement>('.turntable')?.focus();
  };
  /** Leads back to how the object is seen unless one turns or zooms it. */
  const wayBack =
    hook === null
      ? lookingAt !== 'front' && (
          <button
            type="button"
            className="way-back"
            onClick={(event) => turnBack(event, () => view.current?.showAll())}
          >
            <Maximize aria-hidden="true" />
            Show all
          </button>
        )
      : lookingAt !== 'near' && (
          <button
            type="button"
            className="way-back"
            onClick={(event) => turnBack(event, () => view.current?.approach(hook, true))}
          >
            <LocateFixed aria-hidden="true" />
            Show my step
          </button>
        );

  const nameField = (
    <NameField
      label="Name of the object"
      name={design.name}
      onRename={(name) => change(renamed(history.present, name))}
    />
  );
  const share = (
    <Popup
      label="Share"
      className="quiet share"
      opener={
        <>
          <Share aria-hidden="true" />
          <span>Share</span>
        </>
      }
    >
      <ShareWays
        name={design.name}
        pattern={seenState === 'current' ? pattern : null}
        sheet={sheet}
        onSave={() => downloadProject(edited)}
      />
    </Popup>
  );

  /** What is beside the object in Design. */
  const about = (): ReactNode => {
    if (part !== null) {
      if (part < 0) return <StartPanel {...panel} />;
      return (
        <PartPanel
          {...panel}
          settled={history.present.design.shape}
          keepBegun={keepBegun}
          part={part}
          chosen={isFlat ? (selection?.kind === 'point' ? 'end' : 'side') : null}
          onTopic={setTopic}
          onStart={openStart}
        />
      );
    }
    switch (topic?.kind) {
      case 'yarn':
        return <YarnPanel content={content} onCommit={change} onClose={close} />;
      default:
        return (
          <WholePanel
            content={content}
            onOpen={(kind) => chooseTopic({ kind })}
            isBegun={begun > 0}
            isAllKept={isAllKept}
            onCommit={change}
            head={
              <>
                {nameField}
                {share}
              </>
            }
          />
        );
    }
  };
  return (
    <div
      className="editor"
      data-stage={stage}
      data-mode={isFlat ? 'drawing' : '3d'}
      data-topic={isDesign ? (part === null ? (topic?.kind ?? 'none') : 'part') : undefined}
      data-tab={isCrochet ? (now === null || isAway ? 'pattern' : 'step') : undefined}
      data-led={isLed || undefined}
      onPointerDownCapture={() => setRefused(false)}
    >
      <header className="top">
        <h1 className="visually-hidden">{design.name}</h1>
        <a className="button icon quiet" href="#/" title="All objects">
          <ArrowLeft aria-hidden="true" />
          <span className="visually-hidden">All objects</span>
        </a>
        <nav className="stages" aria-label="Stages">
          <button type="button" aria-pressed={isDesign} onClick={() => goToStage('design')}>
            Design
          </button>
          <button type="button" aria-pressed={isCrochet} onClick={() => goToStage('crochet')}>
            Crochet
          </button>
        </nav>
        {nameField}
        {isDesign && urgent.length > 0 && (
          <Chip entry={urgent[0]} count={urgent.length} onShow={showFinding} />
        )}
        {isDesign && (
          <HistoryButtons canUndo={canUndo} canRedo={canRedo} onUndo={undo} onRedo={redo} />
        )}
        {share}
        <Settings />
      </header>

      <aside className="left" aria-label={isDesign ? 'Parts' : 'Pattern'}>
        {isDesign ? (
          <Parts
            content={content}
            topic={topic}
            onTopic={chooseTopic}
            onEdit={() => draw()}
            onCommit={commitShape}
            around={around}
            findings={entries}
            isBusy={isBusy}
            begun={begun}
            isAllKept={isAllKept}
            onClose={close}
          />
        ) : (
          <PatternPanel
            design={seenContent.design}
            pattern={pattern}
            state={seenState}
            chosen={looked}
            onChoose={setChosen}
            onWalk={goOn}
            made={made}
            isShown={now === null || isAway}
          />
        )}
      </aside>

      <main className="middle">
        <div
          {...(isFlat
            ? { className: 'mode-bar', role: 'toolbar', 'aria-label': 'Drawing' }
            : { className: 'over-mat' })}
        >
          {isFlat && (
            <>
              <Choice<Plane>
                label="Seen from"
                isLabelHidden
                value={plane}
                options={[
                  { value: 'front', label: 'Front' },
                  { value: 'side', label: 'Side' },
                  { value: 'above', label: 'Above' },
                ]}
                onChange={(next) => {
                  setPlane(next);
                  setTypedSize(null);
                }}
              />
              <SnapButton
                isOn={isSnapping}
                isDisabled={plane === 'above'}
                title={
                  plane === 'above'
                    ? 'Outlines have nothing to line up with'
                    : 'To each other and to round sizes. Hold Alt for the opposite.'
                }
                onChange={(isSnapping) => setPreferences({ isSnapping })}
              />
              <ShowAllButton onClick={() => showAllOfDrawing.current()} />
            </>
          )}
          {isByOld && (
            <div className="plan-card">
              <span role="status">
                The changed shape cannot be crocheted. This is the pattern from before.
              </span>
              <ToReason findings={entries} onFinding={goToFinding} />
            </div>
          )}
          {isDesign && (
            <button
              type="button"
              className="way"
              // A key that is held would go in and out again and again.
              onKeyDown={(event) => event.repeat && event.preventDefault()}
              onClick={() => (isFlat ? setDrawing(false) : draw())}
            >
              {isFlat ? <Check aria-hidden="true" /> : <PencilRuler aria-hidden="true" />}
              {isFlat ? 'Done' : 'Edit drawing'}
            </button>
          )}
        </div>
        <div className="mat">
          {isRefused && (
            <p className="mat-note refusal" role="status">
              {names[begun - 1]} is crocheted, so that was not done.
            </p>
          )}
          <ObjectView
            pattern={pattern}
            state={seenState}
            startsAt={startsAt}
            step={lit}
            made={isDesign || now === null ? null : now.made}
            kept={isDesign ? (now?.kept ?? 0) : 0}
            hook={hook}
            selection={isDesign ? selection : null}
            parts={parts}
            wanted={seenState === 'old' ? shape : null}
            isHidden={isFlat}
            onChoose={(stitch) => pick(isChosen(stitch) ? null : stitch)}
            onWalk={walkedTo === null ? null : goOn}
            onOpen={(stitch) => {
              if (!isDesign) return;
              pick(stitch);
              draw();
            }}
            onSeen={setLookingAt}
            sizes={sizes}
            view={view}
          />
          {!isFlat && model !== null && wayBack}
          <SavingStatus saving={saving} onSave={save} />
          {isDesign && !isFlat && <Sizes ref={sizes} shape={shape} part={part} onType={draw} />}
          {isDesign && !isFlat && state === 'old' && (
            <p className="mat-note old-note" role="status">
              {model === null
                ? 'This shape cannot be crocheted yet.'
                : 'The dashed shape cannot be crocheted. The stitches are from before the change.'}
            </p>
          )}
          {isDesign && (
            <p className={`stitch-count ${isBusy ? 'busy' : ''}`} aria-busy={isBusy}>
              {counted !== null &&
                (now !== null ? (
                  <>
                    <span>{formatCount(now.kept)} stitches stay,</span>{' '}
                    <span>{formatCount(counted.stitches - now.kept)} to come</span>
                  </>
                ) : (
                  `${formatCount(counted.stitches)} stitches`
                ))}
            </p>
          )}
          {isDesign && hasFailed && (
            <p className="mat-note error" role="alert">
              A fault in the app: there is no pattern for this. Undo the last change, or try another
              size.
            </p>
          )}
          {isFlat && plane === 'above' && <FromAbove {...drawing} />}
          {isFlat && plane !== 'above' && (
            <Drawing
              {...drawing}
              startsAt={startsAt}
              seenFrom={plane}
              findings={urgent}
              activeFinding={open?.finding ?? null}
              onFinding={showFinding}
              typedSize={typedSize}
            />
          )}
        </div>
      </main>

      <KeepDetailsOpen>
        <aside
          ref={right}
          className={`right ${isFull ? '' : 'brief'}`}
          aria-label={isDesign ? 'What is chosen' : 'What to do'}
        >
          {isDesign ? (
            <>
              {about()}
              {selection !== null && !isFull && !isFlat && (
                <button type="button" className="quiet fuller" onClick={() => setFull(true)}>
                  <ChevronUp aria-hidden="true" />
                  More about it
                </button>
              )}
              {hasFindings && (
                <Findings
                  entries={[...here, ...urgent.filter((entry) => !here.includes(entry))]}
                  open={open}
                  isBusy={isBusy}
                  onRemedy={commitShape}
                  onChoose={showFinding}
                />
              )}
            </>
          ) : now === null ? (
            <>
              <AcceptPanel
                state={state}
                stitches={pattern?.stitches ?? null}
                workedBy={workedBy(content)}
                findings={entries}
                onFinding={goToFinding}
                onAccept={accept}
              />
              {looked && aboutStep(looked)}
            </>
          ) : isAway ? (
            aboutStep(looked ?? next ?? now.steps[now.steps.length - 1])
          ) : (
            <CrochetPanel
              {...now}
              part={next ? partOf(next) : (seenNames.at(-1) ?? '')}
              abbreviation={abbreviation}
              onList={openList}
              onDone={() => {
                if (next === null) return;
                navigator.vibrate?.(20);
                goFrom(next.first + next.moves);
              }}
              onBack={() => {
                const before = goBack(now.work);
                flushSync(() => {
                  setWork(before);
                  letGo();
                });
                // Not its button, which the same key would press.
                if (before === null) right.current?.querySelector<HTMLElement>('.accept')?.focus();
              }}
            />
          )}
        </aside>
      </KeepDetailsOpen>

      <PrintSheet sheet={sheet} />
    </div>
  );
}

interface ChipProps {
  /** The weightiest one. */
  readonly entry: FindingEntry;
  readonly count: number;
  readonly onShow: (finding: Finding) => void;
}

/** Says that there is something to do. */
const Chip = ({ entry, count, onShow }: ChipProps) => (
  <button
    type="button"
    className="quiet chip"
    title={[entry.title, entry.where].filter(Boolean).join(', ')}
    onClick={() => onShow(entry.finding)}
  >
    <WeightIcon weight={entry.weight} />
    <span>{entry.title}</span>
    {count > 1 && <small>+{count - 1}</small>}
  </button>
);

const SAVING: Record<Saving, string> = {
  saved: 'Saved',
  saving: 'Saving…',
  failed: 'Not saved in this browser. Save it as a file to keep it.',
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

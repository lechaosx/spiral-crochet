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
import { AcceptPanel } from '../crochet/AcceptPanel.tsx';
import { CrochetPanel, Looking } from '../crochet/CrochetPanel.tsx';
import { PlanCard, PlanNotice, Proposal } from '../crochet/Proposal.tsx';
import { movesBefore, placeAfter } from '../crochet/steps.ts';
import { useCrochet } from '../crochet/use-crochet.ts';
import { useWakeLock } from '../crochet/use-wake-lock.ts';
import { undo as back, commit, redo as forth, type History, startHistory } from '../history.ts';
import { ObjectView } from '../object/ObjectView.tsx';
import { PlaceCard } from '../object/PlaceCard.tsx';
import { partOfStitch, stitchesOfParts } from '../object/parts.ts';
import { StitchPanel } from '../object/StitchPanel.tsx';
import type { ObjectScene } from '../object/scene.ts';
import type { Seen } from '../object/viewpoint.ts';
import { lineOf, samePlace, walk } from '../pattern/chosen.ts';
import type { Finding } from '../pattern/summary.ts';
import { patternSheet, workedBy } from '../pattern/text.ts';
import { explain } from '../pattern/wording.ts';
import {
  type Creation,
  contentOf,
  type Project,
  type ProjectContent,
  renamed,
} from '../projects/project.ts';
import type { ProjectStorage } from '../projects/storage.ts';
import {
  followed,
  goOn as goOnWith,
  isSameObject,
  jumpTo,
  take,
  takeBack,
  type Work,
} from '../projects/work.ts';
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
import { IncreasesPanel } from './IncreasesPanel.tsx';
import { PartPanel, StartPanel } from './PartPanel.tsx';
import { Parts } from './Parts.tsx';
import type { LineMark, Made } from './PatternLines.tsx';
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
  const [history, setHistory] = useState<History<ProjectContent>>(() =>
    startHistory(contentOf(project)),
  );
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
  /** The stitch that is looked at in Crochet. Once the work is begun, it is another than the next one. */
  const [chosen, setChosen] = useState<number | null>(null);
  /** The list is open where it would take the place of the step. */
  const [isListed, setListed] = useState(false);
  /** What there is to know about the chosen stitch is in view, where there is no room for it else. */
  const [isDetailed, setDetailed] = useState(false);
  /** All about the chosen part is in view, where there is room for its sizes alone else. */
  const [isFull, setFull] = useState(false);
  const [lookingAt, setLookingAt] = useState<Seen>('front');
  const [isWithin, setWithin] = useState(false);
  const [isComparing, setComparing] = useState(false);
  const [{ unit, hasRounds, isSnapping }, setPreferences] = usePreferences();
  const view = useRef<ObjectScene | null>(null);
  const sizes = useRef<HTMLDivElement>(null);
  const showAllOfDrawing = useRef(() => {});
  const takeOver = useCallback(({ work: saved, ...drawn }: Creation) => {
    setHistory((before) =>
      JSON.stringify(before.present) === JSON.stringify(drawn) ? before : commit(before, drawn),
    );
    // Plans that stay the same do not have to be worked out again at every step in another window.
    setWork((before) =>
      saved && before && JSON.stringify(before.plans) === JSON.stringify(saved.plans)
        ? { ...saved, plans: before.plans }
        : saved,
    );
  }, []);
  const creation = useMemo((): Creation => ({ ...history.present, work }), [history.present, work]);
  const { saving, save } = useSaving(project, creation, storage, takeOver);

  const content = held ?? history.present;
  const { design, startsAt } = content;
  const { shape } = design;
  const { latest, state, now } = useCrochet(content, work);
  const { result, of: explained, pattern, hasFailed } = latest;
  const made = work?.made ?? 0;

  // Another way to make the pattern numbers its stitches differently, so the choice keeps its place.
  const [patternBefore, setPatternBefore] = useState(pattern);
  if (pattern !== patternBefore) {
    setPatternBefore(pattern);
    const isOtherWay = pattern?.method !== patternBefore?.method;
    if (isOtherWay && pattern && patternBefore && chosen !== null) {
      setChosen(samePlace(patternBefore.object, pattern.object, chosen));
    }
  }

  const begun = now?.begun ?? 0;
  const { present } = history;
  const isDesign = stage === 'design';
  const isCrochet = !isDesign;
  /** What the parts that are begun are crocheted by. */
  const accepted = useMemo(() => {
    if (work === null || begun === 0) return present;
    const { content } = followed(work);
    // Going on by a plan after a change of what it has here leaves the parts as they were changed.
    const isFollowed =
      withPartsOf(content.design.shape, present.design.shape, begun) === present.design.shape;
    return isFollowed ? content : present;
  }, [work, begun, present]);
  /** A shape in which what is begun stays as it is drawn. Null if it cannot. */
  const keepBegun = useCallback(
    (next: Shape) => withPartsOf(accepted.design.shape, next, begun),
    [accepted, begun],
  );
  const allowed = useCallback(
    (next: ProjectContent): ProjectContent | null => {
      // The followed plan stays possible, also where the parts were changed before they were begun.
      if (work !== null && isSameObject(next, followed(work).content)) return next;
      const shape = keepBegun(next.design.shape);
      if (shape === null) return null;
      const startsAt = begun === 0 ? next.startsAt : accepted.startsAt;
      return { ...next, startsAt, design: { ...next.design, shape } };
    },
    [keepBegun, accepted, begun, work],
  );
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
  const [before] = history.past.slice(-1);
  const [after] = history.future;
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
  useWakeLock(stage === 'crochet' && work !== null);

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

  /** What is crocheted, on the stage where that is what everything is about. */
  const own = isCrochet ? now : null;
  const hasProposal = now?.hasProposal === true;
  const isDeciding = own !== null && hasProposal && isComparing;
  const seesNew = isDeciding && state !== 'old';
  /** The pattern that is in view, and whether it holds. */
  const seen = own !== null && !seesNew ? own.pattern : pattern;
  const seenState = own !== null && !seesNew ? (seen === null ? 'updating' : 'current') : state;
  const seenContent = own !== null && !seesNew ? own.planned : content;
  const seenDesign = seenContent.design;

  /** Null if it is of a shape from before the one that cannot be crocheted. */
  const counted = result?.pattern === pattern ? pattern : null;
  const around = counted?.around.length === count + 1 ? counted.around : null;
  const lines = useMemo(
    () => (hasRounds ? seen?.byRound : seen?.sections)?.flatMap((one) => one.lines) ?? [],
    [seen, hasRounds],
  );
  const isThere = seenState !== 'old' && seen !== null && chosen !== null && chosen < seen.stitches;
  const shownStitch = isThere ? chosen : null;

  const model = seen?.object ?? null;
  const stitchesMade = own?.place.stitches ?? null;
  /** The stitch at the hook, which is the last one once all are made. */
  const hook =
    stitchesMade === null || seen === null ? null : Math.min(stitchesMade, seen.stitches - 1);
  const step = own?.steps[own.place.index];
  const isFlat = isDesign && isDrawing;
  const marked = useMemo(() => {
    if (isDesign) return null;
    if (shownStitch !== null) {
      return { stitch: shownStitch, stretch: lines[lineOf(lines, shownStitch)].stitches };
    }
    if (hook === null) return null;
    return { stitch: hook, stretch: { first: step?.stitch ?? 0, count: step?.stitches ?? 0 } };
  }, [isDesign, shownStitch, lines, hook, step]);
  const shownAt = isDesign ? null : shownStitch;
  const choose = useCallback((next: number | null) => {
    setChosen(next);
    if (next === null) setDetailed(false);
  }, []);
  const letGo = useCallback(() => choose(null), [choose]);
  const goOn = useCallback(
    (key: string) => {
      if (shownAt === null || model === null) return;
      const next = walk(model.stitches, shownAt, key, startsAt);
      if (next !== null) choose(next);
    },
    [shownAt, model, startsAt, choose],
  );
  useWalkKeys(shownAt === null ? null : goOn, letGo);
  /** The stitches of each part, where parts are what is chosen. */
  const parts = useMemo(
    () => (isDesign && model !== null ? stitchesOfParts(model, count) : null),
    [isDesign, model, count],
  );
  const pick = (stitch: number | null) => {
    leaveField();
    if (isCrochet) {
      if (seenState === 'old' || isDeciding) return;
      choose(stitch);
      return;
    }
    chooseTopic(
      stitch === null || model === null
        ? null
        : { kind: 'section', index: partOfStitch(model, stitch, count) },
    );
  };

  /** Whether a press on a stitch is the second one on the part that it is in. */
  const isChosen = (stitch: number | null) =>
    isDesign && stitch !== null && model !== null && partOfStitch(model, stitch, count) === part;

  const sheet = () => {
    if (seen !== null && seenState === 'current') {
      return patternSheet(seenContent, seen, { hasRounds, unit });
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

  const notice = hasProposal && work !== null && !(isDesign && state === 'old') && (
    <PlanNotice
      onLook={() => {
        goToStage('crochet');
        returnToWork();
      }}
    />
  );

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
    setWithin(false);
    // What is looked at before the start is found again, and after it the place of the work is.
    if (work !== null) letGo();
    // Whoever has just changed the shape wants to see what that comes to.
    if (next === 'crochet' && stage !== 'crochet') setComparing(hasProposal);
  };
  const goToFinding = (finding: Finding | null) => {
    if (finding) showFinding(finding);
    else goToStage('design');
    setLed(true);
  };
  const accept = () => {
    const offer = state === 'current' ? result?.offer : null;
    if (!offer) return;
    setWork(take(null, { content: present, record: offer.record, kept: null }, 0));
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
    right.current?.querySelector<HTMLElement>('.done, .new-plan')?.focus();
  };
  const goOnThere = () => {
    if (own === null || madeThere === null) return;
    follow(jumpTo(own.work, madeThere));
    returnToWork();
  };
  /** Goes on from another place, where nothing that was said about the one before holds. */
  const follow = (next: Work) => {
    setWork(next);
    letGo();
    setWithin(false);
    setComparing(false);
  };
  /** Moves that would be made if the stitch that is looked at was the next one. */
  const madeThere =
    own === null || isDeciding || shownStitch === null ? null : movesBefore(own.steps, shownStitch);
  const onHere = madeThere === null || madeThere === made ? null : goOnThere;
  /** Something else is looked at than what is done now. */
  const isElsewhere =
    own !== null &&
    madeThere !== null &&
    placeAfter(own.steps, madeThere).index !== own.place.index;
  const isAway = own !== null && (isListed || isElsewhere);
  const openList = () => {
    setListed(true);
    setLed(true);
  };
  const proposing = own !== null && isDeciding && (
    <Proposal
      before={own.pattern && { shape: own.planned.design.shape, pattern: own.pattern }}
      after={pattern && explained && { shape: explained.design.shape, pattern }}
      made={own.place.stitches}
      state={state}
      findings={entries}
      onFinding={goToFinding}
      onKeep={() => {
        setComparing(false);
        change(own.planned);
        returnToWork();
      }}
      onUse={() => {
        const offer = state === 'current' ? result?.offer : null;
        if (!offer) return;
        const { record, kept } = offer;
        follow(take(own.work, { content: present, record, kept }, offer.made));
        returnToWork();
      }}
      onLater={() => {
        setComparing(false);
        returnToWork();
      }}
      onList={openList}
    />
  );
  const { abbreviation } = seenDesign.generation.stitch;
  const lastStep = own?.steps.at(-1);
  const listed = useMemo((): Made | null => {
    if (hook === null || lastStep === undefined) return null;
    const isDone = made >= lastStep.first + lastStep.moves;
    return { line: isDone ? lines.length : lineOf(lines, hook), stitch: hook };
  }, [made, lastStep, hook, lines]);
  /** Where the other plan begins that there is for the rest, by the pattern in view. */
  const mark = useMemo((): LineMark | null => {
    // The lines are those of a plan that nothing else goes on from yet.
    if (!isDeciding || state === 'old' || made === 0 || listed === null) return null;
    return lines.length === 0 ? null : { line: listed.line, text: 'New plan from here' };
  }, [made, lines, state, isDeciding, listed]);
  const planned = seesNew ? undefined : own?.planned;
  const seenNames = useMemo(
    () => (planned === undefined ? names : partNames(planned.design.shape)),
    [planned, names],
  );
  /** The name of the part that a stitch in view is in. */
  const partAt = (stitch: number | null) =>
    stitch === null || model === null
      ? null
      : (seenNames[partOfStitch(model, stitch, seenNames.length)] ?? null);

  const placeOf = (stitch: number) => {
    const round = (model?.rounds.findLastIndex((first) => first <= stitch) ?? 0) + 1;
    const name = partAt(stitch);
    return name === null ? `Round ${round}` : `${name}, round ${round}`;
  };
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
            Show my stitch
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
        pattern={seenState === 'current' ? seen : null}
        sheet={sheet}
        onSave={() => downloadProject(creation)}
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
      case 'increases':
        return <IncreasesPanel content={content} onCommit={change} onClose={close} />;
      default:
        return (
          <WholePanel
            content={content}
            onOpen={(kind) => chooseTopic({ kind })}
            isBegun={begun > 0}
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
      data-tab={isCrochet ? (own === null || isAway ? 'pattern' : 'step') : undefined}
      data-led={isLed || undefined}
      data-detailed={isDetailed || undefined}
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
            {hasProposal && !isCrochet && (
              <span className="waits">
                <span className="visually-hidden">
                  {state === 'old'
                    ? ' (the new shape cannot be crocheted)'
                    : ' (a new plan for the rest is ready)'}
                </span>
              </span>
            )}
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
            onClose={close}
          />
        ) : (
          <PatternPanel
            design={seenDesign}
            pattern={seen}
            state={seenState}
            chosen={shownStitch}
            onChoose={isDeciding ? null : choose}
            onWalk={goOn}
            made={listed}
            mark={mark}
            isShown={own === null || isAway}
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
          {isDesign
            ? notice
            : own !== null &&
              hasProposal &&
              !isDeciding && (
                <PlanCard
                  state={state}
                  onOpen={() => {
                    setComparing(true);
                    returnToWork();
                  }}
                />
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
            pattern={seen}
            state={seenState}
            startsAt={startsAt}
            chosen={marked}
            upTo={stitchesMade === null ? null : stitchesMade - 1}
            hook={hook}
            selection={isDesign ? selection : null}
            parts={parts}
            wanted={seenState === 'old' ? shape : null}
            isHidden={isFlat}
            onChoose={(stitch) => pick(isChosen(stitch) ? null : stitch)}
            onWalk={shownAt === null ? null : goOn}
            onOpen={(stitch) => {
              if (!isDesign) return;
              pick(stitch);
              draw();
            }}
            onSeen={setLookingAt}
            sizes={sizes}
            view={view}
          />
          {isCrochet && shownStitch !== null && (
            <PlaceCard
              place={placeOf(shownStitch)}
              stitch={shownStitch}
              isOpen={isDetailed}
              onOpen={setDetailed}
            />
          )}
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
                (hasProposal && now !== null ? (
                  <>
                    <span>{formatCount(now.place.stitches)} stitches stay,</span>{' '}
                    <span>{formatCount(counted.stitches - now.place.stitches)} to come</span>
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
          ) : own === null ? (
            <AcceptPanel
              state={state}
              stitches={seen?.stitches ?? null}
              workedBy={workedBy(content)}
              findings={entries}
              onFinding={goToFinding}
              onAccept={accept}
            />
          ) : isAway ? (
            <Looking onHere={onHere} isDeciding={isDeciding} onReturn={returnToWork} />
          ) : (
            proposing || (
              <CrochetPanel
                {...own}
                part={partAt(hook)}
                abbreviation={abbreviation}
                isWithin={isWithin}
                onAskWithin={setWithin}
                onList={openList}
                onDone={() => {
                  if (step === undefined) return;
                  navigator.vibrate?.(20);
                  follow(goOnWith(own.work, step.first + step.moves));
                }}
                onBack={
                  own.work.made > 0 || own.work.jump?.to === 0
                    ? () => {
                        const { index, within } = own.place;
                        const from = own.steps[within > 0 ? index : index - 1]?.first ?? 0;
                        follow(takeBack(own.work, from));
                      }
                    : null
                }
                onWithin={(within) => {
                  if (step === undefined) return;
                  follow(goOnWith(own.work, step.first + within));
                  setWithin(true);
                }}
              />
            )
          )}
          {isCrochet && !isDeciding && shownStitch !== null && seen && (
            <StitchPanel
              place={placeOf(shownStitch)}
              pattern={seen}
              stitch={shownStitch}
              line={lines[lineOf(lines, shownStitch)]}
              onChoose={choose}
              unit={unit}
              onHere={isAway ? null : onHere}
              onClose={letGo}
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
  failed: 'Not saved in this browser. Save a copy to keep it.',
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

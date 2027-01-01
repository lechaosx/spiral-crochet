import { partNames } from '@spiral-crochet/core';
import { ArrowLeft, Download, Ellipsis, Eye, Magnet, PencilRuler } from 'lucide-react';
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
import { AcceptPanel } from '../crochet/AcceptPanel.tsx';
import { CrochetPanel, Looking } from '../crochet/CrochetPanel.tsx';
import { PlanCard, PlanNotice, Proposal } from '../crochet/Proposal.tsx';
import { movesBefore, placeAfter } from '../crochet/steps.ts';
import { useCrochet } from '../crochet/use-crochet.ts';
import { useWakeLock } from '../crochet/use-wake-lock.ts';
import { undo as back, commit, redo as forth, type History, startHistory } from '../history.ts';
import { Closeness } from '../object/Closeness.tsx';
import { CutControls, type CutPlace, planeOf, startingCut } from '../object/CutControls.tsx';
import { cutThrough } from '../object/cut.ts';
import { DifferenceLegend } from '../object/Legend.tsx';
import type { ObjectModel } from '../object/model.ts';
import { ObjectView } from '../object/ObjectView.tsx';
import { PlaceCard } from '../object/PlaceCard.tsx';
import { partOfStitch, stitchesOfParts } from '../object/parts.ts';
import { StitchPanel } from '../object/StitchPanel.tsx';
import type { ObjectScene } from '../object/scene.ts';
import { ViewPanel } from '../object/ViewPanel.tsx';
import { type Chosen, chosenIn, lineOf, samePlace, walk } from '../pattern/chosen.ts';
import type { Asked } from '../pattern/rest.ts';
import type { Finding } from '../pattern/summary.ts';
import { patternSheet } from '../pattern/text.ts';
import { explain } from '../pattern/wording.ts';
import { knownGauge } from '../projects/material.ts';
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
import { Help } from '../ui/Popup.tsx';
import { usePreferences } from '../ui/preferences.ts';
import { ThemeButton } from '../ui/ThemeButton.tsx';
import { useUndoKeys } from '../ui/use-undo-keys.ts';
import { useWalkKeys } from '../ui/use-walk-keys.ts';
import { Drawing } from './Drawing.tsx';
import { type FindingEntry, Findings, isUrgent, topicOf } from './Findings.tsx';
import { FromAbove } from './FromAbove.tsx';
import { Line } from './Line.tsx';
import { PartPanel, StartPanel } from './PartPanel.tsx';
import { Parts } from './Parts.tsx';
import type { LineMark, Made } from './PatternLines.tsx';
import { PatternPanel } from './PatternPanel.tsx';
import { PrintSheet } from './PrintSheet.tsx';
import { Sizes } from './Sizes.tsx';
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
  /** The live stitches as they were counted, until the plan for them is taken or not. */
  const [countedNow, setCountedNow] = useState<number | null>(null);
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
  const [proposed, setProposed] = useState<Shape | null>(null);
  /** The last edit would have changed what is begun. */
  const [isRefused, setRefused] = useState(false);
  /** The stitch that is looked at in Crochet. Once the work is begun, it is another than the next one. */
  const [chosen, setChosen] = useState<Chosen | null>(null);
  /** The list is open where it would take the place of the step. */
  const [isListed, setListed] = useState(false);
  /** The stitch that is furthest off is marked, as long as the object and what is chosen stay. */
  const [pointed, setPointed] = useState<{ model: ObjectModel; topic: Topic } | null>(null);
  /** What lies over the right column, which has room for one thing. */
  const [sheetOpen, setSheetOpen] = useState<'view' | 'details' | null>(null);
  const [hasDrawn, setDrawn] = useState(false);
  const [hasSpiral, setSpiral] = useState(false);
  const [cutPlace, setCutPlace] = useState<CutPlace | null>(null);
  const [hasExtras, setExtras] = useState(false);
  const [isCounting, setCounting] = useState(false);
  const [isComparing, setComparing] = useState(false);
  const [compared, setCompared] = useState<'after' | 'before'>('after');
  const [{ unit, hasRounds, isSnapping }, setPreferences] = usePreferences();
  const view = useRef<ObjectScene | null>(null);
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
  const { asked, latest, state, now } = useCrochet(content, work, countedNow);
  const { result, of: explained, isCurrent, pattern, hasFailed } = latest;
  const made = work?.made ?? 0;
  const toCompare = useMemo(
    (): Asked => ({ ...asked, work: asked.work && { ...asked.work, made } }),
    [asked, made],
  );

  // Another way to make the pattern numbers its stitches differently, so the choice keeps its place.
  const [patternBefore, setPatternBefore] = useState(pattern);
  if (pattern !== patternBefore) {
    setPatternBefore(pattern);
    const isOtherWay = pattern?.method !== patternBefore?.method;
    if (isOtherWay && pattern && patternBefore && chosen?.by === undefined && chosen) {
      setChosen({ stitch: samePlace(patternBefore.object, pattern.object, chosen.stitch) });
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
  // What is good to know about something else takes a line, and no more until it is asked for.
  const inPlace = entries.filter(
    (entry) => isUrgent(entry) || partIn(topicOf(entry.finding)) === part,
  );
  const open = inPlace.find(({ finding }) => keyOf(finding) === openFinding) ?? inPlace[0] ?? null;
  const right = useRef<HTMLElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const showFinding = useCallback((finding: Finding) => {
    setSheetOpen(null);
    flushSync(() => {
      setOpenFinding(keyOf(finding));
      setTopic(topicOf(finding));
      setStage('design');
    });
    // On a phone it is below the fields.
    right.current?.querySelector('.findings [aria-expanded="true"]')?.scrollIntoView();
  }, []);
  const chooseTopic = useCallback((next: Topic) => {
    setSheetOpen(null);
    setTopic(next);
  }, []);
  const choosePart = useCallback(
    (index: number) => chooseTopic({ kind: 'section', index }),
    [chooseTopic],
  );
  const proposal = open?.remedy?.shape === proposed ? proposed : null;

  /** What is crocheted, on the stage where that is what everything is about. */
  const own = isCrochet ? now : null;
  const hasProposal = now?.hasProposal === true;
  const isDeciding = own !== null && hasProposal && isComparing;
  const seesNew = isDeciding && compared === 'after' && state !== 'old';
  /** The pattern that is in view, and whether it holds. */
  const seen = own !== null && !seesNew ? own.pattern : pattern;
  const seenState = own !== null && !seesNew ? (seen === null ? 'updating' : 'current') : state;
  const seenDesign = own !== null && !seesNew ? own.planned.design : design;

  /** Null if it is of a shape from before the one that cannot be crocheted. */
  const counted = result?.pattern === pattern ? pattern : null;
  const around = counted?.around.length === count + 1 ? counted.around : null;
  const lines = useMemo(
    () => (hasRounds ? seen?.byRound : seen?.sections)?.flatMap((one) => one.lines) ?? [],
    [seen, hasRounds],
  );
  const shownStitch = useMemo(
    () => (seenState === 'old' ? null : chosen && seen && chosenIn(lines, chosen)),
    [seenState, chosen, seen, lines],
  );

  const cutPlane = useMemo(() => cutPlace && planeOf(cutPlace, startsAt), [cutPlace, startsAt]);
  const model = seen?.object ?? null;
  const cut = useMemo(
    () => cutPlane && model && { plane: cutPlane, edges: cutThrough(model, cutPlane) },
    [cutPlane, model],
  );
  const cutKind = cutPlace?.kind;
  const cutOpen = (kind: CutPlace['kind']) => {
    if (model === null) return;
    setCutPlace(startingCut(kind, model, startsAt, marked?.stitch ?? null, selection));
  };
  useEffect(() => {
    // It takes the front half away, which is open to view from the front alone.
    if (cutKind === 'along') view.current?.faceCut();
  }, [cutKind]);

  const stitchesMade = (seesNew ? own?.stitchesThen : own?.place.stitches) ?? null;
  /** The stitch at the hook, which is the last one once all are made. */
  const hook =
    stitchesMade === null || seen === null ? null : Math.min(stitchesMade, seen.stitches - 1);
  const step = own?.steps[own.place.index];
  const isFlat = isDesign && isDrawing;
  const kind = part === null ? (topic?.kind ?? 'whole') : part < 0 ? 'start' : 'part';
  // biome-ignore lint/correctness/useExhaustiveDependencies: a panel of another kind starts at its top
  useLayoutEffect(() => {
    // One of the two scrolls, which depends on the size of the window.
    right.current?.scrollTo(0, 0);
    right.current?.querySelector('.panel')?.scrollTo(0, 0);
  }, [kind]);
  const marked = useMemo(() => {
    if (isDesign) {
      if (model === null || pointed?.model !== model || pointed.topic !== topic) return null;
      return { stitch: model.furthest, stretch: { first: model.furthest, count: 1 } };
    }
    if (shownStitch !== null) {
      return { stitch: shownStitch.stitch, stretch: lines[lineOf(lines, shownStitch)].stitches };
    }
    if (hook === null) return null;
    return { stitch: hook, stretch: { first: step?.stitch ?? 0, count: step?.stitches ?? 0 } };
  }, [isDesign, model, pointed, topic, shownStitch, lines, hook, step]);
  const shownAt = isDesign ? null : (shownStitch?.stitch ?? null);
  const choose = useCallback((next: Chosen | null) => {
    setChosen(next);
    // The way back from another stitch is under the view, and the details are about that stitch.
    setSheetOpen((open) => (next !== null && open === 'details' ? open : null));
  }, []);
  const letGo = useCallback(() => choose(null), [choose]);
  const goOn = useCallback(
    (key: string) => {
      if (shownAt === null || model === null) return;
      const next = walk(model.stitches, shownAt, key, startsAt);
      if (next !== null) choose({ stitch: next });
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
      choose(stitch === null ? null : { stitch });
      return;
    }
    setPointed(null);
    chooseTopic(
      stitch === null || model === null
        ? null
        : { kind: 'section', index: partOfStitch(model, stitch, count) },
    );
  };

  const sheet = () => {
    if (seen !== null && seenState === 'current') {
      return patternSheet(seenDesign, seen, { hasRounds, unit });
    }
    return seenState === 'updating'
      ? 'The pattern is still being worked out. Print again in a moment.'
      : 'This shape has no pattern, because it cannot be crocheted as drawn.';
  };

  const drawing = {
    shape,
    selection,
    onSelect: setTopic,
    onPreview: previewShape,
    onCommit: commitShape,
    begun,
  };
  const isBusy = state === 'updating';
  const panel = {
    shape,
    around,
    isBusy,
    onPreview: previewShape,
    onCommit: commitShape,
    begun,
  };
  const gauge = knownGauge(content);

  const notice = hasProposal && work !== null && !(isDesign && state === 'old') && (
    <PlanNotice
      isCount={isSameObject(content, followed(work).content)}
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
    setSheetOpen(null);
    setDrawing(true);
  };
  const goToStage = (next: Stage) => {
    leaveField();
    setStage(next);
    setLed(false);
    setListed(false);
    setCounting(false);
    setSheetOpen(null);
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
    setCounting(false);
    setComparing(false);
    setCountedNow(null);
  };
  /** Goes a step on or back. A count that is still to be decided on goes along with the edge. */
  const move = (next: Work) => {
    follow(next);
    if (own === null || countedNow === null || next.plans !== own.work.plans) return;
    const { around } = placeAfter(own.steps, next.made);
    setCountedNow(Math.max(3, countedNow + around - own.place.around));
  };
  /** Moves that would be made if the stitch that is looked at was the next one. */
  const madeThere =
    own === null || isDeciding || shownStitch === null
      ? null
      : shownStitch.by === 'chain'
        ? 0
        : shownStitch.by === 'draw-closed'
          ? own.steps[own.steps.length - 1].first
          : movesBefore(own.steps, shownStitch.stitch);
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
      madeThen={own.stitchesThen}
      counted={countedNow}
      state={state}
      findings={entries}
      onFinding={goToFinding}
      onKeep={() => {
        setCountedNow(null);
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
    const [moves, last, stitch] = [made, lastStep, hook];
    if (moves >= last.first + last.moves) return { line: lines.length, stitch };
    if (last.kind === 'end' && moves === last.first) return { line: lines.length - 1, stitch };
    return { line: moves === 0 ? 0 : lineOf(lines, { stitch }), stitch };
  }, [made, lastStep, hook, lines]);
  /** Where the other plan begins that there is for the rest, by the pattern in view. */
  const mark = useMemo((): LineMark | null => {
    // The lines are those of a plan that nothing else goes on from yet.
    if (!isDeciding || state === 'old' || made === 0 || listed === null) return null;
    const text = compared === 'after' ? 'New plan from here' : 'Plan before from here';
    return lines.length === 0 ? null : { line: listed.line, text };
  }, [made, lines, state, isDeciding, compared, listed]);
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

  const about = (): ReactNode => {
    if (topic?.kind === 'yarn') return <YarnPanel content={content} onCommit={change} />;
    if (part === null) {
      return (
        <WholePanel content={content} asked={toCompare} isBegun={begun > 0} onCommit={change} />
      );
    }
    if (part < 0) return <StartPanel {...panel} start={pattern?.start ?? null} />;
    return (
      <PartPanel
        {...panel}
        settled={history.present.design.shape}
        keepBegun={keepBegun}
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
      data-tab={isCrochet ? (own === null || isAway ? 'pattern' : 'step') : undefined}
      data-led={isLed || undefined}
      onPointerDownCapture={(event) => {
        setRefused(false);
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
        {isDesign && (
          <HistoryButtons canUndo={canUndo} canRedo={canRedo} onUndo={undo} onRedo={redo} />
        )}
        <Chip
          entry={isDesign ? (urgent[0] ?? null) : null}
          count={urgent.length}
          onShow={showFinding}
        />
        <button
          ref={moreButton}
          type="button"
          className="icon quiet more-button"
          aria-expanded={hasExtras}
          onClick={() => setExtras(!hasExtras)}
        >
          <Ellipsis aria-hidden="true" />
          <span className="visually-hidden">View, name, colours and file</span>
        </button>
        <div className={`extras ${hasExtras ? 'open' : ''}`}>
          {!isFlat && (
            <button
              type="button"
              className="view-entry"
              onClick={() => {
                setExtras(false);
                // The entry goes with the menu, and the view gives the focus back to what had it.
                moreButton.current?.focus();
                setSheetOpen('view');
              }}
            >
              <Eye aria-hidden="true" />
              View
            </button>
          )}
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
            onClick={() => downloadProject(creation)}
          >
            <Download aria-hidden="true" />
            Export
          </button>
        </div>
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
            start={pattern?.start ?? null}
            findings={entries}
            isBusy={isBusy}
            begun={begun}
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
            sheet={sheet}
          />
        )}
      </aside>

      <main className="middle">
        {isDesign && (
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
                  onChange={(next) => {
                    setPlane(next);
                    setTypedSize(null);
                  }}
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
                {notice}
                <button type="button" className="done" onClick={() => setDrawing(false)}>
                  Done
                </button>
              </>
            ) : (
              <>
                <button type="button" className="edit" onClick={() => draw()}>
                  <PencilRuler aria-hidden="true" />
                  <span>
                    Edit<span className="rest"> drawing</span>
                  </span>
                </button>
                <button type="button" className="view-button" onClick={() => setSheetOpen('view')}>
                  View
                </button>
                <Help about="About the object">
                  <p>Drag to turn the object, and scroll or pinch to zoom.</p>
                  <p>Click a part to choose it, or double-click it to draw it.</p>
                  <p>Click a yellow size in a frame to type another one.</p>
                </Help>
                {notice}
              </>
            )}
          </div>
        )}
        <div className="mat">
          {isRefused && (
            <p className="mat-note refusal" role="status">
              That would change {names[begun - 1]}, which is crocheted, so it was not done.
            </p>
          )}
          <ObjectView
            pattern={seen}
            state={seenState}
            startsAt={startsAt}
            hasDrawn={hasDrawn}
            hasSpiral={hasSpiral}
            cut={cut}
            chosen={marked}
            upTo={stitchesMade === null ? null : stitchesMade - 1}
            hook={hook}
            selection={isDesign ? selection : null}
            parts={parts}
            wanted={seenState === 'old' ? shape : null}
            proposal={isDesign ? proposal : null}
            isHidden={isFlat}
            onChoose={pick}
            onWalk={shownAt === null ? null : goOn}
            onOpen={(stitch) => {
              if (!isDesign) return;
              pick(stitch);
              draw();
            }}
            onView={isCrochet ? () => setSheetOpen('view') : null}
            view={view}
          />
          {own !== null && hasProposal && (
            <PlanCard
              isOpen={isDeciding}
              state={state}
              shown={compared}
              onShow={setCompared}
              onOpen={() => {
                setComparing(true);
                returnToWork();
              }}
            />
          )}
          {isCrochet && shownStitch && model && (
            <PlaceCard
              part={partAt(shownStitch.stitch)}
              round={model.rounds.findLastIndex((first) => first <= shownStitch.stitch) + 1}
              stitch={shownStitch.stitch}
              onDetails={() => setSheetOpen('details')}
              onHere={isAway ? null : onHere}
              onLetGo={isAway ? null : letGo}
            />
          )}
          {isCrochet && <SavingStatus saving={saving} onSave={save} />}
          {isDesign && !isFlat && <Sizes shape={shape} part={part} onType={draw} />}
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
              typedSize={typedSize}
            />
          )}
        </div>
      </main>

      <aside ref={right} className="right" aria-label={isDesign ? 'What is chosen' : 'What to do'}>
        {isDesign ? (
          <>
            <div className="panel">
              <KeepDetailsOpen>
                <Fragment key={part ?? topic?.kind}>{about()}</Fragment>
              </KeepDetailsOpen>
            </div>
            <Findings
              entries={entries}
              closeness={
                counted && (
                  <Closeness
                    object={counted.object}
                    unit={unit}
                    onShow={isFlat ? null : () => setPointed({ model: counted.object, topic })}
                  />
                )
              }
              open={open}
              state={result === null ? 'none' : isCurrent ? 'current' : 'updating'}
              hasFailed={hasFailed}
              onRemedy={(next) => {
                setProposed(null);
                commitShape(next);
              }}
              proposed={proposal}
              onPropose={setProposed}
              onChoose={showFinding}
            />
          </>
        ) : own === null ? (
          <AcceptPanel
            state={state}
            hasPattern={seen !== null}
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
              isCounting={isCounting}
              onCounting={(next) => {
                setCounting(next);
                letGo();
                setComparing(false);
              }}
              onList={openList}
              onDone={() => {
                if (step === undefined) return;
                navigator.vibrate?.(20);
                move(goOnWith(own.work, step.first + step.moves));
              }}
              onBack={
                own.work.made > 0 || own.work.jump?.to === 0
                  ? () => {
                      const { index, within } = own.place;
                      const from = own.steps[within > 0 ? index : index - 1]?.first ?? 0;
                      move(takeBack(own.work, from));
                    }
                  : null
              }
              onWithin={(within) => {
                if (step === undefined) return;
                move(goOnWith(own.work, step.first + within));
                setCounting(true);
              }}
              counted={countedNow}
              onCounted={(count) => {
                setCountedNow(count);
                setCounting(false);
                setComparing(true);
                setCompared('after');
                returnToWork();
              }}
            />
          )
        )}
      </aside>

      {isCrochet && sheetOpen === 'details' && shownStitch && seen && (
        <StitchPanel
          pattern={seen}
          stitch={shownStitch.stitch}
          line={lines[lineOf(lines, { stitch: shownStitch.stitch })]}
          onChoose={choose}
          unit={unit}
          onClose={() => setSheetOpen(null)}
        />
      )}
      {sheetOpen === 'view' && (
        <ViewPanel
          views={[
            { label: 'Drawn shape over the stitches', isOn: hasDrawn, onChange: setDrawn },
            { label: 'Spiral', isOn: hasSpiral, onChange: setSpiral },
            {
              label: 'Cut open',
              isOn: cutPlace !== null,
              isDisabled: model === null,
              onChange: (isOn) => (isOn ? cutOpen('along') : setCutPlace(null)),
            },
            ...(isCrochet
              ? [
                  {
                    label: 'Split the pattern by round',
                    isOn: hasRounds,
                    onChange: (hasRounds: boolean) => setPreferences({ hasRounds }),
                  },
                ]
              : []),
          ]}
          onClose={() => setSheetOpen(null)}
        >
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
          {hasDrawn && model !== null && <DifferenceLegend model={model} unit={unit} />}
        </ViewPanel>
      )}

      {isDesign && (
        <footer className="bottom">
          <div className="totals">
            <p className={isBusy ? 'busy' : ''}>
              <strong>{counted === null ? '–' : counted.stitches.toLocaleString('en')}</strong>{' '}
              stitches
              <small>
                {counted === null
                  ? state === 'old'
                    ? 'no pattern for this shape'
                    : 'no pattern yet'
                  : hasProposal && now !== null
                    ? `${now.place.stitches.toLocaleString('en')} stay, ${(counted.stitches - now.place.stitches).toLocaleString('en')} to come`
                    : `${counted.object.rounds.length.toLocaleString('en')} times around`}
              </small>
            </p>
            <SavingStatus saving={saving} onSave={save} />
          </div>
          <Line
            pattern={pattern}
            state={state}
            startsAt={startsAt}
            names={names}
            part={part}
            onPart={choosePart}
          />
        </footer>
      )}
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

/** Says that there is something to do. Its room is there without it. */
const Chip = ({ entry, count, onShow }: ChipProps) => (
  <div className="chip">
    {entry && (
      <button
        type="button"
        className="quiet"
        title={[entry.title, entry.where].filter(Boolean).join(', ')}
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

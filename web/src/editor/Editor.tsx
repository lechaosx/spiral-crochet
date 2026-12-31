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
import { AcceptPanel } from '../crochet/AcceptPanel.tsx';
import { CrochetPanel, LookingAt } from '../crochet/CrochetPanel.tsx';
import { PlanCard, PlanNotice, Proposal } from '../crochet/Proposal.tsx';
import { movesBefore, placeAfter } from '../crochet/steps.ts';
import { useCrochet } from '../crochet/use-crochet.ts';
import { useWakeLock } from '../crochet/use-wake-lock.ts';
import { undo as back, commit, redo as forth, type History, startHistory } from '../history.ts';
import { CutControls, type CutPlace, planeOf, startingCut } from '../object/CutControls.tsx';
import { cutThrough } from '../object/cut.ts';
import { Ways } from '../object/Methods.tsx';
import { ObjectView } from '../object/ObjectView.tsx';
import { partOfStitch, stitchesOfParts } from '../object/parts.ts';
import { StitchPanel } from '../object/StitchPanel.tsx';
import { StitchSteps } from '../object/StitchSteps.tsx';
import type { ObjectScene } from '../object/scene.ts';
import { type Chosen, chosenIn, lineOf, samePlace, walk } from '../pattern/chosen.ts';
import type { Asked } from '../pattern/rest.ts';
import type { Finding } from '../pattern/summary.ts';
import { patternSheet } from '../pattern/text.ts';
import { useComparison } from '../pattern/use-comparison.ts';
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
import { type FindingEntry, Findings, FindingTitle, isUrgent, topicOf } from './Findings.tsx';
import { FromAbove } from './FromAbove.tsx';
import { Line, type Slider } from './Line.tsx';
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
import { gaugeText, materialText, YarnPanel } from './YarnPanel.tsx';

interface EditorProps {
  readonly project: Project;
  readonly storage: ProjectStorage;
  /** Goes straight to the drawing. */
  readonly startsDrawing: boolean;
}

type Stage = 'shape' | 'stitches' | 'crochet';
type Plane = SeenFrom | 'above';

const NONE: readonly FindingEntry[] = [];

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
    project.work !== null && !startsDrawing ? 'crochet' : 'shape',
  );
  /** What the shape is to be changed for led to it, from another stage. */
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
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [hasDrawn, setDrawn] = useState(false);
  const [hasSpiral, setSpiral] = useState(false);
  const [cutPlace, setCutPlace] = useState<CutPlace | null>(null);
  const [isUpTo, setUpTo] = useState(false);
  /** The choice is being dragged along the line. */
  const [isSliding, setSliding] = useState(false);
  /** Which of the two is in view where there is no room for both. */
  const [stitchTab, setStitchTab] = useState<'stitch' | 'pattern'>('pattern');
  /** The same while crocheting, where the list opens above what is to be done. */
  const [isListed, setListed] = useState(false);
  const [hasExtras, setExtras] = useState(false);
  /** A stitch other than the next one, while crocheting. */
  const [looked, setLooked] = useState<Chosen | null>(null);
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
  const both = useComparison(
    useMemo(
      (): Asked => ({ ...asked, work: asked.work && { ...asked.work, made } }),
      [asked, made],
    ),
    stage === 'stitches',
  );

  // Another way to make the pattern numbers its stitches differently, so the choice keeps its place.
  const [patternBefore, setPatternBefore] = useState(pattern);
  if (pattern !== patternBefore) {
    setPatternBefore(pattern);
    const isOtherWay = pattern?.method !== patternBefore?.method;
    if (isOtherWay && pattern && patternBefore && chosen !== null && chosen.by === undefined) {
      setChosen({ stitch: samePlace(patternBefore.object, pattern.object, chosen.stitch) });
    }
  }

  const begun = now?.begun ?? 0;
  const { present } = history;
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
  const [before] = history.past.slice(-1);
  const [after] = history.future;
  const isPossible = (next: ProjectContent | undefined) => {
    if (next === undefined) return false;
    const kept = allowed(next);
    return kept?.design.shape === next.design.shape && kept.startsAt === next.startsAt;
  };
  const canUndo = isHeld || isPossible(before);
  const canRedo = isPossible(after);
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
  const showFinding = useCallback((finding: Finding) => {
    setLooked(null);
    flushSync(() => {
      setOpenFinding(keyOf(finding));
      setTopic(topicOf(finding));
      setStage('shape');
    });
    // On a phone it is below the fields.
    right.current?.querySelector('.findings [aria-expanded="true"]')?.scrollIntoView();
  }, []);
  const choosePart = useCallback((index: number) => setTopic({ kind: 'section', index }), []);
  const proposal = open?.remedy?.shape === proposed ? proposed : null;

  const isShape = stage === 'shape';
  const isCrochet = stage === 'crochet';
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
  const wantedStitch = isCrochet ? looked : chosen;
  /** Chooses a stitch by anything but the pattern, which else would go from under the pointer. */
  const choose = useCallback(
    (next: Chosen | null) => {
      if (isCrochet) return setLooked(next);
      // Whoever has gone back to the pattern since reads on there.
      if (next !== null && chosen === null) setStitchTab('stitch');
      setChosen(next);
    },
    [isCrochet, chosen],
  );
  const shownStitch = useMemo(
    () => (seenState === 'old' ? null : wantedStitch && seen && chosenIn(lines, wantedStitch)),
    [seenState, wantedStitch, seen, lines],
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
    setCutPlace(startingCut(kind, model, startsAt, shownStitch?.stitch ?? null, selection));
    // Where there is no room for both, it is moved on the panel of the stitch.
    setStitchTab('stitch');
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
  const isFlat = isShape && isDrawing;
  const kind = !isShape
    ? stage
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
  const marked = useMemo(() => {
    if (isShape) return null;
    if (shownStitch !== null) {
      return { stitch: shownStitch.stitch, stretch: lines[lineOf(lines, shownStitch)].stitches };
    }
    if (hook === null) return null;
    return { stitch: hook, stretch: { first: step?.stitch ?? 0, count: step?.stitches ?? 0 } };
  }, [isShape, shownStitch, lines, hook, step]);
  const shownAt = shownStitch?.stitch ?? null;
  const goOn = useCallback(
    (key: string) => {
      if (shownAt === null || model === null) return;
      const next = walk(model.stitches, shownAt, key, startsAt);
      if (next !== null) choose({ stitch: next });
    },
    [shownAt, model, startsAt, choose],
  );
  const letGo = useCallback(() => choose(null), [choose]);
  useWalkKeys(isShape || shownAt === null ? null : goOn, letGo);
  const slider = useMemo(
    (): Slider => ({
      onStitch: (stitch) => choose({ stitch }),
      onHold: setSliding,
      onWalk: goOn,
      onLetGo: letGo,
    }),
    [goOn, letGo, choose],
  );
  /** The stitches of each part, where parts are what is chosen. */
  const parts = useMemo(
    () => (isShape && model !== null ? stitchesOfParts(model, count) : null),
    [isShape, model, count],
  );
  const pick = (stitch: number | null) => {
    leaveField();
    if (!isShape) {
      if (seenState !== 'old' && !isDeciding) choose(stitch === null ? null : { stitch });
      return;
    }
    setTopic(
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

  const notice = hasProposal && work !== null && !(isShape && state === 'old') && (
    <PlanNotice
      isCount={isSameObject(content, followed(work).content)}
      onLook={() => goToStage('crochet')}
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
    setLooked(null);
    setCounting(false);
    // Whoever has just changed the shape wants to see what that comes to.
    if (next === 'crochet' && stage !== 'crochet') setComparing(hasProposal);
  };
  const goToFinding = (finding: Finding | null) => {
    if (finding) showFinding(finding);
    else goToStage('shape');
    setLed(true);
  };
  const accept = () => {
    const offer = state === 'current' ? result?.offer : null;
    if (!offer) return;
    setWork(take(null, { content: present, record: offer.record, kept: null }, 0));
    // Otherwise the browser may clear what it holds when it runs out of room.
    void navigator.storage?.persist?.();
  };
  /** Goes on from another place, where nothing that was said about the one before holds. */
  const follow = (next: Work) => {
    setWork(next);
    setLooked(null);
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
  const placeThere =
    own === null || madeThere === null || madeThere === own.work.made
      ? null
      : placeAfter(own.steps, madeThere);
  const isElsewhere = placeThere !== null && placeThere.index !== own?.place.index;
  const instead = (): ReactNode => {
    if (own === null) return null;
    if (isDeciding) {
      return (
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
          }}
          onUse={() => {
            const offer = state === 'current' ? result?.offer : null;
            if (!offer) return;
            const { record, kept } = offer;
            follow(take(own.work, { content: present, record, kept }, offer.made));
          }}
        />
      );
    }
    if (placeThere === null || madeThere === null) return null;
    return (
      <LookingAt
        steps={own.steps}
        place={placeThere}
        isElsewhere={isElsewhere}
        abbreviation={abbreviation}
        onHere={() => follow(jumpTo(own.work, madeThere))}
        onReturn={() => setLooked(null)}
      />
    );
  };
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
    if (now === null || !now.hasProposal || now.work.made === 0 || lines.length === 0) return null;
    // The lines are those of a plan that nothing else goes on from yet.
    if (state === 'old') return null;
    if (isCrochet) {
      const text = compared === 'after' ? 'New plan from here' : 'Plan before from here';
      return isDeciding && listed !== null ? { line: listed.line, text } : null;
    }
    const line = lineOf(lines, { stitch: now.stitchesThen });
    return { line, text: 'New plan from here' };
  }, [now, lines, state, isCrochet, isDeciding, compared, listed]);
  const planned = own?.planned;
  const plannedNames = useMemo(
    () => (planned === undefined ? [] : partNames(planned.design.shape)),
    [planned],
  );

  const about = (): ReactNode => {
    if (topic?.kind === 'yarn') return <YarnPanel content={content} onCommit={change} />;
    if (part === null) {
      return (
        <WholePanel content={content} isBegun={begun > 0} onPreview={setHeld} onCommit={change} />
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
      data-looking={isElsewhere || undefined}
      data-tab={isCrochet ? (isListed ? 'pattern' : 'stitch') : stitchTab}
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
          <button type="button" aria-pressed={isShape} onClick={() => goToStage('shape')}>
            Shape
          </button>
          <button
            type="button"
            aria-pressed={stage === 'stitches'}
            onClick={() => goToStage('stitches')}
          >
            Stitches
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
        <HistoryButtons canUndo={canUndo} canRedo={canRedo} onUndo={undo} onRedo={redo} />
        <Chip entry={urgent[0] ?? null} count={urgent.length} onShow={showFinding} />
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
            onClick={() => downloadProject(creation)}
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
            onChoose={isDeciding ? null : isCrochet ? setLooked : setChosen}
            onWalk={goOn}
            made={listed}
            mark={mark}
            isShown={isCrochet ? isListed : stitchTab === 'pattern'}
            ways={
              !isCrochet && (
                <Ways
                  method={design.generation.method}
                  onChange={chooseMethod}
                  both={both}
                  pattern={pattern}
                  design={design}
                  unit={unit}
                />
              )
            }
            sheet={sheet}
          />
        )}
      </aside>

      <main className="middle">
        {!isCrochet && (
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
            ) : isShape ? (
              <>
                <button type="button" className="edit" onClick={() => draw()}>
                  <PencilRuler aria-hidden="true" />
                  <span>
                    Edit<span className="rest"> drawing</span>
                  </span>
                </button>
                <Help about="About the object">
                  <p>Drag to turn the object, and scroll or pinch to zoom.</p>
                  <p>Click a part to choose it, or double-click it to draw it.</p>
                  <p>Click a yellow size in a frame to type another one.</p>
                </Help>
                {notice}
              </>
            ) : (
              <>
                <button type="button" aria-pressed={hasDrawn} onClick={() => setDrawn(!hasDrawn)}>
                  Drawn shape
                </button>
                <button
                  type="button"
                  aria-pressed={hasSpiral}
                  onClick={() => setSpiral(!hasSpiral)}
                >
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
            hasDrawn={stage === 'stitches' && hasDrawn}
            hasSpiral={stage === 'stitches' && hasSpiral}
            cut={stage === 'stitches' ? cut : null}
            chosen={marked}
            upTo={stitchesMade === null ? (isUpTo ? shownAt : null) : stitchesMade - 1}
            hook={hook}
            isHeld={isSliding}
            selection={isShape ? selection : null}
            parts={parts}
            wanted={seenState === 'old' ? shape : null}
            proposal={isShape ? proposal : null}
            isHidden={isFlat}
            onChoose={pick}
            onWalk={goOn}
            onOpen={(stitch) => {
              if (!isShape) return;
              pick(stitch);
              draw();
            }}
            view={view}
          />
          {own !== null && hasProposal && (
            <PlanCard
              isOpen={isDeciding}
              state={state}
              shown={compared}
              onShow={setCompared}
              onOpen={(isOpen) => {
                setComparing(isOpen);
                setLooked(null);
              }}
            />
          )}
          {isShape && !isFlat && <Sizes shape={shape} part={part} onType={draw} />}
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

      {stage === 'stitches' && (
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
        data-led={isLed || undefined}
        aria-label={isShape ? 'What is chosen' : isCrochet ? 'What to do' : 'The chosen stitch'}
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
              proposed={proposal}
              onPropose={setProposed}
              onChoose={showFinding}
            />
          </>
        ) : own !== null ? (
          <CrochetPanel
            {...own}
            abbreviation={abbreviation}
            instead={instead()}
            isElsewhere={isElsewhere}
            isCounting={isCounting}
            onCounting={(next) => {
              setCounting(next);
              setLooked(null);
              setComparing(false);
            }}
            isListed={isListed}
            onListed={setListed}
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
            }}
          />
        ) : isCrochet ? (
          <AcceptPanel
            pattern={pattern}
            state={state}
            material={`${materialText(content.material)}, ${gaugeText(content, unit)}`}
            findings={entries}
            onFinding={goToFinding}
            onAccept={accept}
          />
        ) : (
          <>
            <div className="panel">
              <StitchPanel
                pattern={pattern}
                chosen={shownStitch}
                line={shownStitch && (lines[lineOf(lines, { stitch: shownStitch.stitch })] ?? null)}
                onChoose={choose}
                unit={unit}
                isOld={state === 'old'}
              >
                <Attention entries={urgent} onShow={goToFinding} />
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
          </>
        )}
      </aside>

      <footer className="bottom">
        <div className="totals">
          {own !== null ? (
            <p>
              <strong>{own.place.stitches.toLocaleString('en')}</strong> of{' '}
              {own.total.toLocaleString('en')}
              <small>{(own.total - own.place.stitches).toLocaleString('en')} stitches to go</small>
            </p>
          ) : hasProposal && now !== null && counted !== null ? (
            <p className={isBusy ? 'busy' : ''}>
              <strong>{counted.stitches.toLocaleString('en')}</strong> stitches
              <small>
                {now.place.stitches.toLocaleString('en')} stay,{' '}
                {(counted.stitches - now.place.stitches).toLocaleString('en')} to come
              </small>
            </p>
          ) : isShape || isCrochet || pattern === null ? (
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
                onChoose={choose}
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
          pattern={seen}
          state={seenState}
          startsAt={startsAt}
          names={own !== null && !seesNew ? plannedNames : names}
          // The list of parts has the same marks.
          findings={own === null && !isShape ? entries : NONE}
          part={isShape ? part : null}
          onPart={isShape ? choosePart : null}
          stitch={isShape ? null : (shownAt ?? stitchesMade)}
          made={stitchesMade}
          slider={isShape || isDeciding ? null : slider}
        />
      </footer>
      <PrintSheet sheet={sheet} />
    </div>
  );
}

interface AttentionProps {
  readonly entries: readonly FindingEntry[];
  readonly onShow: (finding: Finding) => void;
}

/** What keeps the object from being crocheted as it is drawn, and leads to where that is set right. */
const Attention = ({ entries, onShow }: AttentionProps) =>
  entries.length > 0 && (
    <ul className="attention" aria-label="What needs attention">
      {entries.map((entry, i) => (
        <li key={i}>
          <button type="button" className="quiet" onClick={() => onShow(entry.finding)}>
            <WeightIcon weight={entry.weight} />
            <FindingTitle {...entry} />
          </button>
        </li>
      ))}
    </ul>
  );

interface ChipProps {
  /** The weightiest one. */
  readonly entry: FindingEntry | null;
  readonly count: number;
  readonly onShow: (finding: Finding) => void;
}

/** Says in every stage that there is something to do. Its room is there without it. */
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

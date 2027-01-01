import { LocateFixed } from 'lucide-react';
import { type KeyboardEvent, memo, type RefObject, useEffect, useRef, useState } from 'react';
import type { Selection } from '../editor/selection.ts';
import { ShowAllButton, ViewButtons } from '../editor/sheet.tsx';
import type { PatternState, PatternSummary } from '../pattern/summary.ts';
import type { ProjectContent } from '../projects/project.ts';
import { usePreferences } from '../ui/preferences.ts';
import { isCutAway } from './cut.ts';
import { StitchLegend } from './Legend.tsx';
import { middleOf } from './model.ts';
import type { ObjectScene, Sight, Tags } from './scene.ts';
import type { Seen } from './viewpoint.ts';

interface ObjectViewProps {
  /** The last pattern that could be made. */
  readonly pattern: PatternSummary | null;
  readonly state: PatternState;
  readonly startsAt: ProjectContent['startsAt'];
  readonly hasDrawn: boolean;
  readonly hasSpiral: boolean;
  readonly cut: Sight['cut'];
  readonly chosen: Sight['chosen'];
  readonly upTo: Sight['upTo'];
  /** The stitch at the hook, which is kept in view from close by. */
  readonly hook: number | null;
  readonly selection: Selection | null;
  readonly parts: Sight['parts'];
  readonly wanted: Sight['wanted'];
  readonly proposal: Sight['proposal'];
  /** It keeps the way it is turned while something else is in its place. */
  readonly isHidden: boolean;
  readonly onChoose: (stitch: number | null) => void;
  /** Goes on from the chosen stitch in the direction of an arrow key. Null where it stays. */
  readonly onWalk: ((key: string) => void) | null;
  /** For a double click. */
  readonly onOpen: (stitch: number) => void;
  /** Opens the ways to show it, where that is done from here. */
  readonly onView: (() => void) | null;
  /** Gives others the scene, to turn it. */
  readonly view: RefObject<ObjectScene | null>;
}

/** The object in 3D. Dragging turns it, and a click chooses. */
export const ObjectView = memo(function ObjectView(props: ObjectViewProps) {
  const { pattern, state, startsAt, hasDrawn, hasSpiral, cut, chosen, selection, parts } = props;
  const { wanted, proposal } = props;
  const { upTo, hook, isHidden, onChoose, onWalk, onOpen, onView, view } = props;
  const [{ theme }] = usePreferences();
  const model = pattern?.object ?? null;
  const isOld = state === 'old';

  const host = useRef<HTMLDivElement>(null);
  const start = useRef<HTMLSpanElement>(null);
  const marker = useRef<HTMLSpanElement>(null);
  const [wantedLine, proposalLine] = [useRef<SVGPathElement>(null), useRef<SVGPathElement>(null)];
  /** The stitch that was pointed at on the object, which is in view already. */
  const pointedAt = useRef<number | null>(null);
  const [seen, setSeen] = useState<Seen>('front');
  const { scene, status } = useScene(
    host,
    { start, chosen: marker, wanted: wantedLine, proposal: proposalLine },
    {
      onChoose: (stitch) => {
        pointedAt.current = stitch;
        onChoose(stitch);
      },
      onOpen,
      onSeen: setSeen,
    },
  );
  view.current = scene;

  useEffect(() => {
    if (scene === null || model === null || isHidden) return;
    scene.show({
      ...{ model, hasDrawn, hasSpiral, cut, isOld },
      ...{ chosen, upTo, selection, parts },
      ...{ wanted, proposal, startsAt },
    });
  }, [
    scene,
    model,
    hasDrawn,
    hasSpiral,
    cut,
    isOld,
    isHidden,
    chosen,
    upTo,
    selection,
    parts,
    wanted,
    proposal,
    startsAt,
  ]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the theme decides the colours
  useEffect(() => scene?.repaint(), [scene, theme]);
  const stitch = chosen?.stitch ?? null;
  /** Another shape can move the choice, and that is no reason to turn the object under an edit. */
  const stitchOf = useRef(model);
  useEffect(() => {
    const isMoved = stitchOf.current !== model;
    stitchOf.current = model;
    if (scene === null || stitch === null || stitch === hook || isMoved) return;
    if (stitch !== pointedAt.current) {
      if (hook === null) scene.reveal(stitch);
      else scene.approach(stitch, false);
    }
    pointedAt.current = null;
  }, [scene, stitch, hook, model]);
  const isAtHook = useRef(false);
  const isLookingAway = stitch !== hook;
  useEffect(() => {
    if (scene === null || model === null || isHidden) return;
    if (hook === null) {
      if (isAtHook.current) scene.showAll();
    } else if (!isLookingAway) scene.approach(hook, !isAtHook.current);
    isAtHook.current = hook !== null;
  }, [scene, model, hook, isHidden, isLookingAway]);

  const press = (event: KeyboardEvent) => {
    if (scene === null || event.ctrlKey || event.metaKey || event.altKey) return;
    const steps: Record<string, readonly [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, 1],
      ArrowDown: [0, -1],
    };
    const step = steps[event.key];
    if (step !== undefined) {
      if (event.shiftKey) scene.move(step[0] * 0.08, step[1] * 0.08);
      else if (stitch !== null && onWalk) onWalk(event.key);
      else scene.turn(step[0] * 0.2, step[1] * 0.15);
    } else if (event.key === '+' || event.key === '=') scene.zoom(1.25);
    else if (event.key === '-') scene.zoom(0.8);
    else if (event.key === '0') scene.showAll();
    else if (event.key === 'Escape') onChoose(null);
    else return;
    event.preventDefault();
  };

  return (
    <section
      className="object-view"
      aria-label="Object"
      aria-busy={state === 'updating'}
      hidden={isHidden}
    >
      <div
        ref={host}
        className="turntable"
        role="application"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: keys turn the object
        tabIndex={0}
        aria-label="The object in 3D. Arrow keys turn it, or go from the chosen stitch to the next. Together with Shift they move it. Plus and minus zoom, 0 goes back to the front."
        onKeyDown={press}
      >
        <span ref={start} className="flag start-flag" hidden>
          Start
        </span>
        <span ref={marker} className="flag stitch-flag" hidden />
        <svg className="outlines" aria-hidden="true">
          <path ref={wantedLine} className="wanted" />
          <path ref={proposalLine} className="fixed" />
        </svg>
      </div>
      {onView === null ? (
        scene !== null &&
        model !== null && <ViewButtons onZoom={scene.zoom} onShowAll={scene.showAll} />
      ) : (
        <div className="views">
          {/* One at a time leads to where the view is not, in the same place. */}
          {scene !== null &&
            (hook !== null && seen !== 'near' ? (
              <button
                type="button"
                className="icon"
                title="Show where the hook is"
                onClick={() => scene.approach(hook, true)}
              >
                <LocateFixed aria-hidden="true" />
                <span className="visually-hidden">Show where the hook is</span>
              </button>
            ) : (
              seen !== 'front' && <ShowAllButton onClick={scene.showAll} />
            ))}
          <button type="button" className="view-button" onClick={onView}>
            View
          </button>
        </div>
      )}
      {scene !== null && pattern && model && !isOld && onView === null && (
        <StitchLegend
          model={model}
          startsAt={startsAt}
          abbreviation={pattern.stitch.abbreviation}
        />
      )}
      {cut && chosen && model && isCutAway(cut.plane, middleOf(model, chosen.stitch)) && (
        <p className="mat-note">The chosen stitch is in the part that is cut away.</p>
      )}
      {isOld && model !== null && onView === null && (
        <p className="mat-note old-note" role="status">
          The dashed shape cannot be crocheted. The stitches are from before the change.
        </p>
      )}
      {model === null && state !== 'updating' && onView === null && (
        <p className="mat-note">The object appears here once the shape can be crocheted.</p>
      )}
      {scene === null && status === 'fine' && model !== null && (
        <p className="mat-note waiting">Getting the object ready…</p>
      )}
      {status === 'impossible' && (
        <p className="mat-note" role="status">
          This browser cannot draw in 3D, because WebGL is switched off or missing. The drawing and
          the pattern work without it.
        </p>
      )}
      {status === 'missing' && (
        <p className="mat-note" role="status">
          The 3D view could not be loaded. Reload the page once you are online. Everything else
          works.
        </p>
      )}
    </section>
  );
});

interface Answers {
  readonly onChoose: (stitch: number | null) => void;
  readonly onOpen: (stitch: number) => void;
  readonly onSeen: (seen: Seen) => void;
}

/**
 * Makes the scene as soon as its place on the page is in view. What draws in 3D is only loaded then.
 */
function useScene(
  host: RefObject<HTMLDivElement | null>,
  over: { readonly [Name in keyof Tags]: RefObject<Tags[Name] | null> },
  answers: Answers,
) {
  const [scene, setScene] = useState<ObjectScene | null>(null);
  const [status, setStatus] = useState<'fine' | 'missing' | 'impossible'>('fine');
  const latest = useRef(answers);
  latest.current = answers;
  const places = useRef(over);
  useEffect(() => {
    const element = host.current;
    const { start, chosen, wanted, proposal } = places.current;
    if (!element || !start.current || !chosen.current) return;
    if (!wanted.current || !proposal.current) return;
    const tags: Tags = {
      ...{ start: start.current, chosen: chosen.current },
      ...{ wanted: wanted.current, proposal: proposal.current },
    };
    let made: ObjectScene | null = null;
    let isGone = false;
    const make = async () => {
      const loaded = await import('./scene.ts').catch(() => null);
      if (isGone) return;
      if (loaded === null) return setStatus('missing');
      try {
        made = loaded.createScene(
          element,
          tags,
          (stitch) => latest.current.onChoose(stitch),
          (stitch) => latest.current.onOpen(stitch),
          (seen) => latest.current.onSeen(seen),
        );
        setScene(made);
      } catch {
        setStatus('impossible');
      }
    };
    const observer = new ResizeObserver(() => {
      if (element.clientWidth === 0) return;
      observer.disconnect();
      void make();
    });
    observer.observe(element);
    return () => {
      isGone = true;
      observer.disconnect();
      made?.dispose();
      setScene(null);
    };
  }, [host]);
  return { scene, status };
}

import { Maximize, Minus, Plus, Spline } from 'lucide-react';
import {
  type KeyboardEvent,
  memo,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Selection } from '../editor/selection.ts';
import { type Chosen, lineOf } from '../pattern/chosen.ts';
import type { Line, PatternSummary } from '../pattern/summary.ts';
import type { ProjectContent } from '../projects/project.ts';
import { Choice, Select } from '../ui/fields.tsx';
import { usePreferences } from '../ui/preferences.ts';
import { CutControls, type CutPlace, planeOf, startingCut } from './CutControls.tsx';
import { cutThrough } from './cut.ts';
import { DifferenceLegend, StitchLegend } from './Legend.tsx';
import { StitchBar } from './StitchBar.tsx';
import type { ObjectScene, Picture } from './scene.ts';

interface ObjectViewProps {
  /** The last pattern that could be made. */
  readonly pattern: PatternSummary | null;
  /** The instructions the way they are listed. */
  readonly lines: readonly Line[];
  readonly state: 'current' | 'updating' | 'old';
  readonly startsAt: ProjectContent['startsAt'];
  readonly selection: Selection | null;
  /** One of the stitches of the pattern. */
  readonly chosen: Chosen | null;
  readonly onChoose: (chosen: Chosen | null) => void;
  /** Goes to the pattern where it is not beside the object. */
  readonly onShowPattern: () => void;
}

const LEFT_OUT = 'Stretch, drape, stuffing and corners that soften are not shown.';

const ABOUT: Record<Picture, string> = {
  stitches: `The stitches, where their counts and size put them. ${LEFT_OUT}`,
  drawn: 'The shape the way you drew it, without stitches.',
  both: `The stitches, and the shape you drew as lines. ${LEFT_OUT}`,
  difference: LEFT_OUT,
};

export const ObjectView = memo(function ObjectView(props: ObjectViewProps) {
  const { pattern, lines, state, startsAt, selection, chosen, onChoose, onShowPattern } = props;
  const [{ unit }] = usePreferences();
  const [picture, setPicture] = useState<Picture>('stitches');
  const [hasSpiral, setSpiral] = useState(false);
  const [cut, setCut] = useState<CutPlace | null>(null);
  const model = pattern?.object ?? null;
  const isOld = state === 'old';

  const host = useRef<HTMLDivElement>(null);
  const start = useRef<HTMLSpanElement>(null);
  const marker = useRef<HTMLSpanElement>(null);
  /** The stitch that was pointed at on the object, which is in view already. */
  const pointedAt = useRef<number | null>(null);
  const { scene, status } = useScene(host, start, marker, (stitch) => {
    pointedAt.current = stitch;
    onChoose(stitch === null ? null : { stitch });
  });

  const plane = useMemo(() => cut && planeOf(cut, startsAt), [cut, startsAt]);
  const shownCut = useMemo(
    () => plane && model && { plane, edges: cutThrough(model, plane) },
    [plane, model],
  );
  useEffect(() => {
    if (scene === null || model === null) return;
    scene.show({
      model,
      picture,
      hasSpiral,
      cut: shownCut,
      chosen: chosen && {
        stitch: chosen.stitch,
        stretch: lines[lineOf(lines, chosen)].stitches,
      },
      selection,
      isOld,
    });
  }, [scene, model, lines, picture, hasSpiral, shownCut, chosen, selection, isOld]);
  const cutKind = cut?.kind;
  useEffect(() => {
    // It takes the front half away, which is open to view from the front alone.
    if (cutKind === 'along') scene?.faceCut();
  }, [scene, cutKind]);
  const stitch = chosen?.stitch ?? null;
  /** Another shape can move the choice, and that is no reason to turn the object under an edit. */
  const stitchOf = useRef(model);
  useEffect(() => {
    const isMoved = stitchOf.current !== model;
    stitchOf.current = model;
    if (scene === null || stitch === null || isMoved) return;
    if (stitch !== pointedAt.current) scene.reveal(stitch);
    pointedAt.current = null;
  }, [scene, stitch, model]);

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
      else scene.turn(step[0] * 0.2, step[1] * 0.15);
    } else if (event.key === '+' || event.key === '=') scene.zoom(1.25);
    else if (event.key === '-') scene.zoom(0.8);
    else if (event.key === '0') scene.showAll();
    else if (event.key === 'Escape') onChoose(null);
    else return;
    event.preventDefault();
  };
  const button = (label: string, icon: ReactNode, onClick: () => void) => (
    <button type="button" className="icon" title={label} onClick={onClick}>
      {icon}
      <span className="visually-hidden">{label}</span>
    </button>
  );

  return (
    <section className="object-view" aria-label="Object" aria-busy={state === 'updating'}>
      <div className="object-head">
        <Choice<Picture>
          label="Show"
          isLabelHidden
          value={picture}
          options={[
            { value: 'stitches', label: 'Stitches' },
            { value: 'drawn', label: 'Drawn' },
            { value: 'both', label: 'Both' },
            { value: 'difference', label: 'Difference' },
          ]}
          onChange={setPicture}
        />
        <div className="object-options">
          <button type="button" aria-pressed={hasSpiral} onClick={() => setSpiral(!hasSpiral)}>
            <Spline aria-hidden="true" />
            Spiral
          </button>
          <Select
            label="Cut open"
            value={cut?.kind ?? 'none'}
            options={[
              ['none', 'Not cut'],
              ['across', 'Cut across'],
              ['along', 'Cut lengthwise'],
            ]}
            onChange={(kind) =>
              setCut(
                kind === 'none' || model === null
                  ? null
                  : startingCut(kind, model, startsAt, stitch, selection),
              )
            }
          />
        </div>
      </div>
      <div className="object-picture">
        <div
          ref={host}
          className="turntable"
          role="application"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: keys turn the object
          tabIndex={0}
          aria-label="The object in 3D. Arrow keys turn it, and move it together with Shift. Plus and minus zoom, 0 goes back to the front."
          onKeyDown={press}
        >
          <span ref={start} className="tag start-tag" hidden>
            Start
          </span>
          <span ref={marker} className="tag stitch-tag" hidden />
        </div>
        {scene !== null && model !== null && (
          <>
            <div className="object-tools">
              {button('Zoom in', <Plus aria-hidden="true" />, () => scene.zoom(1.25))}
              {button('Zoom out', <Minus aria-hidden="true" />, () => scene.zoom(0.8))}
              {button('Show all of it from the front', <Maximize aria-hidden="true" />, () =>
                scene.showAll(),
              )}
            </div>
            {pattern && picture !== 'drawn' && picture !== 'difference' && !isOld && (
              <StitchLegend startsAt={startsAt} abbreviation={pattern.stitch.abbreviation} />
            )}
          </>
        )}
        {isOld && model !== null && (
          <p className="outdated" role="status">
            This is the object of the last shape that worked, not of the one on the drawing.
          </p>
        )}
        {model === null && state !== 'updating' && (
          <p className="empty">The object appears here once the shape can be crocheted.</p>
        )}
        {scene === null && status === 'fine' && model !== null && (
          <p className="empty waiting">Getting the object ready…</p>
        )}
        {status === 'impossible' && (
          <p className="empty" role="status">
            This browser cannot draw in 3D, because WebGL is switched off or missing. The drawing,
            the pattern and the steps along the spiral work without it.
          </p>
        )}
        {status === 'missing' && (
          <p className="empty" role="status">
            The 3D view could not be loaded. Reload the page once you are online. Everything else
            works.
          </p>
        )}
      </div>
      {scene !== null && model !== null && (
        <div className="object-notes">
          {picture === 'difference' && (
            <DifferenceLegend model={model} unit={unit} onChoose={isOld ? null : onChoose} />
          )}
          <p>
            {ABOUT[picture]}
            {hasSpiral && ' The line follows the work of a right-handed crocheter from its start.'}
          </p>
        </div>
      )}
      {cut !== null && model !== null && (
        <CutControls
          cut={cut}
          edges={shownCut?.edges ?? null}
          plane={plane}
          model={model}
          startsAt={startsAt}
          unit={unit}
          onChange={setCut}
          onFace={() => scene?.faceCut()}
        />
      )}
      {pattern !== null && (
        <StitchBar pattern={pattern} isOld={isOld} chosen={chosen} onChoose={onChoose} unit={unit}>
          {chosen !== null && (
            <button type="button" className="go-to" onClick={onShowPattern}>
              Find it in the pattern
            </button>
          )}
        </StitchBar>
      )}
    </section>
  );
});

/**
 * Makes the scene as soon as its place on the page is in view. What draws in 3D is only loaded then.
 */
function useScene(
  host: React.RefObject<HTMLDivElement | null>,
  start: React.RefObject<HTMLSpanElement | null>,
  chosen: React.RefObject<HTMLSpanElement | null>,
  onChoose: (stitch: number | null) => void,
) {
  const [scene, setScene] = useState<ObjectScene | null>(null);
  const [status, setStatus] = useState<'fine' | 'missing' | 'impossible'>('fine');
  const latest = useRef(onChoose);
  latest.current = onChoose;
  useEffect(() => {
    const element = host.current;
    if (element === null || start.current === null || chosen.current === null) return;
    const tags = { start: start.current, chosen: chosen.current };
    let made: ObjectScene | null = null;
    let isGone = false;
    const make = async () => {
      const loaded = await import('./scene.ts').catch(() => null);
      if (isGone) return;
      if (loaded === null) return setStatus('missing');
      try {
        made = loaded.createScene(element, tags, (stitch) => latest.current(stitch));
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
  }, [host, start, chosen]);
  return { scene, status };
}

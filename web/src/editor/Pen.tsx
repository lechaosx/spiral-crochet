import type { SideCurve } from '@spiral-crochet/core';
import { ArrowLeft, Magnet } from 'lucide-react';
import { type KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { undo as back, commit, redo as forth, type History, startHistory } from '../history.ts';
import { newProject, type Project } from '../projects/project.ts';
import { drawnFromScratch } from '../projects/starting-shapes.ts';
import type { ProjectStorage } from '../projects/storage.ts';
import { keepUnfinished, unfinishedPoints } from '../projects/unfinished.ts';
import { sketchOf } from '../shape/nodes.ts';
import { drawnObject, LEAST_STEP, lengthTo, nextPoint, type PenPoint } from '../shape/pen.ts';
import { type Bounds, roundStep, snapPoint } from '../shape/view.ts';
import { LONGEST, lengthExample, refuseLength } from '../ui/fields.tsx';
import { HistoryButtons } from '../ui/HistoryButtons.tsx';
import { usePreferences } from '../ui/preferences.ts';
import { ThemeButton } from '../ui/ThemeButton.tsx';
import { useUndoKeys } from '../ui/use-undo-keys.ts';
import { formatNumber, parseLength, radiusPer } from '../units.ts';
import { SideChoice } from './SideChoice.tsx';
import { Grid, linePath, type OnSheet, useSheet, ViewButtons } from './sheet.tsx';

interface PenProps {
  readonly storage: ProjectStorage;
  readonly onDone: (project: Project) => void;
}

/** Room for a hat, with the centre line in the middle. */
const SHEET = { left: -160, right: 160, from: -10, to: 290 };
const MARGINS = { top: 40, bottom: 40, sides: 30 };
const SNAP_PIXELS = 9;

/** Draws the side of a new object, point after point from where its work begins. */
export function Pen({ storage, onDone }: PenProps) {
  const [history, setHistory] = useState<History<readonly PenPoint[]>>(() => {
    const kept = unfinishedPoints();
    return { ...startHistory(kept), past: kept.map((_, i) => kept.slice(0, i)) };
  });
  const [pointer, setPointer] = useState<OnSheet | null>(null);
  /** The half of the sheet that is drawn on. The other one shows its mirror image. */
  const [side, setSide] = useState<1 | -1>(1);
  const [curve, setCurve] = useState<SideCurve['kind']>('straight');
  const [typed, setTyped] = useState({ length: '', around: '' });
  const [problem, setProblem] = useState<string | null>(null);
  const [{ unit, isSnapping }, setPreferences] = usePreferences();
  const lengthField = useRef<HTMLInputElement>(null);
  const aroundField = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const points = history.present;
  const last = points.at(-1);

  useEffect(() => {
    document.title = 'New object – Spiral Crochet';
  }, []);
  useEffect(() => keepUnfinished(points), [points]);
  const undo = useCallback(() => setHistory(back), []);
  const redo = useCallback(() => setHistory(forth), []);
  useUndoKeys(undo, redo);

  const drawn = useMemo(() => (points.length < 2 ? null : drawnObject(points)), [points]);
  const bounds = useMemo((): Bounds => {
    const covered = { ...SHEET };
    const sign = drawn?.startsAt === 'bottom' ? -1 : 1;
    const rows = drawn === null ? [] : sketchOf(drawn.shape).flatMap((one) => one.rows);
    const places = [
      ...points.map(({ r, down }) => ({ r, down })),
      ...rows.map(({ radius, z }) => ({ r: radius, down: points[0].down + sign * z })),
    ];
    for (const { r, down } of places) {
      covered.left = Math.min(covered.left, -r);
      covered.right = Math.max(covered.right, r);
      covered.from = Math.min(covered.from, down);
      covered.to = Math.max(covered.to, down);
    }
    return covered;
  }, [points, drawn]);
  const sheet = useSheet<never>(bounds, 'top', MARGINS, {
    placeOf: () => null,
    onTap: (_, at) => tap(at),
    onDrag: () => {},
    onDrop: () => {},
    onCancel: () => {},
  });
  const { svg, size, view, at } = sheet;
  const spot = last && at(side * last.r, last.down);
  const isOut = spot && (spot.x < 0 || spot.x > size.width || spot.y < 0 || spot.y > size.height);
  const showAll = useRef(sheet.showAll);
  showAll.current = sheet.showAll;
  // biome-ignore lint/correctness/useExhaustiveDependencies: moving the sheet away from it is fine
  useEffect(() => {
    // A size that is typed can lead anywhere.
    if (isOut) showAll.current();
    // A field that is gone has taken the focus with it.
    if (document.activeElement === document.body) root.current?.focus();
  }, [points]);

  /** Where the next point would be, with what was typed taken into account. */
  const lengthOf = (text: string) => (text.trim() === '' ? null : parseLength(text, unit));
  const sizes = { fabricMm: lengthOf(typed.length), aroundMm: lengthOf(typed.around) };
  const isTyped = typed.length.trim() !== '' || typed.around.trim() !== '';
  const nextFrom = (place: OnSheet | null, isSnapped = isSnapping): PenPoint | null => {
    // Without a pointer it goes straight on down.
    const wanted =
      place === null
        ? { r: last?.r ?? 0, z: (last?.down ?? 0) + (last ? 50 : 0) }
        : { r: Math.abs(place.x), z: place.z };
    const perMm = radiusPer('around');
    const steps = {
      r: perMm * roundStep(perMm * view.scale, unit),
      z: roundStep(view.scale, unit),
    };
    const others = points.map(({ r, down }, index) => ({ index, at: { r, z: down } }));
    const { r, z } =
      place !== null && isSnapped
        ? snapPoint(wanted, others, SNAP_PIXELS / view.scale, steps).at
        : wanted;
    return nextPoint(points, curve, { r, down: z }, sizes);
  };
  const next = nextFrom(pointer);

  const refusal = (): string | null => {
    const parsed = [
      [typed.length, sizes.fabricMm, 1],
      [typed.around, sizes.aroundMm, 0],
    ] as const;
    for (const [text, mm, least] of parsed) {
      if (text.trim() === '') continue;
      if (mm === null) return `Type a number, such as ${lengthExample(unit)}`;
      const refused = refuseLength(mm, unit, least, LONGEST);
      if (refused !== null) return refused;
    }
    return next === null ? 'That is too short to get to this size around' : null;
  };
  const add = (point: PenPoint) => {
    setHistory((before) => commit(before, [...before.present, point]));
    setTyped({ length: '', around: '' });
    setProblem(null);
    setPointer(null);
    // The size around is typed first only for the start.
    if (document.activeElement === aroundField.current) root.current?.focus();
  };
  const isFinishing = useRef(false);
  const finish = async (end: 'open' | 'closed', all: readonly PenPoint[] = points) => {
    if (all.length < 2 || isFinishing.current) return;
    isFinishing.current = true;
    const { shape, startsAt } = drawnObject(all, end);
    // They only say what yarn was used last.
    const others = await storage.list().catch(() => []);
    const recent = others
      .filter(({ deletedAt }) => deletedAt === null)
      .sort((a, b) => b.editedAt - a.editedAt);
    const project = newProject(drawnFromScratch(shape, startsAt, recent[0]));
    // It can be worked on without being saved, which is said there.
    await storage.save(project).catch(() => {});
    keepUnfinished([]);
    onDone(project);
  };
  const tap = (place: OnSheet) => {
    if (points.length < 2) setSide(place.x < 0 ? -1 : 1);
    const problem = isTyped ? refusal() : null;
    const point = nextFrom(place);
    if (problem !== null || point === null) return setProblem(problem ?? refusal());
    const isSame = (a: PenPoint) =>
      Math.hypot(a.r - point.r, a.down - point.down) < Math.max(LEAST_STEP, 6 / view.scale);
    // The second click of a double click comes down on the point that the first one made.
    if (last !== undefined && !isTyped && isSame(last)) return void finish('open');
    if (last !== undefined && point.r === 0) {
      if (points.some(({ r }) => r > 0)) return void finish('closed', [...points, point]);
      return setProblem('Go away from the centre line first, or there is nothing to crochet');
    }
    add(point);
  };
  const enter = () => {
    if (!isTyped) return void finish(last?.r === 0 && points.length > 1 ? 'closed' : 'open');
    const refused = refusal();
    if (refused !== null || next === null) return setProblem(refused);
    add(next);
  };

  const press = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const isField = event.target instanceof HTMLInputElement && event.target.type === 'text';
    const isButton = event.target instanceof HTMLButtonElement;
    if (event.key === 'Enter' && !isButton) {
      event.preventDefault();
      enter();
    } else if (event.key === 'Escape') {
      setTyped({ length: '', around: '' });
      setProblem(null);
      setPointer(null);
      if (isField) root.current?.focus();
    } else if (/^[\d.,]$/.test(event.key) && !isField) {
      // Typing a size does not take going to its field first.
      (last === undefined ? aroundField : lengthField).current?.focus();
    }
  };
  // The page has nothing else to do with keys.
  useEffect(() => root.current?.focus(), []);

  const outline = (all: readonly PenPoint[], half: 1 | -1) => {
    const { shape, startsAt } = drawnObject(all);
    const sign = startsAt === 'top' ? 1 : -1;
    return sketchOf(shape).map(({ rows }) =>
      rows.map(({ radius, z }) => at(half * radius, all[0].down + sign * z)),
    );
  };
  const both = [1, -1] as const;
  const isFar =
    last !== undefined && next !== null && Math.hypot(next.r - last.r, next.down - last.down) >= 1;
  const upcoming = isFar && (pointer !== null || isTyped) ? [...points, next] : null;
  // On the mirrored half it is near without covering where the next point can be.
  const anchor = last === undefined ? null : at(-side * last.r, last.down);
  const field = (
    name: 'length' | 'around',
    label: string,
    ref: typeof lengthField,
    shown: number | null,
  ) => (
    <label className="number">
      <span>{label}</span>
      <input
        ref={ref}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        data-typing={typed[name] !== '' || undefined}
        placeholder={shown === null ? '' : formatNumber(shown, unit)}
        value={typed[name]}
        onChange={(event) => {
          setTyped({ ...typed, [name]: event.target.value });
          setProblem(null);
        }}
      />
      <span>{unit}</span>
    </label>
  );
  const isReady = points.length > 1;

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: keys work on the whole page
    <div className="editor pen" data-mode="drawing" ref={root} tabIndex={-1} onKeyDown={press}>
      <header className="top">
        <a className="button icon quiet" href="#/" title="All objects">
          <ArrowLeft aria-hidden="true" />
          <span className="visually-hidden">All objects</span>
        </a>
        <h1>New object</h1>
        <HistoryButtons
          canUndo={history.past.length > 0}
          canRedo={history.future.length > 0}
          onUndo={undo}
          onRedo={redo}
        />
        <ThemeButton />
      </header>
      <main className="middle">
        <div className="mode-bar" role="toolbar" aria-label="Drawing">
          <strong>Drawing</strong>
          <button
            type="button"
            aria-pressed={isSnapping}
            title="Points line up with each other and with round sizes"
            onClick={() => setPreferences({ isSnapping: !isSnapping })}
          >
            <Magnet aria-hidden="true" />
            Snap
          </button>
          <button
            type="button"
            className="done"
            disabled={!isReady}
            title={isReady ? undefined : 'It takes at least two points'}
            onClick={() => finish(last?.r === 0 ? 'closed' : 'open')}
          >
            Done
          </button>
        </div>
        <div className="mat">
          <div className="drawing">
            <svg
              ref={svg}
              {...sheet.handlers}
              className="setting"
              onPointerLeave={() => setPointer(null)}
              onPointerMove={(event) => {
                sheet.handlers.onPointerMove(event);
                if (event.pointerType !== 'touch') setPointer(sheet.from(event));
              }}
            >
              <title>Side of the new object</title>
              {sheet.isReady && (
                <>
                  <Grid view={view} size={size} startsAt="top" />
                  {drawn !== null && (
                    <path
                      className="body"
                      d={`${linePath([
                        ...outline(points, 1).flat(),
                        ...outline(points, -1).flat().toReversed(),
                      ])}Z`}
                    />
                  )}
                  {isReady &&
                    both.map((half) => (
                      <path
                        key={half}
                        className={`pen-line ${half === side ? '' : 'mirror'}`}
                        d={outline(points, half).map(linePath).join('')}
                      />
                    ))}
                  {upcoming !== null &&
                    both.map((half) => (
                      <path
                        key={half}
                        className={`pen-line upcoming ${half === side ? '' : 'mirror'}`}
                        d={linePath(outline(upcoming, half).at(-1) ?? [])}
                      />
                    ))}
                  {points.map(({ r, down }, i) => {
                    const { x, y } = at(side * r, down);
                    return (
                      <circle
                        key={i}
                        className="pen-point"
                        data-testid="pen-point"
                        cx={x}
                        cy={y}
                        r="6"
                      />
                    );
                  })}
                  {pointer !== null && next !== null && (
                    <circle
                      className="pen-point upcoming"
                      cx={
                        at((points.length < 2 && pointer.x < 0 ? -1 : side) * next.r, next.down).x
                      }
                      cy={at(next.r, next.down).y}
                      r="6"
                    />
                  )}
                </>
              )}
            </svg>
          </div>
          <p className="mat-note" role="status">
            {ADVICE[Math.min(2, points.length)]}
          </p>
          <ViewButtons onZoom={(factor) => sheet.zoom(factor)} onShowAll={sheet.showAll} />
        </div>
        <section
          className="next-side"
          aria-label={last === undefined ? 'Start' : 'Next side'}
          style={
            anchor === null
              ? undefined
              : {
                  left: Math.min(
                    size.width - 296,
                    Math.max(12, anchor.x - side * 60 - (side > 0 ? 284 : 0)),
                  ),
                  // Above the advice in the corner
                  top: Math.max(12, Math.min(size.height - 215, anchor.y - 60)) + 44,
                }
          }
        >
          {last !== undefined &&
            field(
              'length',
              'Length',
              lengthField,
              upcoming === null
                ? null
                : lengthTo(points, { ...upcoming[points.length], fabricMm: null }),
            )}
          {field(
            'around',
            'Around',
            aroundField,
            pointer === null || next === null ? null : 2 * Math.PI * next.r,
          )}
          {last !== undefined && <SideChoice label="Next side" value={curve} onChange={setCurve} />}
          <button type="button" className="solid" disabled={!isTyped} onClick={enter}>
            {last === undefined ? 'Start here' : 'Add this side'}
          </button>
          <p className="below error" role="alert">
            {problem}
          </p>
        </section>
      </main>
    </div>
  );
}

const ADVICE = [
  'Click where the work begins: on the centre line for a closed start, beside it for an open one. Or type its size around.',
  'Click where the first part ends, or type its length and the size around its end.',
  'Go on point after point. A double click or Enter ends it open, a click on the centre line ends it closed.',
];

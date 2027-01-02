import { useCallback, useEffect, useSyncExternalStore } from 'react';
import type { ProjectContent } from '../projects/project.ts';
import { followed, lastPlaces, type Work } from '../projects/work.ts';
import type { Preferences } from '../ui/preferences.ts';
import { type ColourName, readColours } from './colours.ts';
import type { Box } from './from-front.ts';

/** All that a picture of an object depends on. */
export interface Wanted extends Pick<ProjectContent, 'design' | 'startsAt'> {
  readonly work: Work | null;
  readonly step: Preferences['step'];
  /** From where it is seen: the angle from straight above. */
  readonly polar: number;
  readonly box: Box;
  /** Pixels per mm */
  readonly sharpness: number;
}

export interface Order {
  /** `Wanted` as text, by which one picture is told from another. */
  readonly of: string;
  readonly colours: Readonly<Record<ColourName, string>>;
}

/** What is seen of an object, which once it is begun is the plan that is followed. */
export function shownOf({ design, startsAt, work }: ProjectContent & { work: Work | null }) {
  if (work === null) return { design, startsAt, work };
  const plan = followed(work);
  const { content } = plan;
  return {
    ...{ design: content.design, startsAt: content.startsAt },
    work: { ...work, plans: [plan], places: lastPlaces(work) },
  };
}

interface Picture {
  readonly form: string;
  readonly of: string;
  /** Null if there is none to draw. */
  readonly address: string | null;
}

interface Ask {
  /** Where on the page it is. A picture is kept until there is another one for its place. */
  readonly place: string;
  /** The object and its outline. */
  readonly form: string;
  readonly of: string;
}

/** The last picture in every place, for as long as the page is open. */
const pictures = new Map<string, Picture>();
const listeners = new Set<() => void>();
let waiting: readonly Ask[] = [];
let underWay: Ask | null = null;
let worker: Worker | null = null;

function keep({ place, form, of }: Ask, picture: Blob | null) {
  const before = pictures.get(place)?.address;
  if (before) URL.revokeObjectURL(before);
  pictures.set(place, { form, of, address: picture && URL.createObjectURL(picture) });
  for (const listener of listeners) listener();
}

function open(): Worker {
  const opened = new Worker(new URL('./picture-worker.ts', import.meta.url), { type: 'module' });
  const settle = (picture: Blob | null) => {
    if (underWay !== null) keep(underWay, picture);
    next();
  };
  opened.addEventListener('message', ({ data }: MessageEvent<Blob | null>) => settle(data));
  opened.addEventListener('error', () => {
    close();
    settle(null);
  });
  return opened;
}

function close() {
  worker?.terminate();
  worker = null;
}

/** Draws one after the other. */
function next() {
  [underWay = null, ...waiting] = waiting;
  // What draws in 3D takes memory that the object needs once it is opened.
  if (underWay === null) return close();
  worker ??= open();
  const order: Order = { of: underWay.of, colours: readColours(document.body) };
  worker.postMessage(order);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

interface Wish extends Omit<Ask, 'of'> {
  /** Null while it is not known yet. */
  readonly of: string | null;
  /** It is drawn before all others. */
  readonly isFirst: boolean;
}

/**
 * The address of a picture, which is drawn in the background. Until then that of the one before, if
 * it has the same form, and otherwise undefined.
 */
export function usePicture({ place, form, of, isFirst }: Wish) {
  const picture = useSyncExternalStore(
    subscribe,
    useCallback(() => pictures.get(place), [place]),
  );
  const isCurrent = of !== null && picture?.of === of;
  useEffect(() => {
    if (of === null || isCurrent) return;
    const ask = { place, form, of };
    waiting = isFirst ? [ask, ...waiting] : [...waiting, ask];
    if (underWay === null) next();
    return () => {
      waiting = waiting.filter((one) => one !== ask);
    };
  }, [place, form, of, isCurrent, isFirst]);
  return { address: picture?.form === form ? picture.address : undefined, isCurrent };
}

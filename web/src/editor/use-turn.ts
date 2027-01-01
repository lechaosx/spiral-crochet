import { type RefObject, useEffect, useRef, useState } from 'react';
import type { ObjectScene } from '../object/scene.ts';
import type { Plane, Stand } from '../object/stand.ts';

/**
 * Lets the object turn into the drawing, out of it, and from one side of it to another. `plane` is from
 * where the drawing shows it, or null without the drawing. Meanwhile the drawing is there already and
 * takes everything, unseen: a press, a key or the wheel ends the turn and does what it always does.
 */
export function useTurn(scene: RefObject<ObjectScene | null>, plane: Plane | null) {
  const [turn, setTurn] = useState<'turning' | 'fading' | null>(null);
  /** How the drawing shows the object, which it tells whenever that changes. */
  const stand = useRef<Stand | null>(null);
  const from = useRef<Stand | null>(null);

  const isTurning = turn !== null;
  useEffect(() => {
    if (!isTurning) return;
    // The drawing is measured and fitted before the next picture.
    const frame = requestAnimationFrame(() =>
      scene.current?.glide(from.current, plane && stand.current, (isWhole) =>
        setTurn(isWhole && plane !== null ? 'fading' : null),
      ),
    );
    const end = () => setTurn(null);
    const events = ['pointerdown', 'keydown', 'wheel'] as const;
    for (const event of events) window.addEventListener(event, end, { capture: true });
    return () => {
      cancelAnimationFrame(frame);
      scene.current?.land();
      for (const event of events) window.removeEventListener(event, end, { capture: true });
    };
  }, [isTurning, plane, scene]);

  /** Called before the change that the object is to turn with. */
  const begin = () => {
    if (scene.current === null || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    from.current = plane && stand.current;
    setTurn('turning');
  };
  return { turn, begin, stand, onFaded: () => setTurn(null) };
}

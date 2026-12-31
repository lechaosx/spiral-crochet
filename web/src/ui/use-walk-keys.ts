import { useEffect } from 'react';

/**
 * Arrow keys and Escape, wherever the focus is and they mean nothing else. Null while there is
 * nothing to go on from.
 */
export function useWalkKeys(walk: ((key: string) => void) | null, letGo: () => void) {
  useEffect(() => {
    if (walk === null) return;
    const press = (event: KeyboardEvent) => {
      const { target, key } = event;
      if (event.defaultPrevented || event.ctrlKey || event.metaKey) return;
      if (event.altKey || event.shiftKey) return;
      if (key === 'Escape') return letGo();
      const hasOwn = target instanceof HTMLInputElement && target.type !== 'checkbox';
      if (hasOwn || !key.startsWith('Arrow')) return;
      event.preventDefault();
      walk(key);
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [walk, letGo]);
}

import { useCallback, useSyncExternalStore } from 'react';

/** Choices of how things are shown, which belong to the browser and not to a project. */
export interface Preferences {
  readonly unit: 'cm' | 'mm' | 'in';
  readonly measure: 'across' | 'around' | 'radius';
  readonly hasRounds: boolean;
  readonly isSnapping: boolean;
}

const KEY = 'spiral-crochet-preferences';
const DEFAULTS: Preferences = { unit: 'cm', measure: 'across', hasRounds: false, isSnapping: true };

function read(): Preferences {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return DEFAULTS;
  }
}

let preferences = read();
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function usePreferences() {
  const current = useSyncExternalStore(subscribe, () => preferences);
  const change = useCallback((changed: Partial<Preferences>) => {
    preferences = { ...preferences, ...changed };
    try {
      localStorage.setItem(KEY, JSON.stringify(preferences));
    } catch {
      // Without storage they last until the page is closed.
    }
    for (const listener of listeners) listener();
  }, []);
  return [current, change] as const;
}

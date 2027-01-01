import { useCallback, useSyncExternalStore } from 'react';
import { showTheme } from './theme.ts';

/** Choices of how things are shown, which belong to the browser and not to a project. */
export interface Preferences {
  readonly unit: 'cm' | 'mm' | 'in';
  /** How the drawing says how large a row is. */
  readonly measure: 'across' | 'around';
  readonly isSnapping: boolean;
  /** What one step is while crocheting: at most so many stitches of a kind, or a round. */
  readonly step: '10' | '20' | '50' | 'round';
  /** Null follows the system. */
  readonly theme: 'light' | 'dark' | null;
}

const KEY = 'spiral-crochet-preferences';
const DEFAULTS: Preferences = {
  unit: 'cm',
  measure: 'around',
  isSnapping: true,
  step: '50',
  theme: null,
};

function read(): Preferences {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return DEFAULTS;
  }
}

let preferences = read();
showTheme(preferences.theme);
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function usePreferences() {
  const current = useSyncExternalStore(subscribe, () => preferences);
  const change = useCallback((changed: Partial<Preferences>) => {
    preferences = { ...preferences, ...changed };
    showTheme(preferences.theme);
    try {
      localStorage.setItem(KEY, JSON.stringify(preferences));
    } catch {
      // Without storage they last until the page is closed.
    }
    for (const listener of listeners) listener();
  }, []);
  return [current, change] as const;
}

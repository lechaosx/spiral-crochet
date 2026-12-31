import { useCallback, useSyncExternalStore } from 'react';
import { showTheme } from './theme.ts';

/** Choices of how things are shown, which belong to the browser and not to a project. */
export interface Preferences {
  readonly unit: 'cm' | 'mm' | 'in';
  /** How the drawing says how large a row is. */
  readonly measure: 'across' | 'around';
  readonly hasRounds: boolean;
  readonly isSnapping: boolean;
  /** The most stitches of a kind that are one step while crocheting. */
  readonly piece: '10' | '20' | '50';
  /** Null follows the system. */
  readonly theme: 'light' | 'dark' | null;
}

const KEY = 'spiral-crochet-preferences';
const DEFAULTS: Preferences = {
  unit: 'cm',
  measure: 'around',
  hasRounds: false,
  isSnapping: true,
  piece: '50',
  theme: null,
};

function read(): Preferences {
  try {
    const kept = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
    // Earlier versions could also show the radius.
    return kept.measure === 'radius' ? { ...kept, measure: DEFAULTS.measure } : kept;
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

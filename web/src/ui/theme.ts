import { useSyncExternalStore } from 'react';
import type { Preferences } from './preferences.ts';

const system = matchMedia('(prefers-color-scheme: dark)');

const subscribe = (listener: () => void) => {
  system.addEventListener('change', listener);
  return () => system.removeEventListener('change', listener);
};

/** The theme that is seen, which is that of the system as long as none is chosen. */
export function useShownTheme(theme: Preferences['theme']): 'light' | 'dark' {
  const isDark = useSyncExternalStore(subscribe, () => system.matches);
  return theme ?? (isDark ? 'dark' : 'light');
}

export const showTheme = (theme: Preferences['theme']): void => {
  document.documentElement.dataset.theme = theme ?? 'system';
};

import type { Preferences } from './preferences.ts';

const system = matchMedia('(prefers-color-scheme: dark)');

export const isDark = (theme: Preferences['theme']): boolean =>
  theme === null ? system.matches : theme === 'dark';

export const showTheme = (theme: Preferences['theme']): void => {
  document.documentElement.dataset.theme = theme ?? 'system';
};

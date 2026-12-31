import { Moon, Sun } from 'lucide-react';
import { usePreferences } from './preferences.ts';
import { isDark } from './theme.ts';

export function ThemeButton() {
  const [{ theme }, setPreferences] = usePreferences();
  const dark = isDark(theme);
  const label = dark ? 'Light colours' : 'Dark colours';
  return (
    <button
      type="button"
      className="icon quiet"
      title={label}
      onClick={() => setPreferences({ theme: dark ? 'light' : 'dark' })}
    >
      {dark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
      <span className="visually-hidden">{label}</span>
    </button>
  );
}

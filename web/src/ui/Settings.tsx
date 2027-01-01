import { Settings as Gear } from 'lucide-react';
import { Choice } from './fields.tsx';
import { Popup } from './Popup.tsx';
import { usePreferences } from './preferences.ts';
import { useShownTheme } from './theme.ts';

/** What holds for the whole app, in the same place on every page. */
export function Settings() {
  const [{ unit, theme, step }, setPreferences] = usePreferences();
  const shown = useShownTheme(theme);
  return (
    <Popup
      label="Settings"
      className="icon quiet settings"
      opener={
        <>
          <Gear aria-hidden="true" />
          <span className="visually-hidden">Settings</span>
        </>
      }
    >
      <Choice
        label="Sizes in"
        value={unit}
        options={[
          { value: 'cm', label: 'cm' },
          { value: 'mm', label: 'mm' },
          { value: 'in', label: 'inches' },
        ]}
        onChange={(unit) => setPreferences({ unit })}
      />
      <Choice
        label="Colours"
        value={shown}
        options={[
          { value: 'light', label: 'Light' },
          { value: 'dark', label: 'Dark' },
        ]}
        onChange={(theme) => setPreferences({ theme })}
        onConfirm={() => setPreferences({ theme: shown })}
      />
      <Choice
        label="Longest step"
        value={step}
        options={[
          { value: '10', label: '10 st' },
          { value: '20', label: '20 st' },
          { value: '50', label: '50 st' },
          { value: 'round', label: 'One round' },
        ]}
        onChange={(step) => setPreferences({ step })}
      />
    </Popup>
  );
}

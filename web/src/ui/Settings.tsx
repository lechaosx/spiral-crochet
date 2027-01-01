import { Settings as Gear } from 'lucide-react';
import { Choice } from './fields.tsx';
import { Popup } from './Popup.tsx';
import { usePreferences } from './preferences.ts';
import { useShownTheme } from './theme.ts';

/** What holds for the whole app, in the same place on every page. */
export function Settings() {
  const [{ unit, theme, piece, hasRounds }, setPreferences] = usePreferences();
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
      <section>
        <h2>Crocheting</h2>
        <Choice
          label="Stitches in a step, at most"
          value={piece}
          options={(['10', '20', '50'] as const).map((value) => ({ value, label: value }))}
          onChange={(piece) => setPreferences({ piece })}
        />
        <label className="check">
          <input
            type="checkbox"
            checked={hasRounds}
            onChange={(event) => setPreferences({ hasRounds: event.target.checked })}
          />
          Split by round
        </label>
      </section>
    </Popup>
  );
}

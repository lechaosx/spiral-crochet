import type { ReactNode } from 'react';
import { Help } from '../ui/Popup.tsx';
import { Sheet } from '../ui/Sheet.tsx';

interface ViewPanelProps {
  readonly views: readonly {
    readonly label: string;
    readonly isOn: boolean;
    readonly isDisabled?: boolean;
    readonly onChange: (isOn: boolean) => void;
  }[];
  readonly onClose: () => void;
  /** What belongs to those that are on. */
  readonly children: ReactNode;
}

/** How the object and its pattern are shown, which changes nothing about either. */
export const ViewPanel = ({ views, onClose, children }: ViewPanelProps) => (
  <Sheet
    title="View"
    className="view"
    onClose={onClose}
    help={
      <Help about="What the object shows">
        <p>
          It shows every stitch where its size and the counts put it. An increase or decrease adds a
          triangle. Stretch, drape, stuffing and corners that soften are not shown.
        </p>
        <p>Drag to turn it, and scroll or pinch to zoom.</p>
        <p>
          From a chosen stitch, ← and → go to the next one, ↑ and ↓ once around. Esc lets go of it.
        </p>
      </Help>
    }
  >
    <div className="views-on">
      {views.map(({ label, isOn, isDisabled, onChange }) => (
        <label key={label} className="check">
          <input
            type="checkbox"
            checked={isOn}
            disabled={isDisabled}
            onChange={(event) => onChange(event.target.checked)}
          />
          {label}
        </label>
      ))}
    </div>
    {children}
  </Sheet>
);

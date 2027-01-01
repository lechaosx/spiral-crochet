import { Magnet } from 'lucide-react';

interface SnapButtonProps {
  readonly isOn: boolean;
  readonly title: string;
  readonly onChange: (isOn: boolean) => void;
}

/** Whether points line up with each other while drawing. */
export const SnapButton = ({ isOn, title, onChange }: SnapButtonProps) => (
  <button
    type="button"
    className="snap"
    aria-pressed={isOn}
    title={title}
    onClick={() => onChange(!isOn)}
  >
    <Magnet aria-hidden="true" />
    <span>Snap</span>
  </button>
);

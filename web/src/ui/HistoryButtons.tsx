import { Redo2, Undo2 } from 'lucide-react';

interface HistoryButtonsProps {
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
}

export const HistoryButtons = ({ canUndo, canRedo, onUndo, onRedo }: HistoryButtonsProps) => (
  <div className="undoing">
    <button
      type="button"
      className="icon quiet"
      title="Undo (Ctrl+Z)"
      disabled={!canUndo}
      onClick={onUndo}
    >
      <Undo2 aria-hidden="true" />
      <span className="visually-hidden">Undo</span>
    </button>
    <button
      type="button"
      className="icon quiet"
      title="Redo (Ctrl+Shift+Z)"
      disabled={!canRedo}
      onClick={onRedo}
    >
      <Redo2 aria-hidden="true" />
      <span className="visually-hidden">Redo</span>
    </button>
  </div>
);

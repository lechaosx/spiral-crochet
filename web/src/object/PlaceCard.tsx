import { X } from 'lucide-react';

interface PlaceCardProps {
  /** The part that the chosen stitch is in, as far as it is known, and its round. */
  readonly part: string | null;
  readonly round: number;
  readonly stitch: number;
  readonly onDetails: () => void;
  /** Goes on with the work from there. Null where that is the place already, or asked elsewhere. */
  readonly onHere: (() => void) | null;
  /** Null where something else leads back from it. */
  readonly onLetGo: (() => void) | null;
}

/** Says over the object where the chosen stitch is, and leads to what else there is to know. */
export const PlaceCard = (props: PlaceCardProps) => {
  const { part, round, stitch, onDetails, onHere, onLetGo } = props;
  return (
    <div className="place-card">
      <span className="place-name" role="status">
        {part === null ? 'Round' : `${part}, round`} {round}
        <span className="visually-hidden">, stitch {(stitch + 1).toLocaleString('en')}</span>
      </span>
      <button type="button" className="link" onClick={onDetails}>
        Details
      </button>
      {onHere && (
        <button type="button" className="link here" onClick={onHere}>
          I am here
        </button>
      )}
      {onLetGo && (
        <button
          type="button"
          className="icon quiet"
          title="Choose no stitch (Esc)"
          onClick={onLetGo}
        >
          <X aria-hidden="true" />
          <span className="visually-hidden">Choose no stitch</span>
        </button>
      )}
    </div>
  );
};

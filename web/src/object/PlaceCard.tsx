import { ChevronRight } from 'lucide-react';

interface PlaceCardProps {
  readonly place: string;
  readonly stitch: number;
  /** What there is to know about the stitch is in view. */
  readonly isOpen: boolean;
  readonly onOpen: (isOpen: boolean) => void;
}

/** Says where the chosen stitch is, and on a phone leads to what else there is to know. */
export const PlaceCard = ({ place, stitch, isOpen, onOpen }: PlaceCardProps) => (
  <>
    <p className="visually-hidden" role="status">
      {place}, stitch {(stitch + 1).toLocaleString('en')}
    </p>
    <button
      type="button"
      className="place-card"
      aria-expanded={isOpen}
      // The second press of a double click would close what the first one opened.
      onClick={({ detail }) => detail < 2 && onOpen(!isOpen)}
    >
      <span>{place}</span>
      <ChevronRight aria-hidden="true" />
    </button>
  </>
);

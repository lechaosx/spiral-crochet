import { ChevronLeft, X } from 'lucide-react';
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef } from 'react';

interface SheetProps {
  readonly title: ReactNode;
  readonly className?: string;
  /** What it was opened from, if closing it leads back there. */
  readonly from?: string;
  readonly onClose: () => void;
  readonly children?: ReactNode;
}

/**
 * For something that opens: gives the focus back to what opened it once it is closed, which the
 * returned answer to keys does with Esc.
 */
export function useOpened(onClose: () => void) {
  useEffect(() => {
    const opener = document.activeElement;
    return () => {
      const isLost = document.activeElement === document.body;
      if (isLost && opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);
  return (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    onClose();
  };
}

/** Stays open beside the object, or on a phone below it, so that the object is seen and used on. */
export function Sheet({ title, className = '', from, onClose, children }: SheetProps) {
  const id = useId();
  const sheet = useRef<HTMLElement>(null);
  const press = useOpened(onClose);
  useEffect(() => sheet.current?.focus({ preventScroll: true }), []);
  return (
    <section
      ref={sheet}
      className={`panel sheet ${className}`}
      aria-labelledby={id}
      tabIndex={-1}
      onKeyDown={press}
    >
      {from && (
        <button type="button" className="quiet back" title="Back (Esc)" onClick={onClose}>
          <ChevronLeft aria-hidden="true" />
          {from}
        </button>
      )}
      <div className="heading">
        <h2 id={id}>{title}</h2>
        {!from && <CloseButton onClose={onClose} />}
      </div>
      {children}
    </section>
  );
}

export const CloseButton = ({ onClose }: { readonly onClose: () => void }) => (
  <button type="button" className="icon quiet" title="Close (Esc)" onClick={onClose}>
    <X aria-hidden="true" />
    <span className="visually-hidden">Close</span>
  </button>
);

import { X } from 'lucide-react';
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef } from 'react';

interface SheetProps {
  readonly title: ReactNode;
  readonly className?: string;
  /** What explains it, beside its title. */
  readonly help?: ReactNode;
  readonly onClose: () => void;
  readonly children: ReactNode;
}

/** Stays open beside the object, or on a phone below it, so that the object is seen and used on. */
export function Sheet({ title, className = '', help, onClose, children }: SheetProps) {
  const id = useId();
  const sheet = useRef<HTMLElement>(null);
  useEffect(() => {
    const opener = document.activeElement;
    sheet.current?.focus({ preventScroll: true });
    return () => {
      const isLost = document.activeElement === document.body;
      if (isLost && opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);
  const press = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    onClose();
  };
  return (
    <section
      ref={sheet}
      className={`panel sheet ${className}`}
      aria-labelledby={id}
      tabIndex={-1}
      onKeyDown={press}
    >
      <div className="heading">
        <h2 id={id}>{title}</h2>
        {help}
        <button type="button" className="icon quiet" title="Close (Esc)" onClick={onClose}>
          <X aria-hidden="true" />
          <span className="visually-hidden">Close</span>
        </button>
      </div>
      {children}
    </section>
  );
}

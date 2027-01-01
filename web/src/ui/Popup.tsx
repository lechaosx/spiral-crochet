import { CircleQuestionMark } from 'lucide-react';
import { type KeyboardEvent, type ReactNode, type ToggleEvent, useId, useRef } from 'react';

interface PopupProps {
  /** What it is about, for those who do not see where it opens. */
  readonly label: string;
  readonly className?: string;
  readonly opener: ReactNode;
  readonly isDisabled?: boolean;
  readonly children: ReactNode;
}

/** Room between it and its button, and between it and the edge of the window. */
const [GAP, MARGIN] = [6, 8];

/** A button, and what it opens over everything else, so that nothing has to move for it. */
export function Popup({ label, className, opener, isDisabled, children }: PopupProps) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const place = ({ newState, currentTarget: { style } }: ToggleEvent<HTMLDivElement>) => {
    if (newState !== 'open' || button.current === null) return;
    const { left, top, bottom } = button.current.getBoundingClientRect();
    const isLow = top > window.innerHeight / 2;
    const room = isLow ? top : window.innerHeight - bottom;
    style.setProperty('--from-left', `${left}px`);
    style.top = isLow ? 'auto' : `${bottom + GAP}px`;
    style.bottom = isLow ? `${window.innerHeight - top + GAP}px` : 'auto';
    style.maxHeight = `${room - GAP - MARGIN}px`;
  };
  const press = (event: KeyboardEvent) => {
    // The browser scrolls or closes it, and that is all that these keys are to do.
    const isOwn = event.key === 'Escape' || event.key.startsWith('Arrow');
    if (isOwn && popup.current?.matches(':popover-open')) event.stopPropagation();
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: only keeps a key from the rest of the page
    <span className="popup-place" onKeyDown={press}>
      <button
        ref={button}
        type="button"
        className={className}
        disabled={isDisabled}
        popoverTarget={id}
      >
        {opener}
      </button>
      <div
        ref={popup}
        id={id}
        popover="auto"
        className="popup"
        role="dialog"
        aria-label={label}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the arrow keys scroll what does not fit
        tabIndex={0}
        onBeforeToggle={place}
        onToggle={({ newState, currentTarget }) => {
          if (newState === 'open') currentTarget.focus();
        }}
      >
        {children}
      </div>
    </span>
  );
}

/** Closes what the pressed thing is in, and gives the focus back to the button that opened it. */
export const closePopup = (within: Element) =>
  within.closest<HTMLElement>('[popover]')?.hidePopover();

/** Explains what does not change, to whoever asks for it. */
export const Help = ({ about, children }: { about: string; children: ReactNode }) => (
  <Popup
    label={about}
    className="help-button"
    opener={
      <>
        <CircleQuestionMark aria-hidden="true" />
        <span className="visually-hidden">{about}</span>
      </>
    }
  >
    {children}
  </Popup>
);

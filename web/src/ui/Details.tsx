import { createContext, type ReactNode, useContext, useState } from 'react';
import { Help } from './Popup.tsx';

const Opened = createContext<{
  readonly titles: readonly string[];
  readonly set: (title: string, isOpen: boolean) => void;
}>({ titles: [], set: () => {} });

/** Remembers which details are open while what is shown in them changes. */
export function KeepDetailsOpen({ children }: { readonly children: ReactNode }) {
  const [titles, setTitles] = useState<readonly string[]>([]);
  const set = (title: string, isOpen: boolean) =>
    setTitles((before) => {
      const others = before.filter((other) => other !== title);
      return isOpen ? [...others, title] : others;
    });
  return <Opened value={{ titles, set }}>{children}</Opened>;
}

interface DetailsProps {
  readonly title: string;
  /** What is set in it, in view while it is closed. */
  readonly summary: string;
  /** What it is for, to whoever has opened it and asks. */
  readonly help: ReactNode;
  readonly children: ReactNode;
}

/** Settings that few objects need. */
export function Details({ title, summary, help, children }: DetailsProps) {
  const { titles, set } = useContext(Opened);
  const isOpen = titles.includes(title);
  return (
    <div className="details">
      <details open={isOpen} onToggle={(event) => set(title, event.currentTarget.open)}>
        <summary>
          {title}
          <span className="result">{summary}</span>
        </summary>
        {isOpen && <div className="details-body">{children}</div>}
      </details>
      {isOpen && <Help about={`About ${title.toLowerCase()}`}>{help}</Help>}
    </div>
  );
}

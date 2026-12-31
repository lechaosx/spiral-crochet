import type { SideCurve } from '@spiral-crochet/core';
import type { ReactNode } from 'react';
import { Choice } from '../ui/fields.tsx';

/** Pictures of sides, drawn from the upper left to the lower right as on the drawing. */
export const SIDES: Record<SideCurve['kind'], { readonly label: string; readonly path: string }> = {
  straight: { label: 'Straight', path: 'M6 3 28 19' },
  round: { label: 'Round', path: 'M6 3A27 27 0 0 1 28 19' },
  oval: { label: 'Oval', path: 'M6 3C20 3 28 9 28 19' },
  free: { label: 'Free', path: 'M6 3C22 3 10 19 28 19' },
};

export const Picture = ({ path }: { readonly path: string }) => (
  <svg viewBox="0 0 34 22" aria-hidden="true">
    <path d={path} />
  </svg>
);

interface SideChoiceProps {
  readonly label: string;
  readonly value: SideCurve['kind'];
  /** Kinds that the side cannot be. */
  readonly closed?: readonly SideCurve['kind'][];
  readonly hint?: ReactNode;
  readonly onChange: (kind: SideCurve['kind']) => void;
}

export const SideChoice = ({ closed = [], ...choice }: SideChoiceProps) => (
  <Choice
    {...choice}
    lines={2}
    options={(Object.keys(SIDES) as SideCurve['kind'][]).map((kind) => ({
      value: kind,
      label: SIDES[kind].label,
      picture: <Picture path={SIDES[kind].path} />,
      isDisabled: closed.includes(kind),
    }))}
  />
);

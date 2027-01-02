import { useRef } from 'react';
import type { Creation } from '../projects/project.ts';
import { Guard } from '../ui/Guard.tsx';
import { usePreferences } from '../ui/preferences.ts';
import { useSize } from '../ui/use-size.ts';
import { boxFromFront, outlineFromFront, POLAR, polarToMeasure } from './from-front.ts';
import { shownOf, usePicture } from './pictures.ts';

interface PictureProps {
  readonly id: string;
  readonly of: Creation;
  /** It is the large one, which is drawn first and can be measured. There is only one. */
  readonly isLarge?: boolean;
}

/** An object in stitches as far as it is made, and its outline until that is drawn or if it cannot be. */
export const Picture = (props: PictureProps) => (
  <Guard fallback={<span className="picture" />}>
    <Drawn {...props} />
  </Guard>
);

/** Pictures come in sizes this far apart, so that not every width of the window takes another one. */
const COARSE = 1.25;

function Drawn({ id, of, isLarge = false }: PictureProps) {
  const [{ step }] = usePreferences();
  const root = useRef<HTMLSpanElement>(null);
  const size = useSize(root);
  const shown = shownOf(of);
  const { design, startsAt } = shown;
  const polar = isLarge ? polarToMeasure(design.shape, startsAt) : POLAR;
  const box = boxFromFront(design.shape, startsAt, polar);
  const [width, height] = [box.right - box.left, box.bottom - box.top];
  const scale = Math.min(size.width / width, size.height / height) * window.devicePixelRatio;
  const sharpness = COARSE ** Math.ceil(Math.log(scale) / Math.log(COARSE));
  const wanted = scale > 0 ? JSON.stringify({ ...shown, step, polar, box, sharpness }) : null;
  const { address, isCurrent } = usePicture({
    place: isLarge ? 'large' : id,
    form: `${id} ${Object.values(box)}`,
    of: wanted,
    isFirst: isLarge,
  });
  return (
    <span ref={root} className="picture" aria-busy={!isCurrent}>
      {address ? (
        <img src={address} alt="" draggable={false} />
      ) : (
        <svg viewBox={`${box.left} ${box.top} ${width} ${height}`} aria-hidden="true">
          <path
            d={outlineFromFront(design.shape, startsAt, polar)}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}
    </span>
  );
}

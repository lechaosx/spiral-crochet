import { type Gauge, type StitchLabel, startingProfile } from '@spiral-crochet/core';
import { knownStitch } from '../editor/stitch-names.ts';
import type { ProjectContent } from './project.ts';

/** What a gauge belongs to, together with the stitch. */
export interface Material {
  /** Empty if it was not noted. */
  readonly yarn: string;
  /** Null if it was not noted. */
  readonly hookMm: number | null;
}

/** Sizes that were set in a project, and the yarn, hook and stitch that they hold for. */
export interface SetGauge extends Material {
  readonly stitch: string;
  readonly gauge: Partial<Gauge>;
}

/** Where a size of the gauge comes from. `earlier-hat` was measured on another piece. */
export type GaugeOrigin = 'set' | 'earlier-hat' | 'estimate';

interface KnownSize {
  readonly mm: number;
  readonly origin: GaugeOrigin;
  /** Standard deviation as a fraction of it; null for a size that was set. */
  readonly uncertainty: number | null;
}

type Combination = Material & { readonly stitch: string };

/** What the measurements of the earlier hat say about another piece, rounded. */
export const EARLIER_HAT = {
  material: { yarn: 'Single strand, not noted which', hookMm: 4 },
  stitch: { name: 'half double crochet (US)', abbreviation: 'HDC' },
  gauge: { stitchWidth: 5.2, rowHeight: 6, thickness: 4 },
  uncertainty: { stitchWidth: 0.07, rowHeight: 0.07, thickness: 0.14 },
};

const SIZES = ['stitchWidth', 'rowHeight', 'thickness'] as const;

const isSame = (a: Combination, b: Combination): boolean =>
  a.yarn.toLowerCase() === b.yarn.toLowerCase() &&
  a.hookMm === b.hookMm &&
  a.stitch.toLowerCase() === b.stitch.toLowerCase();

const combinationOf = ({ material, design }: ProjectContent): Combination => ({
  ...material,
  stitch: design.generation.stitch.name,
});

/** What is known about each size of the gauge in the yarn, hook and stitch of a project. */
export function knownGauge(content: ProjectContent): Record<keyof Gauge, KnownSize> {
  const combination = combinationOf(content);
  const set = content.setGauges.find((one) => isSame(one, combination))?.gauge;
  const { material, stitch } = EARLIER_HAT;
  const isEarlierHat = isSame({ ...material, stitch: stitch.name }, combination);
  // Stitches of all kinds are about as wide, so without a hook their width stays.
  const { start } = startingProfile({
    ...content.material,
    name: '',
    hookMm: content.material.hookMm ?? hookFor(content.design.gauge),
    stitch: content.design.generation.stitch,
    tension: '',
  });
  const known = (size: keyof Gauge): KnownSize => {
    const mm = set?.[size];
    if (mm !== undefined) return { mm, origin: 'set', uncertainty: null };
    const { uncertainty, ...gauge } = isEarlierHat
      ? { ...EARLIER_HAT.gauge, uncertainty: EARLIER_HAT.uncertainty }
      : start;
    const origin = isEarlierHat ? 'earlier-hat' : 'estimate';
    return { mm: gauge[size], origin, uncertainty: uncertainty[size] };
  };
  return Object.fromEntries(SIZES.map((size) => [size, known(size)])) as ReturnType<
    typeof knownGauge
  >;
}

/** The hook for which the starting gauge has stitches as wide as these. */
const hookFor = ({ stitchWidth }: Gauge): number => {
  const labels = { name: '', yarn: '', tension: '', stitch: EARLIER_HAT.stitch };
  return stitchWidth / startingProfile({ ...labels, hookMm: 1 }).start.stitchWidth;
};

function withKnownGauge<T extends ProjectContent>(content: T): T {
  const { stitchWidth, rowHeight, thickness } = knownGauge(content);
  const gauge = {
    stitchWidth: stitchWidth.mm,
    rowHeight: rowHeight.mm,
    thickness: thickness.mm,
  };
  return { ...content, design: { ...content.design, gauge } };
}

/**
 * Changes the yarn, the hook or the stitch, and takes the gauge that is known for them. To note a
 * yarn or a hook for the first time only says what the sizes were set for, so those stay. They also
 * stay for a stitch that nothing is known about.
 */
export function withMaterial(
  content: ProjectContent,
  change: Partial<Material> & { readonly stitch?: StitchLabel },
): ProjectContent {
  const { stitch, ...changed } = change;
  const { material, design } = content;
  const { yarn, hookMm } = material;
  const noted: Partial<Material> = {
    ...(yarn === '' && changed.yarn !== undefined && { yarn: changed.yarn }),
    ...(hookMm === null && changed.hookMm !== undefined && { hookMm: changed.hookMm }),
  };
  const setGauges = content.setGauges.map((one) =>
    one.yarn === yarn && one.hookMm === hookMm ? { ...one, ...noted } : one,
  );
  const next = {
    ...content,
    material: { ...material, ...changed },
    setGauges,
    design: stitch ? { ...design, generation: { ...design.generation, stitch } } : design,
  };
  const isNew =
    stitch !== undefined &&
    knownStitch(stitch.name) === undefined &&
    !setGauges.some((one) => isSame(one, combinationOf(next)));
  const known = knownGauge(content);
  const kept = isNew ? SIZES.filter((size) => known[size].origin !== 'estimate') : [];
  if (kept.length === 0) return withKnownGauge(next);
  return withSetGauge(next, Object.fromEntries(kept.map((size) => [size, known[size].mm])));
}

/** Sets sizes of the gauge for the yarn, hook and stitch of a project. */
export function withSetGauge<T extends ProjectContent>(content: T, gauge: Partial<Gauge>): T {
  const combination = combinationOf(content);
  const before = content.setGauges.find((one) => isSame(one, combination));
  const setGauges = [
    ...content.setGauges.filter((one) => one !== before),
    { ...combination, gauge: { ...before?.gauge, ...gauge } },
  ];
  return withKnownGauge({ ...content, setGauges });
}

/**
 * The material of a project from before it was noted. The gauge that all starting shapes had is
 * that of the earlier hat, and any other one counts as set.
 */
export function withUnknownMaterial(
  content: Pick<ProjectContent, 'design' | 'startsAt'>,
): ProjectContent {
  const { gauge } = content.design;
  const asOfHat = { ...content, material: EARLIER_HAT.material, setGauges: [] };
  const known = knownGauge(asOfHat);
  const isOfHat = SIZES.every(
    (size) => known[size].origin === 'earlier-hat' && known[size].mm === gauge[size],
  );
  if (isOfHat) return asOfHat;
  const material = { yarn: '', hookMm: null };
  return withSetGauge({ ...content, material, setGauges: [] }, gauge);
}

const isPositive = (value: unknown): boolean => typeof value === 'number' && value > 0;

const isMaterial = ({ yarn, hookMm }: Record<string, unknown>): boolean =>
  typeof yarn === 'string' && (hookMm === null || isPositive(hookMm));

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Reads what a file says about the material, or null if that makes no sense. */
export function readMaterial(
  material: unknown,
  setGauges: unknown,
): Pick<ProjectContent, 'material' | 'setGauges'> | null {
  const isSetGauge = (one: unknown) =>
    isObject(one) &&
    isMaterial(one) &&
    typeof one.stitch === 'string' &&
    isObject(one.gauge) &&
    Object.entries(one.gauge).every(
      ([size, mm]) => SIZES.some((s) => s === size) && isPositive(mm),
    );
  if (!isObject(material) || !isMaterial(material)) return null;
  if (!Array.isArray(setGauges) || !setGauges.every(isSetGauge)) return null;
  return { material: material as unknown as Material, setGauges: setGauges as SetGauge[] };
}

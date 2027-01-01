import { type DesignIssue, parseDesign, parseRecord } from '@spiral-crochet/core';
import { readMaterial, withUnknownMaterial } from './material.ts';
import { type Creation, contentOf, type ProjectContent } from './project.ts';
import { movesIn, operationsIn, type Plan, type Work } from './work.ts';

const FORMAT = 'spiral-crochet-project';
/** Goes up when files gain content that older versions of the app would drop or misread. */
const VERSION = 6;
/**
 * Versions that can be read. Version 1 has no name and abbreviation of the stitch. Up to version 2
 * the material is not noted. Version 3 has no parts whose ends are let go of each other. Up to version
 * 4 there are no even rounds, and up to version 5 nothing is said about what is crocheted.
 */
const READABLE: readonly unknown[] = [1, 2, 3, 4, 5, VERSION];
const WITHOUT_MATERIAL: readonly unknown[] = [1, 2];
const WITHOUT_WORK: readonly unknown[] = [1, 2, 3, 4, 5];

export function writeProjectFile(creation: Creation): string {
  const { work } = creation;
  const file = { format: FORMAT, version: VERSION, ...contentOf(creation), work };
  return `${JSON.stringify(file, null, 2)}\n`;
}

type Refused = Extract<ParsedFile, { ok: false }>;

export type ParsedFile =
  | { readonly ok: true; readonly content: ProjectContent; readonly work: Work | null }
  | { readonly ok: false; readonly reason: string };

const refuse = (reason: string): Refused => ({ ok: false, reason });

const DAMAGED = 'It is damaged: a part of it is missing or has been changed.';

const PLACES: Record<string, string> = {
  name: 'name',
  tip: 'the start',
  size: 'size',
  placement: 'length',
  curve: 'side',
  join: 'join',
  keepsWidth: 'as wide as where it begins',
  tangent: 'direction of the curve',
  section: 'outline',
  aspect: 'width to depth',
  squareness: 'square',
  lobeDepth: 'lobes',
  twist: 'turned',
  offset: 'sideways shift',
  fullness: 'extra fabric',
  lobes: 'number of lobes',
  end: 'end',
  gauge: 'yarn and tension',
  stitchWidth: 'stitch width',
  rowHeight: 'row height',
  thickness: 'thickness',
  stitch: 'stitch',
  abbreviation: 'abbreviation',
  method: 'way to place increases and decreases',
  ridgeAvoidance: 'distance between increases',
};

/** Names a place in the design the way the app does, such as "part 3, size". */
function describePath(path: DesignIssue['path']): string {
  const words = path.flatMap((key, i) => {
    if (path[i - 1] === 'segments') return [`part ${Number(key) + 1}`];
    return PLACES[String(key)] ?? [];
  });
  return words.join(', ') || 'the design';
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function readProjectFile(text: string): ParsedFile {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return refuse('It is not a project file, or it is damaged: its text cannot be read.');
  }
  if (!isObject(file) || file.format !== FORMAT) {
    return refuse('It is not a project file made by this app.');
  }
  if (typeof file.version === 'number' && file.version > VERSION) {
    return refuse('It was made by a newer version of this app. Reload the page to update.');
  }
  if (!READABLE.includes(file.version)) return refuse(DAMAGED);
  const read = readContent(file, !WITHOUT_MATERIAL.includes(file.version));
  if (!read.ok) return read;
  const work = WITHOUT_WORK.includes(file.version) ? null : readWork(file.work);
  if (work === undefined) {
    return refuse(
      'It is damaged. What it says about the crocheted stitches is missing or makes no sense.',
    );
  }
  return { ...read, work };
}

function readContent(
  { startsAt, design, material, setGauges }: Record<string, unknown>,
  hasMaterial: boolean,
): Refused | { readonly ok: true; readonly content: ProjectContent } {
  const noted = hasMaterial && readMaterial(material, setGauges);
  if ((startsAt !== 'top' && startsAt !== 'bottom') || noted === null) return refuse(DAMAGED);
  const parsed = parseDesign(design);
  if (!parsed.ok) {
    const places = [...new Set(parsed.issues.map(({ path }) => describePath(path)))];
    const more = places.length > 1 ? ` The same goes for ${places.length - 1} more.` : '';
    return refuse(
      `It is damaged. What it says about ${places[0]} is missing or makes no sense.${more}`,
    );
  }
  const read = { design: parsed.design, startsAt } as const;
  return { ok: true, content: noted ? { ...read, ...noted } : withUnknownMaterial(read) };
}

const isCount = (value: unknown, most: number): value is number =>
  Number.isInteger(value) && Number(value) >= 0 && Number(value) <= most;

/** Undefined if it makes no sense. */
function readWork(value: unknown): Work | null | undefined {
  if (value === null) return null;
  if (!isObject(value) || !Array.isArray(value.plans) || value.plans.length === 0) return undefined;
  const plans = value.plans.flatMap((one: unknown): Plan[] => {
    if (!isObject(one) || !isObject(one.content)) return [];
    const { kept } = one;
    const read = readContent(one.content, true);
    const record = parseRecord(one.record);
    if (!read.ok || record === null) return [];
    if (kept !== null && !isCount(kept, operationsIn(record))) return [];
    return [{ content: read.content, record, kept }];
  });
  if (plans.length < value.plans.length) return undefined;
  const { made, jump } = value;
  const most = movesIn(plans[plans.length - 1].record);
  if (!isCount(made, most)) return undefined;
  if (jump === null) return { plans, made, jump };
  if (!isObject(jump) || !isCount(jump.from, most) || !isCount(jump.to, most)) return undefined;
  return { plans, made, jump: { from: jump.from, to: jump.to } };
}

export const fileNameOf = (name: string): string =>
  name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '') || 'object';

import { parseDesign, parseRecord } from '@spiral-crochet/core';
import { readMaterial } from './material.ts';
import { type Creation, contentOf, type ProjectContent, VERSION } from './project.ts';
import { movesIn, operationsIn, type Plan, type Work } from './work.ts';

const FORMAT = 'spiral-crochet-project';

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
  if (typeof file.version !== 'number') return refuse(DAMAGED);
  if (file.version > VERSION) {
    return refuse('It was made by a newer version of this app. Reload the page to update.');
  }
  if (file.version < VERSION) return refuse('It was made by an earlier version of this app.');
  const content = readContent(file);
  const work = readWork(file.work);
  if (content === null || work === undefined) return refuse(DAMAGED);
  return { ok: true, content, work };
}

/** Null if it makes no sense. */
function readContent({
  startsAt,
  design,
  material,
  setGauges,
}: Record<string, unknown>): ProjectContent | null {
  const noted = readMaterial(material, setGauges);
  const parsed = parseDesign(design);
  if ((startsAt !== 'top' && startsAt !== 'bottom') || noted === null || !parsed.ok) return null;
  return { design: parsed.design, startsAt, ...noted };
}

const isCount = (value: unknown, most: number): value is number =>
  Number.isInteger(value) && Number(value) >= 0 && Number(value) <= most;

const areCounts = (value: unknown, most: number): value is number[] =>
  Array.isArray(value) && value.every((one) => isCount(one, most));

/** Undefined if it makes no sense. */
function readWork(value: unknown): Work | null | undefined {
  if (value === null) return null;
  if (!isObject(value) || !Array.isArray(value.plans)) return undefined;
  const plans = value.plans.flatMap((one: unknown): Plan[] => {
    if (!isObject(one) || !isObject(one.content)) return [];
    const { starts, kept } = one;
    const content = readContent(one.content);
    const record = parseRecord(one.record);
    if (content === null || record === null) return [];
    const most = operationsIn(record);
    if (!areCounts(starts, most) || !(kept === null || isCount(kept, most))) return [];
    return [{ content, record, starts, kept }];
  });
  if (plans.length === 0 || plans.length < value.plans.length) return undefined;
  const { places, held } = value;
  const most = movesIn(plans[plans.length - 1].record);
  if (!areCounts(places, most) || places.length === 0) return undefined;
  if (held === null) return { plans, places, held };
  if (!isObject(held) || !isCount(held.until, most) || !isCount(held.from, held.until)) {
    return undefined;
  }
  return { plans, places, held: { from: held.from, until: held.until } };
}

export const fileNameOf = (name: string): string =>
  name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '') || 'object';

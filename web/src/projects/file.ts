import { type DesignIssue, parseDesign } from '@spiral-crochet/core';
import { readMaterial, withUnknownMaterial } from './material.ts';
import { contentOf, type ProjectContent } from './project.ts';

const FORMAT = 'spiral-crochet-project';
/** Goes up when files gain content that older versions of the app would drop or misread. */
const VERSION = 5;
/**
 * Versions that can be read. Version 1 has no name and abbreviation of the stitch. Up to version 2
 * the material is not noted. Version 3 has no parts whose ends are let go of each other. Up to version
 * 4 there are no even rounds.
 */
const READABLE: readonly unknown[] = [1, 2, 3, 4, VERSION];
const WITHOUT_MATERIAL: readonly unknown[] = [1, 2];

export function writeProjectFile(content: ProjectContent): string {
  const file = { format: FORMAT, version: VERSION, ...contentOf(content) };
  return `${JSON.stringify(file, null, 2)}\n`;
}

export type ParsedFile =
  | { readonly ok: true; readonly content: ProjectContent }
  | { readonly ok: false; readonly reason: string };

const refuse = (reason: string): ParsedFile => ({ ok: false, reason });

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
  ridgeAvoidance: 'spread of increases',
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
  const { version, startsAt, design } = file;
  const noted = !WITHOUT_MATERIAL.includes(version) && readMaterial(file.material, file.setGauges);
  if (
    !READABLE.includes(version) ||
    (startsAt !== 'top' && startsAt !== 'bottom') ||
    noted === null
  ) {
    return refuse('It is damaged: a part of it is missing or has been changed.');
  }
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

export const fileNameOf = (name: string): string =>
  name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '') || 'object';

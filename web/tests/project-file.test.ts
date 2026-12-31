import type { Design } from '@spiral-crochet/core';
import { describe, expect, it } from 'vitest';
import { workOut } from '../src/pattern/summary.ts';
import { fileNameOf, readProjectFile, writeProjectFile } from '../src/projects/file.ts';
import { knownGauge, withMaterial } from '../src/projects/material.ts';
import type { ProjectContent } from '../src/projects/project.ts';
import { STARTING_SHAPES } from '../src/projects/starting-shapes.ts';
import { letGo } from '../src/shape/edits.ts';

const [{ content }] = STARTING_SHAPES;
const write = (one: ProjectContent) => writeProjectFile({ ...one, work: null });
const file = () => JSON.parse(write(content));

it('reads back what it wrote', () => {
  const { design } = content;
  const loose = { ...content, design: { ...design, shape: letGo(design.shape, 4) } };
  const generation = { ...design.generation, method: 'even-rounds' as const };
  for (const one of [content, loose, { ...content, design: { ...design, generation } }]) {
    expect(readProjectFile(write(one))).toEqual({ ok: true, content: one, work: null });
  }
});

it.each([
  ['a text', 'Magic ring: 5 HDC', 'damaged'],
  ['a cut-off file', write(content).slice(0, 500), 'damaged'],
  ['another JSON file', '{"name": "x"}', 'not a project file'],
  ['a list', '[]', 'not a project file'],
  ['a newer version', JSON.stringify({ ...file(), version: 7 }), 'newer version'],
  ['a missing part', JSON.stringify({ ...file(), startsAt: undefined }), 'damaged'],
  ['a hook without a size', JSON.stringify({ ...file(), material: { yarn: '' } }), 'damaged'],
])('refuses %s with a reason', (_, text, reason) => {
  expect(readProjectFile(text)).toEqual({ ok: false, reason: expect.stringContaining(reason) });
});

describe('a file from before', () => {
  /** The cone as files had it before sides had kinds. */
  const node = (mm: number) => ({
    size: { kind: 'circumference', mm },
    tangent: { kind: 'corner', in: null, out: null },
    section: { aspect: 1, squareness: 0, lobeDepth: 0, twist: 0 },
    offset: { x: 0, y: 0 },
    fullness: 0,
  });
  const cone = STARTING_SHAPES.find(({ id }) => id === 'cone')!.content;
  const old = (version: number, stitch: unknown, gauge: Design['gauge'] = cone.design.gauge) => ({
    format: file().format,
    version,
    startsAt: 'top',
    design: {
      version: 1,
      name: 'Cone',
      shape: {
        tip: node(8 * Math.PI),
        segments: [{ placement: { kind: 'rise', mm: 180 }, to: node(100 * Math.PI) }],
        lobes: 6,
        end: 'open',
      },
      gauge,
      generation: { stitch, ridgeAvoidance: 1 },
    },
  });
  const opened = (document: unknown) => {
    const read = readProjectFile(JSON.stringify(document));
    if (!read.ok) throw new Error(read.reason);
    return read.content;
  };
  const linesOf = (one: typeof content) => workOut(one).pattern?.sections.map(({ lines }) => lines);

  it.each([
    ['the stitch had a name', old(1, 'hdc')],
    ['sides had kinds', old(2, cone.design.generation.stitch)],
  ])('%s has the same pattern', (_, document) => {
    const read = opened(document);
    expect(read.design.generation.stitch.abbreviation).toBe('HDC');
    expect(read.design.shape.segments[0].curve).toEqual({ kind: 'straight' });
    expect(linesOf(read)).toEqual(linesOf(cone));
    expect(read.material).toEqual(cone.material);
  });

  it('parts could be let go of has the same content', () => {
    expect(opened({ ...file(), version: 3 })).toEqual(content);
  });

  it('something could be crocheted with it is not begun', () => {
    const { work: _, ...before } = file();
    const read = readProjectFile(JSON.stringify({ ...before, version: 5 }));
    expect(read).toEqual({ ok: true, content, work: null });
  });

  it('there were even rounds is worked stitch by stitch', () => {
    const before = file();
    delete before.design.generation.method;
    expect(opened({ ...before, version: 4 })).toEqual(content);
    expect(content.design.generation.method).toBe('spiral');
  });

  it('the yarn was noted keeps its own gauge, also once the yarn and the hook are', () => {
    const gauge = { stitchWidth: 4.1, rowHeight: 5, thickness: 3 };
    const read = opened(old(2, cone.design.generation.stitch, gauge));
    expect(read.material).toEqual({ yarn: '', hookMm: null });
    const noted = withMaterial(withMaterial(read, { hookMm: 3 }), { yarn: 'Sock yarn' });
    expect(noted.design.gauge).toEqual(gauge);
    expect(knownGauge(noted).rowHeight.origin).toBe('set');
  });
});

it('says where a wrong value is', () => {
  const changed = file();
  changed.design.shape.segments[2].to.size.mm = -4;
  expect(readProjectFile(JSON.stringify(changed))).toEqual({
    ok: false,
    reason: expect.stringContaining('part 3, size'),
  });
});

it('describes damage in the words of the app', () => {
  const changed = file();
  changed.design.shape.segments[0].to.section.lobeDepth = 'deep';
  delete changed.design.gauge;
  changed.design.shape.segments[1].extra = true;
  const read = readProjectFile(JSON.stringify(changed));
  expect(read).toEqual({
    ok: false,
    reason:
      'It is damaged. What it says about part 1, outline, lobes is missing or makes no sense. The same goes for 2 more.',
  });
});

it.each([
  ['Mushroom hat', 'mushroom-hat'],
  ['Čepice č. 2 / léto', 'cepice-c-2-leto'],
  ['???', 'object'],
])('names the file for %s', (name, expected) => {
  expect(fileNameOf(name)).toBe(expected);
});

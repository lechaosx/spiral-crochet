import { expect, it } from 'vitest';
import { fileNameOf, readProjectFile, writeProjectFile } from '../src/projects/file.ts';
import { type ProjectContent, VERSION } from '../src/projects/project.ts';
import { STARTING_SHAPES } from '../src/projects/starting-shapes.ts';

const [{ content }] = STARTING_SHAPES;
const write = (one: ProjectContent) => writeProjectFile({ ...one, work: null });
const file = () => JSON.parse(write(content));

it('reads back what it wrote', () => {
  const { design } = content;
  const generation = { ...design.generation, method: 'even-rounds' as const };
  for (const one of [content, { ...content, design: { ...design, generation } }]) {
    expect(readProjectFile(write(one))).toEqual({ ok: true, content: one, work: null });
  }
});

it.each([
  ['a text', 'Begin with 5 stitches', 'damaged'],
  ['a cut-off file', write(content).slice(0, 500), 'damaged'],
  ['another JSON file', '{"name": "x"}', 'not a project file'],
  ['a list', '[]', 'not a project file'],
  ['a newer version', JSON.stringify({ ...file(), version: VERSION + 1 }), 'newer version'],
  ['an earlier version', JSON.stringify({ ...file(), version: VERSION - 1 }), 'earlier version'],
  ['a missing part', JSON.stringify({ ...file(), startsAt: undefined }), 'damaged'],
  ['a hook without a size', JSON.stringify({ ...file(), material: { yarn: '' } }), 'damaged'],
])('refuses %s with a reason', (_, text, reason) => {
  expect(readProjectFile(text)).toEqual({ ok: false, reason: expect.stringContaining(reason) });
});

it('refuses a value that makes no sense', () => {
  const changed = file();
  changed.design.shape.segments[2].to.circumferenceMm = -4;
  expect(readProjectFile(JSON.stringify(changed))).toEqual({
    ok: false,
    reason: expect.stringContaining('damaged'),
  });
});

it.each([
  ['Mushroom hat', 'mushroom-hat'],
  ['Čepice č. 2 / léto', 'cepice-c-2-leto'],
  ['???', 'object'],
])('names the file for %s', (name, expected) => {
  expect(fileNameOf(name)).toBe(expected);
});

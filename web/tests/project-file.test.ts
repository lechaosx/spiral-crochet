import { expect, it } from 'vitest';
import { fileNameOf, readProjectFile, writeProjectFile } from '../src/projects/file.ts';
import { STARTING_SHAPES } from '../src/projects/starting-shapes.ts';

const [{ content }] = STARTING_SHAPES;
const file = () => JSON.parse(writeProjectFile(content));

it('reads back what it wrote', () => {
  expect(readProjectFile(writeProjectFile(content))).toEqual({ ok: true, content });
});

it.each([
  ['a text', 'Magic ring: 5 HDC', 'damaged'],
  ['a cut-off file', writeProjectFile(content).slice(0, 500), 'damaged'],
  ['another JSON file', '{"name": "x"}', 'not a project file'],
  ['a list', '[]', 'not a project file'],
  ['a newer version', JSON.stringify({ ...file(), version: 2 }), 'newer version'],
  ['a missing part', JSON.stringify({ ...file(), startsAt: undefined }), 'damaged'],
])('refuses %s with a reason', (_, text, reason) => {
  expect(readProjectFile(text)).toEqual({ ok: false, reason: expect.stringContaining(reason) });
});

it('says where a wrong value is', () => {
  const changed = file();
  changed.design.shape.segments[2].to.size.mm = -4;
  expect(readProjectFile(JSON.stringify(changed))).toEqual({
    ok: false,
    reason: expect.stringContaining('point 4, size'),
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
      'It is damaged. What it says about point 2, outline, lobes is missing or makes no sense. The same goes for 2 more.',
  });
});

it.each([
  ['Mushroom hat', 'mushroom-hat'],
  ['Čepice č. 2 / léto', 'cepice-c-2-leto'],
  ['???', 'object'],
])('names the file for %s', (name, expected) => {
  expect(fileNameOf(name)).toBe(expected);
});

import { expect, it } from 'vitest';
import { commit, redo, startHistory, undo } from '../src/history.ts';

it('goes back and forth', () => {
  const edited = commit(commit(startHistory('a'), 'b'), 'c');
  expect(undo(undo(edited)).present).toBe('a');
  expect(undo(undo(undo(edited))).present).toBe('a');
  expect(redo(redo(undo(undo(edited)))).present).toBe('c');
});

it('forgets what was undone once something else is done', () => {
  const branched = commit(undo(commit(startHistory('a'), 'b')), 'c');
  expect(redo(branched).present).toBe('c');
  expect(undo(branched).present).toBe('a');
});

it('undoes repeated edits of one kind together, but not across others or an undo', () => {
  const nudged = commit(commit(commit(startHistory(0), 1, 'nudge'), 2, 'nudge'), 3, 'nudge');
  expect(undo(nudged).present).toBe(0);
  const mixed = commit(commit(nudged, 4), 5, 'nudge');
  expect(undo(mixed).present).toBe(4);
  expect(undo(undo(mixed)).present).toBe(3);
  expect(undo(commit(undo(nudged), 9, 'nudge')).present).toBe(0);
});

/** Undo history of an immutable value. */
export interface History<T> {
  readonly past: readonly T[];
  readonly present: T;
  readonly future: readonly T[];
  /** Names the edit that led to the present, for as long as further ones may join it. */
  readonly open: string | null;
}

const LIMIT = 200;

export const startHistory = <T>(present: T): History<T> => ({
  past: [],
  present,
  future: [],
  open: null,
});

/** Edits in a row with the same `joins` are undone together, such as repeated presses of a key. */
export function commit<T>(history: History<T>, next: T, joins: string | null = null): History<T> {
  const { past, present, open } = history;
  if (next === present) return history;
  if (joins !== null && joins === open) return { past, present: next, future: [], open };
  return { past: [...past, present].slice(-LIMIT), present: next, future: [], open: joins };
}

export function undo<T>({ past, present, future, ...rest }: History<T>): History<T> {
  if (past.length === 0) return { past, present, future, ...rest };
  return {
    past: past.slice(0, -1),
    present: past[past.length - 1],
    future: [present, ...future],
    open: null,
  };
}

export function redo<T>({ past, present, future, ...rest }: History<T>): History<T> {
  if (future.length === 0) return { past, present, future, ...rest };
  return { past: [...past, present], present: future[0], future: future.slice(1), open: null };
}

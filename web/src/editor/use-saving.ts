import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { contentOf, type Edited, type Project } from '../projects/project.ts';
import type { ProjectStorage } from '../projects/storage.ts';

export type Saving = 'saved' | 'saving' | 'failed' | 'deleted';

const isSame = (a: Edited, b: Edited) => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * Saves every finished edit and every step at once, and takes over what another window saves of the
 * same project.
 */
export function useSaving(
  project: Project,
  edited: Edited,
  storage: ProjectStorage,
  onTakeOver: (edited: Edited) => void,
) {
  const [saving, setSaving] = useState<Saving>(() =>
    storage.isUnsaved(project.id) ? 'failed' : 'saved',
  );
  /** What the browser holds, or will once the saving under way is done. */
  const stored = useRef(edited);
  const saves = useRef(0);

  const save = useCallback(() => {
    stored.current = edited;
    saves.current++;
    setSaving('saving');
    const settle = (outcome: 'saved' | 'failed') => () => {
      if (stored.current === edited) setSaving(outcome);
    };
    storage
      .save({ ...project, ...edited, editedAt: Date.now(), deletedAt: null })
      .then(settle('saved'), settle('failed'));
  }, [edited, project, storage]);
  useEffect(() => {
    // Saving again what another window has just saved would undo what it does in the meantime.
    if (!isSame(edited, stored.current)) save();
  }, [edited, save]);

  useEffect(
    () =>
      storage.onChange(async (id) => {
        if (id !== project.id) return;
        const savesBefore = saves.current;
        const found = await storage.load(id);
        // What was found may be older than what this window has saved since.
        if (saves.current !== savesBefore) return;
        if (found === undefined || found.deletedAt !== null) return setSaving('deleted');
        setSaving(storage.isUnsaved(id) ? 'failed' : 'saved');
        const { work, past, future } = found;
        const saved = { ...contentOf(found), work, past, future };
        if (isSame(saved, stored.current)) return;
        stored.current = saved;
        // At once, because what comes next would make this look like an edit of this window.
        flushSync(() => onTakeOver(saved));
      }),
    [project.id, storage, onTakeOver],
  );
  return { saving, save };
}

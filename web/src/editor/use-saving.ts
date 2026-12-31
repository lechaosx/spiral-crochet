import { useCallback, useEffect, useRef, useState } from 'react';
import { contentOf, type Project, type ProjectContent } from '../projects/project.ts';
import type { ProjectStorage } from '../projects/storage.ts';

export type Saving = 'saved' | 'saving' | 'failed' | 'deleted';

/**
 * Saves every finished edit at once, and takes over what another window saves of the same project.
 */
export function useSaving(
  project: Project,
  content: ProjectContent,
  storage: ProjectStorage,
  onTakeOver: (content: ProjectContent) => void,
) {
  const [saving, setSaving] = useState<Saving>(() =>
    storage.isUnsaved(project.id) ? 'failed' : 'saved',
  );
  /** What the browser holds, or will once the saving under way is done. */
  const stored = useRef(content);

  const save = useCallback(() => {
    stored.current = content;
    setSaving('saving');
    const settle = (outcome: 'saved' | 'failed') => () => {
      if (stored.current === content) setSaving(outcome);
    };
    storage
      .save({ ...project, ...content, editedAt: Date.now(), deletedAt: null })
      .then(settle('saved'), settle('failed'));
  }, [content, project, storage]);
  useEffect(() => {
    if (content !== stored.current) save();
  }, [content, save]);

  useEffect(
    () =>
      storage.onChange(async (id) => {
        if (id !== project.id) return;
        const found = await storage.load(id);
        if (found === undefined || found.deletedAt !== null) return setSaving('deleted');
        setSaving(storage.isUnsaved(id) ? 'failed' : 'saved');
        const saved = contentOf(found);
        if (JSON.stringify(saved) === JSON.stringify(stored.current)) return;
        stored.current = saved;
        onTakeOver(saved);
      }),
    [project.id, storage, onTakeOver],
  );
  return { saving, save };
}

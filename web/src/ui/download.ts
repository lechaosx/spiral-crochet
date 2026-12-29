import { fileNameOf, writeProjectFile } from '../projects/file.ts';
import type { ProjectContent } from '../projects/project.ts';

export const downloadProject = (content: ProjectContent): void =>
  download(
    `${fileNameOf(content.design.name)}.crochet.json`,
    writeProjectFile(content),
    'application/json',
  );

export function download(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

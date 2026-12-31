import { fileNameOf, writeProjectFile } from '../projects/file.ts';
import type { Creation } from '../projects/project.ts';

export const downloadProject = (creation: Creation): void =>
  download(
    `${fileNameOf(creation.design.name)}.crochet.json`,
    writeProjectFile(creation),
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

/** Colours of the object in 3D and the style tokens they come from, so that they follow the theme. */
export const COLOURS = {
  fabric: '--fabric',
  shade: '--fabric-shade',
  increase: '--increase',
  decrease: '--decrease',
  spiral: '--spiral',
  marker: '--marker',
  ground: '--mat',
} as const;

export type ColourName = keyof typeof COLOURS;

/** The colours as they are inside of an element now. */
export function readColours(within: HTMLElement): Readonly<Record<ColourName, string>> {
  const probe = document.createElement('span');
  within.append(probe);
  const read = Object.entries(COLOURS).map(([name, token]) => {
    probe.style.color = `var(${token})`;
    return [name, getComputedStyle(probe).color];
  });
  probe.remove();
  return Object.fromEntries(read);
}

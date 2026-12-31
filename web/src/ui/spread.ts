/**
 * Places labels at least `gap` apart and within limits, each as near as possible to where it is wanted.
 * Where there are too many for that, they move closer together.
 */
export function spread(wanted: readonly number[], gap: number, from: number, to: number): number[] {
  const step = wanted.length > 1 ? Math.min(gap, (to - from) / (wanted.length - 1)) : gap;
  const order = wanted.map((_, i) => i).sort((a, b) => wanted[a] - wanted[b]);
  // Labels that would overlap share the middle of what they want, less the room for those before them.
  const groups: { sum: number; members: number[] }[] = [];
  order.forEach((index, place) => {
    let group = { sum: wanted[index] - place * step, members: [index] };
    for (let last = groups.at(-1); last !== undefined; last = groups.at(-1)) {
      if (last.sum / last.members.length < group.sum / group.members.length) break;
      group = { sum: last.sum + group.sum, members: [...last.members, ...group.members] };
      groups.pop();
    }
    groups.push(group);
  });
  const placed = new Array<number>(wanted.length);
  const most = Math.max(from, to - step * (wanted.length - 1));
  let place = 0;
  for (const { sum, members } of groups) {
    const start = Math.min(most, Math.max(from, sum / members.length));
    for (const index of members) placed[index] = start + step * place++;
  }
  return placed;
}

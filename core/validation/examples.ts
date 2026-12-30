import earlierHat from '../examples/earlier-hat.json' with { type: 'json' };
import mushroomHat from '../examples/mushroom-hat.json' with { type: 'json' };
import type { Design } from '../src/design.ts';
import { type MaterialProfile, parseProfile } from '../src/material.ts';
import { parseDesign } from '../src/saved.ts';

function readHat(): Design {
  const parsed = parseDesign(mushroomHat);
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.issues));
  return parsed.design;
}

function readEarlierHat(): MaterialProfile {
  const parsed = parseProfile(earlierHat);
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.issues));
  return parsed.profile;
}

export const MUSHROOM_HAT = readHat();
export const EARLIER_HAT = readEarlierHat();

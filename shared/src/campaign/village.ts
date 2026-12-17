import type { RunMods } from './rules.ts';
import type { RunState } from './run.ts';
import type { Profile } from './profile.ts';

/** Facilities unlock in order. Only one can provision a new expedition. */
export const FACILITIES: { name: string; unlock: string; benefit: string; mods: Partial<RunMods> }[] = [
  { name: 'LUMBER CAMP', unlock: 'EVACUATE THE VILLAGE', benefit: '+10 WOOD PER SKIPPED DRAFT', mods: { skipLumber: 10 } },
  { name: 'MARKET', unlock: 'HOLD THE BRIDGE', benefit: '10% OFF SHOP PRICES', mods: { shopDiscount: 0.1 } },
  { name: 'TAVERN', unlock: 'TAKE THE BORDER FORT', benefit: 'REST HEALS 10% MORE', mods: { restHeal: 0.1 } },
  { name: 'ROYAL CAMP', unlock: 'SECURE THE HARBOUR', benefit: 'GUARD LIMIT -3% KING HP', mods: { guard: -0.03 } },
  { name: 'LIBRARY', unlock: 'CROSS THE PASS', benefit: '+1 FIGHTER PER DRAFT', mods: { draftOptions: 1 } },
];

export function villageProgress(previous: number, run?: RunState): number {
  if (!run?.journey) return previous;
  const built = run.stats.bosses ? 2 + run.stats.bosses : Math.floor(run.stats.waves / 2);
  return Math.max(previous, Math.min(FACILITIES.length, built));
}

export function assignFacility(profile: Profile, choice: number): Profile {
  if (!Number.isInteger(choice) || choice < 0 || choice > profile.meta.village) return profile;
  return { ...profile, meta: { ...profile.meta, facility: choice } };
}

// Second upgrade stages ("ascended" fighters): our own addition, the original stops after one
// upgrade for almost every fighter. Pilot: Clockwork only, to try the feel before other builders.
// Stats come from the stage before by formula, so balance is tuned in one place; names and the
// stronger abilities are written per unit.
import type { AbilityDef } from '../sim/abilities.ts';
import type { UnitDef } from '../sim/types.ts';

/**
 * A second stage costs about what was put in so far (base + first upgrade) and grows HP and damage
 * by STAT_GROWTH of that share: x1.85 for doubling the value, a little under what the gold buys
 * elsewhere, so it is a late gold sink rather than the best deal.
 */
export const STAT_GROWTH = 0.85;

export interface Ascension {
  /** The final upgrade this stage follows. */
  from: string;
  id: string;
  name: string;
  /** Replaces the stage before's abilities (usually the same ones, stronger). */
  abilities: AbilityDef[];
}

export const ASCENSIONS: readonly Ascension[] = [
  { from: 'gearknight', id: 'cog-templar', name: 'Cog Templar', abilities: [{ name: 'Barbed Plating', kind: 'thorns', ratio: 0.3 }] },
  { from: 'voltgunner', id: 'arc-marshal', name: 'Arc Marshal', abilities: [{ name: 'Forked Spark', kind: 'multishot', targets: 3, ratio: 0.5 }] },
  { from: 'flamer', id: 'pyre-trooper', name: 'Pyre Trooper', abilities: [{ name: 'Pyre Spray', kind: 'splash', radius: 100, ratio: 0.4 }] },
  {
    from: 'iron-admiral',
    id: 'steel-commodore',
    name: 'Steel Commodore',
    abilities: [{ name: 'Steel Discipline', kind: 'aura', stat: 'armor', amount: 5, radius: 450 }],
  },
  { from: 'dread-engine', id: 'ruin-engine', name: 'Ruin Engine', abilities: [{ name: 'Quake Shells', kind: 'splash', radius: 140, ratio: 0.6 }] },
  { from: 'colossus', id: 'titan-frame', name: 'Titan Frame', abilities: [{ name: 'Full Overdrive', kind: 'crit', chance: 0.25, multiplier: 2.25 }] },
  { from: 'doom-engine', id: 'cataclysm-engine', name: 'Cataclysm Engine', abilities: [{ name: 'Cataclysm Barrage', kind: 'splash', radius: 160, ratio: 0.7 }] },
];

const round5 = (n: number) => Math.round(n / 5) * 5;

/** Gold put into a final upgrade: its own cost plus that of the fighter it was built from. */
function investedIn(units: Record<string, UnitDef>, id: string): number {
  const base = Object.values(units).find((u) => u.upgradesTo?.includes(id));
  return (units[id]?.goldCost ?? 0) + (base?.goldCost ?? 0);
}

/**
 * The ascended defs, plus each stage before with the new stage added to its upgrade choices
 * (copies: the generated fighter data stays untouched).
 */
export function ascendedUnits(units: Record<string, UnitDef>): Record<string, UnitDef> {
  const out: Record<string, UnitDef> = {};
  for (const a of ASCENSIONS) {
    const from = units[a.from];
    if (!from) throw new Error(`ascension of unknown fighter ${a.from}`);
    const invested = investedIn(units, a.from);
    const cost = round5(invested);
    const grow = 1 + (STAT_GROWTH * cost) / invested;
    const [lo, hi] = from.attack.damage;
    out[a.id] = {
      ...from,
      id: a.id,
      name: a.name,
      hp: round5(from.hp * grow),
      armor: from.armor + 1,
      attack: { ...from.attack, damage: [Math.round(lo * grow), Math.round(hi * grow)] },
      radius: Math.min(30, from.radius + 2),
      goldCost: cost,
      food: (from.food ?? 0) + 1,
      abilities: a.abilities,
      upgradesTo: undefined,
      tier: undefined,
    };
    out[a.from] = { ...from, upgradesTo: [...(from.upgradesTo ?? []), a.id] };
  }
  return out;
}

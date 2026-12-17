import type { GameData } from '../sim/types.ts';
import type { ActMap } from './map.ts';
import type { RunState } from './run.ts';

export const PIP_FORMS = ['cogling', 'gearknight', 'cog-templar'] as const;
export type PipForm = typeof PIP_FORMS[number];
export type Rescue = 'forge' | 'post';

export interface Journey {
  rescue: Rescue;
  /** Ranks belong to Pip alone, even when other Coglings are promoted. */
  rank: number;
  report?: string;
  facility?: number;
  decision?: number;
  supplies: { lumber: number; workers: number };
}

export function pipForm(id?: string): PipForm | undefined {
  return PIP_FORMS.find(form => form === id);
}

/** Two short stops before the first fork. Preserve every route from row 3. */
export function departure(map: ActMap): void {
  for (const i of [1, 0]) {
    const first = map.rows[i]![0]!;
    map.rows[i] = [{ id: first.id, row: first.row, col: 0, kind: 'battle', next: map.rows[i + 1]!.map(n => n.id) }];
  }
}

/** The village keeps the rest of the watch on duty. Pip and Vale travel with the escort. */
export function depart(run: RunState, origin: { rescue: Rescue; pip?: PipForm; facility?: number }): void {
  const me = run.army.players[0]!;
  const forge = origin.rescue === 'forge';
  const def = origin.pip ?? (forge ? 'gearknight' : 'cogling');
  run.journey = { rescue: origin.rescue, facility: origin.facility, rank: 0, supplies: { lumber: me.lumber, workers: me.workers } };
  run.army.units.push({ owner: 0, col: 1, row: 4, def, invested: 0, pip: true });
  if (!forge) run.army.units.push({ owner: 0, col: 0, row: 4, def: 'brass-captain', invested: 0 });
  // Cheap or support-heavy starting pairs fill the first farm before they can
  // field a balanced formation. Two reserve beds buy time for the first harvest.
  if (['tinker', 'feral', 'spectral'].includes(run.builder)) me.foodCap += 2;
  me.gold = 60;
  me.workers = me.lumber = 0;
  departure(run.map);
}

/** Orin fits upgrades for less. First two waves use small groups and fixed pay. */
export function journeyData(run: RunState, base: GameData): GameData {
  if (!run.journey) return base;
  const units = { ...base.units };
  if (run.journey.rescue === 'forge') {
    // The bridge ingot supplies armour-piercing heads for the rest of the march.
    if (run.stats.waves >= 4) {
      for (const { creep } of base.waves) {
        const u = units[creep]!;
        if (u.boss) units[creep] = { ...u, armor: Math.max(0, u.armor - 4) };
      }
    }
    const upgrades = new Set(Object.values(units).flatMap(u => u.upgradesTo ?? []));
    for (const id of upgrades) {
      const u = units[id]!;
      if (u.goldCost) {
        units[id] = {
          ...u,
          goldCost: Math.max(1, Math.round(u.goldCost * 0.9)),
          armor: u.armor + (run.stats.waves >= 4 ? 1 : 0),
        };
      }
    }
  }
  // The escort's cheap front line needs to survive until ranged support arrives.
  // Never apply these adjustments to multiplayer or the watch.
  const recruits: Record<string, number> = { jackalkin: 12, farmhand: 20, 'lost-pilgrim': 40, sprocket: 30 };
  for (const id of base.builders[run.builder]?.fighters ?? []) {
    const gain = recruits[id];
    if (gain) units[id] = { ...units[id]!, hp: units[id]!.hp + gain };
  }
  const waves = base.waves.slice();
  for (const [i, count, levelBonus] of [[0, 14, 95], [1, 22, 115]] as const) {
    const creep = waves[i]!.creep;
    waves[i] = { creep, count, levelBonus };
    units[creep] = { ...units[creep]!, bounty: 0 };
  }
  // The escort is still smaller than a free expedition. Move part of the purse
  // to the bridge instead of requiring a perfect bounty chain to survive wave 5.
  for (const [i, count, levelBonus] of [[2, 24, 100], [3, 26, 115], [4, 30, 55], [5, 32, 45]] as const) {
    waves[i] = { ...waves[i]!, count, levelBonus };
  }
  return { ...base, waves, units };
}

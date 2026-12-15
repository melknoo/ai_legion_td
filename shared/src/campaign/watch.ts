import { LANE } from '../sim/geometry.ts';
import type { GameData } from '../sim/types.ts';
import type { ActMap } from './map.ts';
import type { RunState } from './run.ts';

/** The Last Watch is a short, authored chapter. Each wave is a save point. */
export interface WatchState {
  barricades: number;
  retry?: boolean;
  rescue?: 'forge' | 'post';
}

export const WATCH_WAVES = [
  { count: 4, gold: 60 },
  { count: 8, gold: 60 },
  { count: 8, gold: 0 }, // The rescue replaces this payout.
  { count: 12, gold: 85 },
  { count: 16, gold: 125 },
  { count: 1, gold: 0 },
] as const;

export function watchMap(): ActMap {
  return {
    act: 1,
    rows: WATCH_WAVES.map((_, i) => {
      const row = i + 1;
      const boss = row === WATCH_WAVES.length;
      return [{ id: 'watch-' + row, row, col: 0, kind: boss ? 'boss' : 'battle', next: boss ? [] : ['watch-' + (row + 1)], waves: [row, row] }];
    }),
  };
}

/** Keep the real wave defs, sprites and combat rules. Only this chapter pays a fixed purse. */
export function watchData(base: GameData, wave: number): GameData {
  const units = { ...base.units };
  const waves = WATCH_WAVES.map(({ count, gold }, i) => {
    const creep = base.waves[i]!.creep;
    units[creep] = { ...units[creep]!, bounty: 0 };
    return { creep, count, levelBonus: gold };
  });
  const boss = units['stone-golem']!;
  units[boss.id] = {
    ...boss, name: 'Bellbreaker', boss: true, hp: 2450, armorType: 'heavy',
    attack: { ...boss.attack, damage: [95, 105] },
    abilities: [{ kind: 'nova', name: 'Bell toll', radius: 210, damage: 40, cooldownMs: 5500 }],
  };
  // The smith can advance Pip early. At the village everyone can afford one promotion.
  const village = wave === WATCH_WAVES.length;
  for (const id of ['cogling', 'gearknight', 'cog-templar', 'rifler', 'brass-captain']) {
    const promote = village && (id === 'cogling' || id === 'gearknight');
    units[id] = { ...units[id]!, upgradesTo: promote ? units[id]!.upgradesTo : [] };
  }
  units['cog-templar'] = { ...units['cog-templar']!, goldCost: 125 };
  units.king = { ...units.king!, name: 'Gate Warden' };
  return { ...base, units, waves };
}

/** A rescue is committed once, after the third wave and before any wave-four purchases. */
export function rescue(run: RunState, choice: 'forge' | 'post'): RunState {
  if (!run.watch || run.status !== 'rescue' || run.wave !== 4 || run.watch.rescue) return run;
  const pip = run.army.units.find((u) => u.pip);
  if (!pip) return run;
  const units = run.army.units.slice();
  if (choice === 'forge') {
    units[units.indexOf(pip)] = { ...pip, def: 'gearknight' };
  } else {
    // Join just ahead of Pip, or use the nearest open cell when that spot is occupied.
    const cells = Array.from({ length: LANE.gridRows * LANE.gridCols }, (_, i) => ({ col: i % LANE.gridCols, row: Math.floor(i / LANE.gridCols) }));
    const distance = (cell: { col: number; row: number }) => Math.abs(cell.col - (pip.col - 1)) + Math.abs(cell.row - pip.row);
    const spot = cells.sort((a, b) => distance(a) - distance(b)).find((p) => !units.some((u) => u.col === p.col && u.row === p.row));
    if (!spot) return run;
    units.push({ ...spot, owner: 0, def: 'brass-captain', invested: 0 });
  }
  return { ...run, status: 'map', watch: { ...run.watch, rescue: choice }, army: { ...run.army, units } };
}

import { Rng } from '../sim/rng.ts';
import type { GameData } from '../sim/types.ts';
import { pack } from './pack.ts';
import type { RunMods } from './rules.ts';

/**
 * Curses: run-long burdens from events and risky relics. Like relics they change a copy of the
 * game data or the run's modifiers; a shop lifts one for lumber.
 */
export interface CurseDef {
  id: string;
  name: string;
  /** One HUD line, upper case. */
  text: string;
  data?: (d: GameData) => GameData;
  run?: Partial<RunMods>;
}

const CURSE_LIST: CurseDef[] = [
  {
    id: 'leaky-roof',
    name: 'Leaky Roof',
    text: 'THE KING NO LONGER REGENERATES ON HIS OWN',
    data: (d) => ({ ...d, units: { ...d.units, [d.rules.king.unit]: { ...d.units[d.rules.king.unit]!, hpRegen: 0 } } }),
  },
  {
    id: 'heavy-pockets',
    name: 'Heavy Pockets',
    text: 'DRAFTS OFFER ONE FIGHTER LESS',
    run: { draftOptions: -1 },
  },
];

const CURSES: Record<string, CurseDef> = Object.fromEntries(CURSE_LIST.map((c) => [c.id, c]));

export function allCurses(): CurseDef[] {
  return [...CURSE_LIST, ...(pack().curses ?? [])];
}

export function curseDef(id: string): CurseDef | undefined {
  return Object.hasOwn(CURSES, id) ? CURSES[id] : pack().curses?.find((c) => c.id === id);
}

/** A curse the run doesn't carry yet (undefined once it has them all). */
export function randomCurse(rng: Rng, owned: readonly string[]): string | undefined {
  const pool = allCurses().filter((c) => !owned.includes(c.id));
  return rng.pick(pool)?.id;
}

/** Game data with the curses' data changes applied (unknown ids are ignored). */
export function applyCurses(d: GameData, curses: readonly string[]): GameData {
  let out = d;
  for (const id of curses) {
    const c = curseDef(id);
    if (c?.data) out = c.data(out);
  }
  return out;
}

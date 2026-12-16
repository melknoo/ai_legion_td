import type { GameData } from '../sim/types.ts';
import { pack } from './pack.ts';
import type { RunMods } from './rules.ts';
import type { RunState } from './run.ts';

/**
 * Talents: small permanent boons bought with renown between runs. A run takes a snapshot of the
 * profile's talent levels when it starts (`RunState.talents`), so buying one never changes a run
 * in progress. The definitions come with the full game's pack; the demo has none.
 */
export type TalentBranch = 'treasury' | 'crown' | 'scouting';

export interface TalentDef {
  id: string;
  branch: TalentBranch;
  name: string;
  /** What one level gives, upper case. */
  text: string;
  /** Renown price of each level; its length is the highest level. */
  costs: number[];
  /** Run modifiers per level. */
  run?: Partial<RunMods>;
  data?: (d: GameData, level: number) => GameData;
  /** Changes the fresh run (gold, wisps, roster ...). */
  start?: (run: RunState, level: number, base: GameData) => void;
}

export const TALENT_BRANCHES: readonly TalentBranch[] = ['treasury', 'crown', 'scouting'];

export function allTalents(): TalentDef[] {
  return pack().meta?.talents ?? [];
}

export function talentDef(id: string): TalentDef | undefined {
  return allTalents().find((t) => t.id === id);
}

/** Levels as a run or profile holds them: known talents only, capped at their highest level. */
export function talentLevels(levels: Readonly<Record<string, number>> | undefined): [TalentDef, number][] {
  if (!levels) return [];
  return allTalents().flatMap((t): [TalentDef, number][] => {
    const level = Object.hasOwn(levels, t.id) ? Math.min(t.costs.length, Math.floor(levels[t.id]!)) : 0;
    return level > 0 ? [[t, level]] : [];
  });
}

/** Game data with the talents' data changes applied. */
export function applyTalents(d: GameData, levels: Readonly<Record<string, number>> | undefined): GameData {
  let out = d;
  for (const [t, level] of talentLevels(levels)) if (t.data) out = t.data(out, level);
  return out;
}

import type { GameData } from '../sim/types.ts';
import { villageProgress } from './village.ts';
import { award, type AchievementDef } from './achievements.ts';
import { campaignBuilders } from './draft.ts';
import { pack } from './pack.ts';
import { HISTORY, type Profile, type RunRecord } from './profile.ts';
import { DIFFICULTIES } from './rules.ts';
import type { RunState } from './run.ts';
import { talentDef, type TalentDef } from './talents.ts';

/**
 * Progress between runs: renown for every finished run (also a lost one), spent on talents and
 * builders. Pure functions on the profile. The pack says what there is to buy (`pack().meta`);
 * without it (the demo) every builder is open and renown is only counted.
 */
export interface PackMeta {
  /** Builders open from the start. */
  starters: string[];
  /** Renown price of every other builder. */
  builderCosts: Record<string, number>;
  talents: TalentDef[];
}

export const RENOWN = { wave: 1, elite: 5, boss: 15, win: 25, hardBonus: 0.5 } as const;

/** Renown a finished run is worth. */
export function renownFor(run: RunState): number {
  const s = run.stats;
  const base = s.waves * RENOWN.wave + s.elites * RENOWN.elite + s.bosses * RENOWN.boss + (run.status === 'won' ? RENOWN.win : 0);
  return Math.round(base * (1 + (run.difficulty > 0 ? RENOWN.hardBonus : 0)));
}

export interface Settlement {
  profile: Profile;
  record: RunRecord;
  /** Achievements the run earned. */
  earned: AchievementDef[];
}

/**
 * Books a finished run (won or lost, not the prologue) into the profile: renown, stats, the
 * records and the relic collection, and the run is gone. Null for anything else.
 */
export function settleRun(profile: Profile, run: RunState): Settlement | null {
  if (run.watch || (run.status !== 'won' && run.status !== 'lost')) return null;
  const won = run.status === 'won';
  const record: RunRecord = { builder: run.builder, won, act: run.act, waves: run.stats.waves, difficulty: run.difficulty, renown: renownFor(run) };
  const m = profile.meta;
  const next: Profile = {
    ...profile,
    meta: {
      ...m,
      village: villageProgress(m.village, run),
      renown: m.renown + record.renown,
      stats: {
        runs: m.stats.runs + 1,
        wins: m.stats.wins + (won ? 1 : 0),
        waves: m.stats.waves + run.stats.waves,
        elites: m.stats.elites + run.stats.elites,
        bosses: m.stats.bosses + run.stats.bosses,
        bestAct: Math.max(m.stats.bestAct, run.act),
      },
      history: [record, ...m.history].slice(0, HISTORY),
      seenRelics: [...new Set([...m.seenRelics, ...run.relics])],
      wonWith: won && !m.wonWith.includes(run.builder) ? [...m.wonWith, run.builder] : m.wonWith,
    },
  };
  delete next.run;
  const awarded = award(next, run);
  return { profile: awarded.profile, record, earned: awarded.earned };
}

/** True when the build has something to spend renown on. */
export function hasMeta(): boolean {
  return !!pack().meta;
}

export function builderCost(builder: string): number {
  const costs = pack().meta?.builderCosts;
  return costs && Object.hasOwn(costs, builder) ? costs[builder]! : 0;
}

/** Builders the profile can start a run with (all of them in builds without unlocks). */
export function builderUnlocked(profile: Profile, builder: string): boolean {
  const meta = pack().meta;
  return !meta || meta.starters.includes(builder) || profile.meta.builders.includes(builder);
}

export function unlockBuilder(profile: Profile, base: GameData, builder: string): Profile {
  const cost = builderCost(builder);
  if (!campaignBuilders(base).includes(builder) || builderUnlocked(profile, builder) || cost <= 0 || profile.meta.renown < cost) return profile;
  return { ...profile, meta: { ...profile.meta, renown: profile.meta.renown - cost, builders: [...profile.meta.builders, builder] } };
}

export function talentLevel(profile: Profile, id: string): number {
  const def = talentDef(id);
  const level = Object.hasOwn(profile.meta.talents, id) ? profile.meta.talents[id]! : 0;
  return def ? Math.min(def.costs.length, Math.max(0, Math.floor(level))) : 0;
}

/** Price of the talent's next level; null when it is maxed (or unknown). */
export function talentCost(profile: Profile, id: string): number | null {
  return talentDef(id)?.costs[talentLevel(profile, id)] ?? null;
}

export function buyTalent(profile: Profile, id: string): Profile {
  const cost = talentCost(profile, id);
  if (cost === null || profile.meta.renown < cost) return profile;
  return { ...profile, meta: { ...profile.meta, renown: profile.meta.renown - cost, talents: { ...profile.meta.talents, [id]: talentLevel(profile, id) + 1 } } };
}

/** Difficulties the profile may pick: the second one opens with the first win. */
export function difficultiesOpen(profile: Profile): number {
  return profile.meta.stats.wins > 0 ? DIFFICULTIES.length : 1;
}

import type { GameData } from '../sim/types.ts';
import { applyCurses } from './curses.ts';
import { pack } from './pack.ts';
import { applyRelics } from './relics.ts';
import { applyTalents } from './talents.ts';

/** Campaign tuning. Numbers are first guesses; tools/campaign/sim.ts is the place to check them. */
export const ROSTER_CAP = 10;
/** Waves per act; the last one is the act boss. */
export const ACT_WAVES = 10;
/** Tier window of drafted fighters per act; elites and bosses offer one tier higher. */
export const DRAFT_TIERS: Record<number, [number, number]> = { 1: [1, 3], 2: [2, 5], 3: [4, 6] };
export const DRAFT_OPTIONS = 3;
/** Own builder fighters offered first, at most this many per draft; the rest come from other builders. */
export const DRAFT_OWN_MAX = 2;
/** Lumber prices in the shop, lumber for skipping a draft. */
export const PRICES = { relic: 90, heal: 50, draft: 60, cleanse: 60 } as const;
export const SKIP_LUMBER = 20;
/** Share of the king's max HP healed at a rest and bought in the shop. */
export const REST_HEAL = 0.3;
export const SHOP_HEAL = 0.25;
/** Healed when an act's boss falls, before the next act. */
export const ACT_HEAL = 0.5;
/** The most one wave's leaks may cost the king (share of max HP), see CampaignConfig.kingGuard. Boss waves have no guard. */
export const KING_GUARD = 0.35;

/** Run modifiers that relics, curses and talents add up to (ops.ts `runMods`). */
export interface RunMods {
  /** Fighters offered in a draft, on top of DRAFT_OPTIONS. */
  draftOptions: number;
  /** Share taken off shop prices. */
  shopDiscount: number;
  /** Added to the share a rest heals. */
  restHeal: number;
  /** Gold income per wave on top of the base income. */
  income: number;
  /** Added to the share the king heals between acts. */
  actHeal: number;
  /** Added to the king's guard cap (negative: a wave's leaks cost less). */
  guard: number;
  /** Lumber on top of what a skipped draft pays. */
  skipLumber: number;
}
export const NO_RUN_MODS: Readonly<RunMods> = { draftOptions: 0, shopDiscount: 0, restHeal: 0, income: 0, actHeal: 0, guard: 0, skipLumber: 0 };

export interface Difficulty {
  name: string;
  /** Empty for the standard game. */
  text: string;
  hp: number;
  damage: number;
}
export const DIFFICULTIES: readonly Difficulty[] = [
  { name: 'Normal', text: '', hp: 1, damage: 1 },
  // +25 % HP and +15 % damage left the headless runs 3 of 95 wins: a wall, not a harder game.
  { name: 'Hard', text: 'CREEPS +15% HP AND +10% DAMAGE', hp: 1.15, damage: 1.1 },
];

/**
 * Balance values found with the headless runs (tools/campaign/sim.ts, which can override them for
 * an experiment: --boss-hp=, --income=, --income-act=). Numbers of 16.12.2026, 95 runs each, in
 * docs/campaign.md.
 */
export const TUNING = {
  /**
   * HP of the act bosses relative to the classic game. Campaign armies are smaller (no income from
   * sends), and a boss wave has no king's guard: at full HP most runs ended at the first boss.
   */
  bossHp: 0.7,
  /** Factor on the base income per wave. On its own it changed little. */
  income: 1,
  /**
   * More income in later acts: act n multiplies it by 1 + (n - 1) * this. Classic armies grow on
   * the income of their sends; without it the campaign fell behind the waves from about wave 17.
   */
  incomeAct: 1,
};

/** Base income per wave cleared (classic income comes from sends, which the campaign has none of). */
export function incomeAt(wave: number): number {
  const act = Math.floor((wave - 1) / ACT_WAVES);
  return Math.round((4 + 2 * wave) * TUNING.income * (1 + act * TUNING.incomeAct));
}

/** Stable 32-bit seed from a run seed and labels (FNV-1a). */
export function seedFor(seed: number, ...parts: (string | number)[]): number {
  let h = 0x811c9dc5 ^ (seed >>> 0);
  for (const ch of parts.join('|')) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  return h >>> 0;
}

/** King max HP for a number of HP upgrades, as Game.upgradeKing adds them. */
export function kingMaxHp(d: GameData, hpLevel: number): number {
  const k = d.rules.king;
  let hp = d.units[k.unit]!.hp;
  for (let l = 1; l <= hpLevel; l++) hp += k.hpBase + k.hpStep * l;
  return hp;
}

/** The pack's finale: the endless last wave as one wave of a fixed size. */
function withFinale(d: GameData): GameData {
  const f = pack().finale;
  const wave = f && d.waves[f.wave - 1];
  if (!f || !wave) return d;
  const waves = d.waves.slice();
  waves[f.wave - 1] = { creep: wave.creep, count: f.count, levelBonus: wave.levelBonus };
  if (!f.boss) return { ...d, waves };
  const u = d.units[wave.creep]!;
  const { name, hp, armor, damage, cooldownMs } = f.boss;
  const boss = { ...u, name, hp, armor, boss: true, attack: { ...u.attack, damage, cooldownMs } };
  return { ...d, waves, units: { ...d.units, [wave.creep]: boss } };
}

/** Act bosses at the campaign's strength. */
function withBosses(d: GameData): GameData {
  if (TUNING.bossHp === 1) return d;
  const units = { ...d.units };
  for (const { creep } of d.waves) {
    const u = d.units[creep];
    if (u?.boss) units[creep] = { ...u, hp: Math.round(u.hp * TUNING.bossHp) };
  }
  return { ...d, units };
}

function withDifficulty(d: GameData, level: number): GameData {
  const diff = DIFFICULTIES[level];
  if (!diff || (diff.hp === 1 && diff.damage === 1)) return d;
  const units = { ...d.units };
  for (const { creep } of d.waves) {
    const u = d.units[creep];
    if (!u) continue;
    units[creep] = {
      ...u,
      hp: Math.round(u.hp * diff.hp),
      attack: { ...u.attack, damage: [Math.round(u.attack.damage[0] * diff.damage), Math.round(u.attack.damage[1] * diff.damage)] },
    };
  }
  return { ...d, units };
}

/**
 * Game data for campaign nodes: no sends, no arena, no wave-based king buffs; then the
 * difficulty, the relics and the curses.
 */
export function campaignData(
  base: GameData,
  relics: readonly string[],
  curses: readonly string[] = [],
  difficulty = 0,
  talents?: Readonly<Record<string, number>>,
): GameData {
  const d: GameData = {
    ...withFinale(withBosses(base)),
    mercs: {},
    rules: {
      ...base.rules,
      arenaWaves: [],
      // Nodes can replay a wave number, so wave-based king buffs would stack; the king grows by upgrades and relics.
      king: { ...base.rules.king, buffEvery: Number.MAX_SAFE_INTEGER, grants: [] },
    },
  };
  return applyCurses(applyRelics(applyTalents(withDifficulty(d, difficulty), talents), relics), curses);
}

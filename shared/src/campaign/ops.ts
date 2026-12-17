import { Rng } from '../sim/rng.ts';
import type { GameData } from '../sim/types.ts';
import { curseDef } from './curses.ts';
import { draftOptions } from './draft.ts';
import { AFFIX_IDS, findNode } from './map.ts';
import { relicDef } from './relics.ts';
import { talentLevels } from './talents.ts';
import { DRAFT_OPTIONS, DRAFT_TIERS, NO_RUN_MODS, campaignData, kingMaxHp, type RunMods } from './rules.ts';
import type { RunState } from './run.ts';
import { pack } from './pack.ts';
import { FACILITIES } from './village.ts';
import { journeyData } from './journey.ts';
import { watchData } from './watch.ts';

/**
 * Building blocks for changing a run: used by the run's own transitions (run.ts) and by events,
 * also those of the full game's pack. All of them change the run they are given, so callers hand
 * in a copy.
 */

/** Data the run's games use: the base data with campaign rules, difficulty, relics and curses. */
export function runData(run: RunState, base: GameData): GameData {
  const data = campaignData(base, run.relics, run.curses, run.difficulty, run.talents);
  return run.watch ? watchData(data, run.wave) : journeyData(run, data);
}

export function kingMax(run: RunState, base: GameData): number {
  return kingMaxHp(runData(run, base), run.army.king.levels.hp);
}

/** What the run's relics and curses add up to. */
export function runMods(run: RunState): RunMods {
  const mods: RunMods = { ...NO_RUN_MODS };
  const add = (part?: Partial<RunMods>) => {
    for (const k of Object.keys(mods) as (keyof RunMods)[]) mods[k] += part?.[k] ?? 0;
  };
  if (run.journey?.decision !== undefined) add(pack().story?.fork?.choices[run.journey.decision]?.mods);
  if (run.journey?.facility) add(FACILITIES[run.journey.facility - 1]?.mods);
  for (const id of run.relics) add(relicDef(id)?.run);
  for (const id of run.curses) add(curseDef(id)?.run);
  for (const [t, level] of talentLevels(run.talents)) for (let i = 0; i < level; i++) add(t.run);
  return mods;
}

export function gainRelic(run: RunState, base: GameData, id: string): boolean {
  if (!relicDef(id) || run.relics.includes(id)) return false;
  const before = kingMax(run, base);
  run.relics.push(id);
  // A relic that makes the king bigger also fills the new HP.
  run.army.king.hp += Math.max(0, kingMax(run, base) - before);
  return true;
}

export function loseRelic(run: RunState, base: GameData, id: string): boolean {
  const i = run.relics.indexOf(id);
  if (i < 0) return false;
  run.relics.splice(i, 1);
  run.army.king.hp = Math.min(run.army.king.hp, kingMax(run, base));
  return true;
}

export function addCurse(run: RunState, base: GameData, id: string): boolean {
  if (!curseDef(id) || run.curses.includes(id)) return false;
  run.curses.push(id);
  run.army.king.hp = Math.min(run.army.king.hp, kingMax(run, base));
  return true;
}

/** Heals the king by a share of his max HP. */
export function heal(run: RunState, base: GameData, share: number): void {
  const max = kingMax(run, base);
  run.army.king.hp = Math.min(max, run.army.king.hp + Math.round(max * share));
}

/** Costs the king a share of his max HP; never the last point (events don't end runs). */
export function hurtKing(run: RunState, base: GameData, share: number): void {
  run.army.king.hp = Math.max(1, run.army.king.hp - Math.round(kingMax(run, base) * share));
}

/**
 * A draft offer for the run: the act's tier window (`tierBonus` raises its top), one option more
 * or less from relics and curses, and the one-off twists events leave behind (used up here).
 */
export function draftFor(run: RunState, base: GameData, rng: Rng, tierBonus = 0): string[] {
  const tiers = DRAFT_TIERS[run.act] ?? DRAFT_TIERS[Math.max(...Object.keys(DRAFT_TIERS).map(Number))]!;
  const window: [number, number] = [tiers[0], Math.min(6, tiers[1] + tierBonus)];
  let count = DRAFT_OPTIONS + runMods(run).draftOptions;
  if (run.draftBonus) {
    count++;
    if (--run.draftBonus <= 0) delete run.draftBonus;
  }
  let builder = run.builder;
  if (run.rival) {
    builder = run.rival.builder;
    if (--run.rival.drafts <= 0) delete run.rival;
  }
  return draftOptions(base, builder, run.army.players[0]!.fighters, window, rng, Math.max(2, count));
}

/** Queues a draft; the player picks once the current screen is done. */
export function queueDraft(run: RunState, options: string[]): void {
  if (options.length) run.rewards.push({ kind: 'draft', options });
}

export function queueRelics(run: RunState, options: string[]): void {
  if (options.length) run.rewards.push({ kind: 'relic', options });
}

/**
 * Turns the node the run stands on into an elite fight that starts at once (an event gone wrong,
 * or picked on purpose). `prize`: gold paid on top of the elite's rewards.
 */
export function ambush(run: RunState, rng: Rng, prize = 0): void {
  const node = run.at ? findNode(run.map, run.at) : undefined;
  if (!node) return;
  node.kind = 'elite';
  node.affix = rng.pick(AFFIX_IDS)!;
  if (prize > 0) node.prize = prize;
  delete run.event;
  run.status = 'battle';
}

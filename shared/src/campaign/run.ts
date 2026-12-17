import type { CampaignConfig, CampaignStart } from '../sim/game.ts';
import { Rng } from '../sim/rng.ts';
import type { GameData } from '../sim/types.ts';
import { watchMap, type WatchState } from './watch.ts';
import { depart, type Journey, type Rescue, type PipForm } from './journey.ts';
import { completeMission, missionAt } from './missions.ts';
import { starterOptions } from './draft.ts';
import { eventDef, pickEvent } from './events.ts';
import { AFFIXES, findNode, generateAct, isFight, isFinale, type ActMap, type MapNode } from './map.ts';
import { draftFor, gainRelic, heal, kingMax, queueDraft, queueRelics, runData, runMods } from './ops.ts';
import { pack } from './pack.ts';
import { PIGGY_BANK, PIGGY_MAX, PIGGY_RATE, relicOptions } from './relics.ts';
import { talentLevels } from './talents.ts';
import {
  ACT_HEAL,
  ACT_WAVES,
  DIFFICULTIES,
  KING_GUARD,
  PRICES,
  REST_HEAL,
  ROSTER_CAP,
  SHOP_HEAL,
  SKIP_LUMBER,
  incomeAt,
  seedFor,
} from './rules.ts';

export { kingMax, runData } from './ops.ts';

/**
 * A campaign run: pure data plus pure transitions (each returns a new state, invalid actions return
 * the input unchanged). The client renders it and persists it; battles run in a normal Game built
 * from `nodeBattle`, whose snapshot comes back through `finishBattle`.
 */
export const RUN_VERSION = 3;

/** `act`: an act's boss is beaten and its rewards are taken; `nextAct` moves on. */
export type RunStatus = 'rescue' | 'map' | 'battle' | 'reward' | 'shop' | 'rest' | 'event' | 'act' | 'won' | 'lost';

export type Reward = { kind: 'draft'; options: string[] } | { kind: 'relic'; options: string[] };

export type ShopOffer =
  | { kind: 'relic'; relic: string; price: number; sold?: boolean }
  /** `cleanse` lifts the oldest curse. */
  | { kind: 'heal' | 'draft' | 'cleanse'; price: number; sold?: boolean };

export interface RunStats {
  waves: number;
  nodes: number;
  leaks: number;
  elites: number;
  bosses: number;
}

export interface RunState {
  /** Absent in free expeditions and existing saves. */
  watch?: WatchState;
  /** Optional so saved expeditions retain their rules. */
  journey?: Journey;
  version: number;
  seed: number;
  builder: string;
  /** Index into DIFFICULTIES. */
  difficulty: number;
  /** 1-based; one past the pack's acts while the finale is played. */
  act: number;
  map: ActMap;
  /** Next wave the run fights (absolute wave number). Only fights advance it, so detours skip nothing. */
  wave: number;
  /** Node entered last (null before the first of an act). */
  at: string | null;
  visited: string[];
  relics: string[];
  curses: string[];
  /** Events met so far: a run shows each once before any repeats. */
  seenEvents: string[];
  /** Story scenes already shown (ids the client picks, e.g. `intro-2`). */
  told: string[];
  /** The profile's talent levels when the run began. */
  talents?: Record<string, number>;
  /** The event on screen; `result` once a choice is made. */
  event?: { id: string; result?: string };
  /** Drafts left that offer one fighter more. */
  draftBonus?: number;
  /** Drafts left that draw on another builder's fighters. */
  rival?: { builder: string; drafts: number };
  /** Army between nodes. players[i].income holds only the extra income (king upgrades); base income is added per node. */
  army: CampaignStart;
  /** Choices still to make, first one shown. */
  rewards: Reward[];
  /** Where to go once the rewards are done. */
  returnTo: 'map' | 'shop' | 'act';
  shop: ShopOffer[];
  status: RunStatus;
  stats: RunStats;
}

const clone = (run: RunState): RunState => JSON.parse(JSON.stringify(run)) as RunState;

export interface RunOptions {
  origin?: { rescue: Rescue; pip?: PipForm; facility?: number };
  difficulty?: number;
  /** The profile's talent levels: the run keeps a copy and starts with what they give. */
  talents?: Record<string, number>;
}

export function newRun(d: GameData, seed: number, builder: string, options: RunOptions = {}): RunState {
  const r = d.rules;
  const difficulty = options.difficulty !== undefined && DIFFICULTIES[options.difficulty] ? options.difficulty : 0;
  const run: RunState = {
    version: RUN_VERSION,
    seed: seed >>> 0,
    builder,
    difficulty,
    act: 1,
    map: generateAct(seed, 1),
    wave: 1,
    at: null,
    visited: [],
    relics: [],
    curses: [],
    seenEvents: [],
    told: [],
    army: {
      players: [
        {
          gold: r.startGold,
          lumber: r.startLumber,
          income: 0,
          workers: r.startWorkers,
          farmLevel: 0,
          foodCap: r.startFood,
          // Both starters: a front-line fighter and a second one, so no pick can leave the lane without a front.
          fighters: starterOptions(d, builder),
        },
      ],
      units: [],
      king: { hp: d.units[r.king.unit]!.hp, levels: { hp: 0, attack: 0, regen: 0 } },
    },
    rewards: [],
    returnTo: 'map',
    shop: [],
    status: 'map',
    stats: { waves: 0, nodes: 0, leaks: 0, elites: 0, bosses: 0 },
  };
  if (options.origin) depart(run, options.origin);
  const talents = talentLevels(options.talents);
  if (talents.length) {
    run.talents = Object.fromEntries(talents.map(([t, level]) => [t.id, level]));
    // Talents that make the king bigger also fill the new HP.
    run.army.king.hp = kingMax(run, d);
    for (const [t, level] of talents) t.start?.(run, level, d);
    settleRewards(run);
  }
  if (run.journey) {
    // Talent supplies are delivered when the first cart reaches the woodcutters.
    const me = run.army.players[0]!;
    run.journey.supplies.lumber += me.lumber;
    run.journey.supplies.workers += me.workers;
    me.lumber = me.workers = 0;
  }
  return run;
}

export function newWatch(d: GameData, seed: number): RunState {
  const run = newRun(d, seed, 'clockwork');
  run.watch = { barricades: 3 };
  run.map = watchMap();
  const me = run.army.players[0]!;
  me.gold = d.units.cogling!.goldCost!;
  me.lumber = me.workers = 0;
  me.fighters = ['cogling'];
  return run;
}

export function currentNode(run: RunState): MapNode | undefined {
  return run.at ? findNode(run.map, run.at) : undefined;
}

/** Nodes the player can move to now. */
export function reachable(run: RunState): MapNode[] {
  if (run.status !== 'map') return [];
  const at = currentNode(run);
  if (!at) return run.map.rows[0] ?? [];
  return at.next.map((id) => findNode(run.map, id)!).filter(Boolean);
}

/** True while the run plays the pack's last battle (the map after the final act). */
export function inFinale(run: RunState): boolean {
  return !run.watch && isFinale(run.act);
}

const rngFor = (run: RunState, ...parts: (string | number)[]) => new Rng(seedFor(run.seed, ...parts));

/** A shop price after the run's discounts. */
function priced(run: RunState, price: number): number {
  return Math.max(1, Math.round(price * (1 - Math.min(0.9, runMods(run).shopDiscount))));
}

export function enterNode(run: RunState, base: GameData, nodeId: string): RunState {
  if (!reachable(run).some((n) => n.id === nodeId)) return run;
  const next = clone(run);
  const node = findNode(next.map, nodeId)!;
  if (next.journey) delete next.journey.report;
  next.at = node.id;
  next.visited.push(node.id);
  next.stats.nodes++;
  switch (node.kind) {
    case 'battle':
    case 'elite':
    case 'boss':
      next.status = 'battle';
      break;
    case 'shop': {
      const rng = rngFor(next, 'shop', node.id);
      const cleanse: ShopOffer[] = next.curses.length ? [{ kind: 'cleanse', price: priced(next, PRICES.cleanse) }] : [];
      next.shop = [
        ...relicOptions(rng, next.relics, 2).map((relic): ShopOffer => ({ kind: 'relic', relic, price: priced(next, PRICES.relic) })),
        { kind: 'heal', price: priced(next, PRICES.heal) },
        { kind: 'draft', price: priced(next, PRICES.draft) },
        ...cleanse,
      ];
      next.status = 'shop';
      break;
    }
    case 'rest':
      next.status = 'rest';
      break;
    case 'treasure':
      treasure(next, node);
      break;
    case 'event': {
      const id = pickEvent(rngFor(next, 'event', node.id), next.act, next.seenEvents);
      // A build without events: the node is a treasure.
      if (!id) {
        treasure(next, node);
        break;
      }
      next.event = { id };
      if (!next.seenEvents.includes(id)) next.seenEvents.push(id);
      next.status = 'event';
      break;
    }
  }
  return next;
}

function treasure(run: RunState, node: MapNode): void {
  run.rewards = [];
  queueRelics(run, relicOptions(rngFor(run, 'treasure', node.id), run.relics, 2));
  run.returnTo = 'map';
  settleRewards(run);
}

/**
 * Waves a fight node plays: the run's next two. The boss keeps its own wave; once the act's last
 * normal wave is reached, further fights replay the last two (no boss creeps before the boss).
 */
export function nodeWaves(run: RunState, node: MapNode): [number, number] | null {
  if (run.watch || node.kind === 'boss') return node.waves ?? null;
  if (!isFight(node)) return null;
  const offset = (run.act - 1) * ACT_WAVES;
  const last = offset + ACT_WAVES - 1;
  const first = Math.min(Math.max(run.wave, offset + 1), last - 1);
  return [first, first + 1];
}

/** Income a node adds for its fights: the base income of its first wave and what relics give. */
function nodeIncome(run: RunState, firstWave: number): number {
  if (run.journey && firstWave === 1) return 0;
  return Math.max(0, incomeAt(firstWave) + runMods(run).income);
}

export interface NodeBattle {
  data: GameData;
  seed: number;
  campaign: CampaignConfig;
  node: MapNode;
}

/** Everything needed to start the current combat node's Game (same node → same seed → same waves). */
export function nodeBattle(run: RunState, base: GameData): NodeBattle | null {
  const node = currentNode(run);
  const waves = node && nodeWaves(run, node);
  if (run.status !== 'battle' || !node || !waves) return null;
  const data = runData(run, base);
  const [firstWave, lastWave] = waves;
  const start: CampaignStart = JSON.parse(JSON.stringify(run.army)) as CampaignStart;
  if (!run.watch) for (const p of start.players) p.income += nodeIncome(run, firstWave);
  const mission = missionAt(run, firstWave);
  const creep = data.waves[firstWave - 1]?.creep ?? '';
  const affix = node.affix && Object.hasOwn(AFFIXES, node.affix) ? AFFIXES[node.affix]!.make(data, creep) : undefined;
  return {
    data,
    seed: seedFor(run.seed, 'battle', node.id),
    node,
    campaign: {
      firstWave,
      lastWave,
      start,
      ...(affix ? { affix } : {}),
      ...(inFinale(run) && pack().finale?.boss ? { stages: pack().finale!.boss!.stages } : {}),
      ...(mission ? { objective: { title: mission.title, escorts: mission.carts?.count } } : {}),
      ...(run.journey ? { manual: mission?.rule !== 'night', order: mission?.rule, pipRank: run.journey.rank, marching: firstWave === 1 } : {}),
      // The prologue has its barricades instead; the last battle is all or nothing.
      ...(run.watch ? { watch: { ...run.watch } } : inFinale(run) ? {} : { kingGuard: Math.max(0.1, KING_GUARD + runMods(run).guard) }),
    },
  };
}

export interface BattleResult {
  won: boolean;
  /** Game.campaignState() after the node (required when won). */
  state?: CampaignStart;
  leaks?: number;
}

export function finishBattle(run: RunState, base: GameData, result: BattleResult): RunState {
  const node = currentNode(run);
  const waves = node && nodeWaves(run, node);
  if (run.status !== 'battle' || !node || !waves) return run;
  const next = clone(run);
  next.stats.leaks += result.leaks ?? 0;
  if (!result.won || !result.state) {
    if (next.watch && --next.watch.barricades > 0) {
      // Retry from the saved build phase. Never keep purchases or gold from a failed attempt.
      next.watch.retry = true;
      next.army.king.hp = kingMax(next, base);
      return next;
    }
    next.army.king.hp = 0;
    next.status = 'lost';
    return next;
  }
  const [firstWave, lastWave] = waves;
  next.wave = Math.max(next.wave, lastWave + 1);
  next.army = JSON.parse(JSON.stringify(result.state)) as CampaignStart;
  next.stats.waves += lastWave - firstWave + 1;
  if (next.watch) {
    delete next.watch.retry;
    if (lastWave === 1) next.army.players[0]!.fighters.push('rifler');
    next.status = node.kind === 'boss' ? 'won' : lastWave === 3 ? 'rescue' : 'map';
    return next;
  }
  for (const p of next.army.players) p.income = Math.max(0, p.income - nodeIncome(run, firstWave));
  if (next.journey && firstWave === 1) {
    const me = next.army.players[0]!;
    me.lumber += next.journey.supplies.lumber;
    me.workers += next.journey.supplies.workers;
    next.journey.supplies = { lumber: 0, workers: 0 };
  }
  const mission = missionAt(run, firstWave);
  if (mission) completeMission(next, base, mission, result.leaks ?? 0);
  if (node.prize) for (const p of next.army.players) p.gold += node.prize;
  if (next.relics.includes(PIGGY_BANK)) {
    for (const p of next.army.players) p.gold += Math.min(PIGGY_MAX, Math.floor(p.gold * PIGGY_RATE));
  }
  const boss = node.kind === 'boss';
  if (boss) {
    next.stats.bosses++;
    if (next.journey) next.journey.rank++;
  }
  if (boss && (inFinale(next) || (next.act >= pack().acts && !pack().finale))) {
    next.status = 'won';
    return next;
  }
  const rng = rngFor(next, 'reward', node.id);
  next.rewards = [];
  // An act's boss: a boss relic first, then the draft, and the king catches his breath.
  if (boss) {
    queueRelics(next, relicOptions(rng, next.relics, 3, true));
    heal(next, base, ACT_HEAL + runMods(next).actHeal);
  }
  queueDraft(next, draftFor(next, base, rng, node.kind === 'elite' || boss ? 1 : 0));
  if (node.kind === 'elite') {
    next.stats.elites++;
    queueRelics(next, relicOptions(rng, next.relics, 2));
  }
  next.returnTo = boss ? 'act' : 'map';
  settleRewards(next);
  return next;
}

/** Status after a change to the reward queue. */
function settleRewards(run: RunState): void {
  run.status = run.rewards.length ? 'reward' : run.returnTo;
}

/** Shared by the draft screen and the actual payout. */
export function skipLumber(run: RunState): number {
  return SKIP_LUMBER + runMods(run).skipLumber;
}

/**
 * Takes the current reward. `pick` = option index, or null to skip (a skipped draft pays lumber).
 * A draft into a full roster needs `replace`: the roster fighter to drop (built units stay).
 */
export function chooseReward(run: RunState, base: GameData, pick: number | null, replace?: string): RunState {
  const reward = run.rewards[0];
  if (run.status !== 'reward' || !reward) return run;
  if (pick !== null && !reward.options[pick]) return run;
  // The starting pick can't be skipped: an empty roster can't build anything.
  if (pick === null && reward.kind === 'draft' && run.army.players[0]!.fighters.length === 0) return run;
  const next = clone(run);
  const me = next.army.players[0]!;
  next.rewards.shift();
  if (pick === null) {
    if (reward.kind === 'draft') me.lumber += skipLumber(next);
  } else if (reward.kind === 'draft') {
    const id = reward.options[pick]!;
    if (me.fighters.length >= ROSTER_CAP) {
      const i = replace === undefined ? -1 : me.fighters.indexOf(replace);
      if (i < 0) return run;
      me.fighters.splice(i, 1);
    }
    me.fighters.push(id);
  } else {
    gainRelic(next, base, reward.options[pick]!);
  }
  settleRewards(next);
  return next;
}

/** After an act's boss and its rewards: on to the next act's map, or the stop before the finale. */
export function nextAct(run: RunState, decision?: number): RunState {
  if (run.status !== 'act') return run;
  const next = clone(run);
  const fork = pack().story?.fork;
  if (next.journey && fork?.after === run.act) {
    if (decision === undefined || !fork.choices[decision]) return run;
    next.journey.decision = decision;
  }
  next.act++;
  next.map = generateAct(next.seed, next.act);
  next.at = null;
  next.returnTo = 'map';
  next.status = 'map';
  return next;
}

/** Marks a story scene as shown. */
export function tell(run: RunState, id: string): RunState {
  return run.told.includes(id) ? run : { ...run, told: [...run.told, id] };
}

/** Takes choice `index` of the event on screen; its outcome stays up until `leaveEvent`. */
export function chooseEvent(run: RunState, base: GameData, index: number): RunState {
  const def = run.event && eventDef(run.event.id);
  const choice = def?.choices[index];
  if (run.status !== 'event' || !run.event || run.event.result !== undefined || !choice) return run;
  if (choice.can && !choice.can(run, base)) return run;
  const next = clone(run);
  next.rewards = [];
  const result = choice.apply(next, { base, rng: rngFor(next, 'event', next.at ?? '', index) });
  // A choice may start a fight at once (ops.ts `ambush`); then there is nothing to read.
  if (next.status === 'event' && next.event) next.event.result = result;
  return next;
}

export function leaveEvent(run: RunState): RunState {
  if (run.status !== 'event' || run.event?.result === undefined) return run;
  const next = clone(run);
  delete next.event;
  next.returnTo = 'map';
  settleRewards(next);
  return next;
}

export function shopBuy(run: RunState, base: GameData, index: number): RunState {
  const offer = run.shop[index];
  const me = run.army.players[0]!;
  if (run.status !== 'shop' || !offer || offer.sold || me.lumber < offer.price) return run;
  if (offer.kind === 'cleanse' && !run.curses.length) return run;
  const next = clone(run);
  const o = next.shop[index]!;
  next.army.players[0]!.lumber -= o.price;
  o.sold = true;
  if (o.kind === 'relic') gainRelic(next, base, o.relic);
  else if (o.kind === 'heal') heal(next, base, SHOP_HEAL);
  else if (o.kind === 'cleanse') next.curses.shift();
  else {
    next.rewards = [];
    queueDraft(next, draftFor(next, base, rngFor(next, 'shop-draft', next.at ?? '')));
    if (next.rewards.length) {
      next.returnTo = 'shop';
      settleRewards(next);
    }
  }
  return next;
}

export function leaveShop(run: RunState): RunState {
  if (run.status !== 'shop') return run;
  const next = clone(run);
  next.shop = [];
  next.status = 'map';
  return next;
}

/** Share of his max HP a rest heals the king in this run. */
export function restHeal(run: RunState): number {
  return REST_HEAL + runMods(run).restHeal;
}

/** Rest: heal the king, or train (one more worker; gold if workers are maxed). */
export function rest(run: RunState, base: GameData, choice: 'heal' | 'train'): RunState {
  if (run.status !== 'rest') return run;
  const next = clone(run);
  if (choice === 'heal') heal(next, base, restHeal(next));
  else {
    const me = next.army.players[0]!;
    if (me.workers < base.rules.maxWorkers) me.workers++;
    else me.gold += base.rules.workerCost;
  }
  next.status = 'map';
  return next;
}

/** Unknown or incompatible saves return null (never overwrite them). */
export function parseRun(json: string): RunState | null {
  try {
    const run = JSON.parse(json) as RunState;
    if (!run || !run.map?.rows || !run.army?.players?.length) return null;
    // v1 tied waves to map rows; carry on from the waves fought so far.
    if (run.version === 1) {
      run.wave = (run.stats?.waves ?? 0) + 1;
      run.version = 2;
    }
    // v2 knew one act: no curses, events, difficulty or boss count.
    if (run.version === 2) {
      run.difficulty = 0;
      run.curses = [];
      run.seenEvents = [];
      run.stats = { ...run.stats, bosses: 0 };
      run.version = 3;
    }
    if (run.version !== RUN_VERSION) return null;
    run.told ??= [];
    return run;
  } catch {
    return null;
  }
}

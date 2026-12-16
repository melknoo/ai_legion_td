import { afterEach, describe, expect, it } from 'vitest';
import { LEGION_DATA } from '../data/legion.ts';
import { botCommands } from '../sim/bot.ts';
import { Game } from '../sim/game.ts';
import { Rng } from '../sim/rng.ts';
import { campaignBuilders, draftOptions, fighterTier, starterOptions } from './draft.ts';
import { contentProblems } from './checks.ts';
import { allCurses } from './curses.ts';
import { allEvents, eventDef } from './events.ts';
import { MAP_ROWS, MIN_FIGHTS, findNode, generateAct, isFight, type ActMap, type MapNode } from './map.ts';
import { addCurse, ambush, draftFor, runMods } from './ops.ts';
import { DEMO_PACK, usePack, type CampaignPack } from './pack.ts';
import { RELICS, allRelics, applyRelics, relicDef, relicOptions, type RelicDef } from './relics.ts';
import { STORY_TEXT, actStory, allStory, endingStory, storyFor } from './story.ts';
import { CARD_TEXT, CHOICE_TEXT, SCENE_TEXT, wrapLines } from './text.ts';
import { ACT_HEAL, DIFFICULTIES, DRAFT_OPTIONS, KING_GUARD, PRICES, ROSTER_CAP, SKIP_LUMBER, campaignData, kingMaxHp } from './rules.ts';
import {
  RUN_VERSION,
  chooseEvent,
  chooseReward,
  enterNode,
  finishBattle,
  inFinale,
  kingMax,
  leaveEvent,
  leaveShop,
  newRun,
  nextAct,
  nodeBattle,
  parseRun,
  reachable,
  nodeWaves,
  rest,
  shopBuy,
  tell,
  type RunState,
} from './run.ts';

const D = LEGION_DATA;
/** New run with the starting pick made (the tier-2 fighter). */
const started = (seed: number, builder: string) => newRun(D, seed, builder);
/** Fights on every path from row 1 to the boss. */
function pathFights(map: ActMap): number[] {
  const walk = (n: MapNode, fights: number): number[] =>
    n.kind === 'boss' ? [fights] : n.next.flatMap((id) => walk(findNode(map, id)!, fights + (isFight(n) ? 1 : 0)));
  return map.rows[0]!.flatMap((n) => walk(n, 0));
}
const crossing = (a: [number, number], b: [number, number]) => (a[0] < b[0] && a[1] > b[1]) || (a[0] > b[0] && a[1] < b[1]);

describe('act map', () => {
  it('follows the row rules for many seeds', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const map = generateAct(seed, 1);
      expect(map.rows).toHaveLength(MAP_ROWS);
      expect(map.rows[0]!.every((n) => n.kind === 'battle')).toBe(true);
      expect(map.rows[MAP_ROWS - 2]!.every((n) => n.kind === 'rest')).toBe(true);
      expect(map.rows[MAP_ROWS - 1]!.map((n) => n.kind)).toEqual(['boss']);
      expect(map.rows.slice(2, 5).some((r) => r.some((n) => n.kind === 'shop'))).toBe(true);
      expect(map.rows.slice(0, 3).some((r) => r.some((n) => n.kind === 'elite'))).toBe(false);
      for (const row of map.rows.slice(1, -2)) for (const k of ['elite', 'shop', 'rest']) expect(row.filter((n) => n.kind === k).length).toBeLessThanOrEqual(1);
      for (const row of map.rows) {
        for (const n of row) {
          if (n.kind === 'elite') expect(n.affix).toBeDefined();
          if (n.row < MAP_ROWS) expect(n.next.length).toBeGreaterThan(0);
        }
      }
      // Waves only advance by fighting: every path to the boss has enough fights.
      expect(Math.min(...pathFights(map))).toBeGreaterThanOrEqual(MIN_FIGHTS);
      // Every node is reachable, and no two paths cross.
      for (let r = 1; r < map.rows.length; r++) {
        for (const n of map.rows[r]!) expect(map.rows[r - 1]!.some((m) => m.next.includes(n.id))).toBe(true);
        const edges = map.rows[r - 1]!.flatMap((m) => m.next.map((id) => [m.col, findNode(map, id)!.col] as [number, number]));
        for (const a of edges) for (const b of edges) expect(crossing(a, b)).toBe(false);
      }
    }
  });

  it('is deterministic; the boss plays wave 10', () => {
    expect(generateAct(7, 1)).toEqual(generateAct(7, 1));
    expect(generateAct(7, 1).rows.at(-1)![0]!.waves).toEqual([10, 10]);
  });
});

describe('draft', () => {
  it('offers missing own fighters first, then other builders, inside the tier window', () => {
    const builder = 'frost';
    const own = D.builders[builder]!.fighters;
    const opts = draftOptions(D, builder, [own[0]!], [1, 3], new Rng(1));
    expect(opts).toHaveLength(3);
    expect(opts.filter((id) => own.includes(id)).sort()).toEqual([own[1]!, own[2]!].sort());
    for (const id of opts) {
      expect(D.units[id]!.tier).toBeGreaterThanOrEqual(1);
      expect(D.units[id]!.tier).toBeLessThanOrEqual(3);
      expect(D.units[id]!.morph).toBeUndefined();
    }
    const full = draftOptions(D, builder, own, [1, 3], new Rng(2));
    expect(full.some((id) => own.includes(id))).toBe(false);
  });

  it('starts every builder (not the prophet) with its tier-1 and tier-2 fighter', () => {
    const builders = campaignBuilders(D);
    expect(builders).not.toContain('prophet');
    expect(builders).toContain('chimera');
    for (const b of builders) expect(starterOptions(D, b).map((id) => fighterTier(D, id))).toEqual([1, 2]);
    // Moonblade has no tier in the data: its cost rank stands in.
    expect(fighterTier(D, 'moonblade')).toBe(6);
  });
});

describe('relics', () => {
  it('change copies of the data only', () => {
    const before = JSON.stringify(D);
    const d = applyRelics(campaignData(D, []), Object.keys(RELICS));
    expect(JSON.stringify(D)).toBe(before);
    expect(d.units.king!.hp).toBeGreaterThan(D.units.king!.hp);
    expect(d.rules.lumberPerWorker).toBe(D.rules.lumberPerWorker + 1);
    expect(Object.keys(d.mercs)).toHaveLength(0);
    expect(d.rules.arenaWaves).toEqual([]);
  });

  it('are offered without duplicates or owned ones', () => {
    const opts = relicOptions(new Rng(3), ['whetstone'], 3);
    expect(new Set(opts).size).toBe(3);
    expect(opts).not.toContain('whetstone');
    expect(relicOptions(new Rng(3), Object.keys(RELICS), 2)).toEqual([]);
  });
});

/** Plays the current combat node with the bot in the player's seat. */
function playNode(run: RunState): RunState {
  const b = nodeBattle(run, D)!;
  const g = new Game({ seed: b.seed, data: b.data, players: [{ id: 'me', name: 'Me', team: 0, builder: run.builder }], campaign: b.campaign });
  for (let i = 0; i < 100_000 && g.phase !== 'over'; i++) {
    for (const cmd of botCommands(g, 0)) g.apply(cmd);
    g.tick();
  }
  const won = g.winner === 0;
  return finishBattle(run, D, { won, state: won ? g.campaignState() : undefined, leaks: g.players[0]!.leaks });
}

describe('run', () => {
  it('starts on the map with both starter fighters; the king at full HP', () => {
    const run = newRun(D, 5, 'grove');
    expect(run.status).toBe('map');
    expect(run.army.players[0]!.fighters).toEqual(starterOptions(D, 'grove'));
    expect(run.army.king.hp).toBe(kingMax(run, D));
    expect(reachable(run).map((n) => n.row)).toEqual([1, 1, 1]);
    expect(enterNode(run, D, 'nonsense')).toBe(run);
  });

  it('lets the player start the wave early, in the campaign only', () => {
    let run = started(5, 'grove');
    run = enterNode(run, D, reachable(run)[0]!.id);
    const b = nodeBattle(run, D)!;
    const g = new Game({ seed: b.seed, data: b.data, players: [{ id: 'me', name: 'Me', team: 0, builder: run.builder }], campaign: b.campaign });
    expect(g.phase).toBe('build');
    expect(g.apply({ type: 'startWave', player: 0 })).toEqual({ ok: true });
    g.tick();
    expect(g.phase).toBe('fight');
    expect(g.apply({ type: 'startWave', player: 0 }).ok).toBe(false);
    const classic = new Game({ seed: 1, data: D, players: [{ id: 'a', name: 'A', team: 0, builder: 'grove' }, { id: 'b', name: 'B', team: 1, builder: 'grove' }] });
    expect(classic.apply({ type: 'startWave', player: 0 })).toEqual({ ok: false, error: 'campaign only' });
  });

  it('plays a battle node, keeps the army and offers a draft', () => {
    let run = started(5, 'grove');
    run = enterNode(run, D, reachable(run)[0]!.id);
    expect(run.status).toBe('battle');
    const b = nodeBattle(run, D)!;
    expect([b.campaign.firstWave, b.campaign.lastWave]).toEqual([1, 2]);
    // Same node, same seed: a restarted node replays the same waves.
    expect(nodeBattle(run, D)!.seed).toBe(b.seed);
    run = playNode(run);
    expect(run.status).toBe('reward');
    expect(run.stats.waves).toBe(2);
    expect(run.wave).toBe(3);
    expect(run.army.units.length).toBeGreaterThan(0);
    expect(run.rewards[0]!.kind).toBe('draft');
    const pick = run.rewards[0]!.options[0]!;
    const after = chooseReward(run, D, 0);
    expect(after.army.players[0]!.fighters).toContain(pick);
    expect(after.status).toBe('map');
    const skipped = chooseReward(run, D, null);
    expect(skipped.army.players[0]!.lumber).toBe(run.army.players[0]!.lumber + SKIP_LUMBER);
    // Moving on: only the linked nodes of the next row.
    expect(reachable(after).every((n) => n.row === 2)).toBe(true);
  });

  it('fights the next waves in order: detours skip none, the last two repeat before the boss', () => {
    const run = started(5, 'grove');
    const battle = run.map.rows.flat().find((n) => n.kind === 'battle')!;
    const elite = { ...battle, kind: 'elite' as const };
    const boss = run.map.rows.at(-1)![0]!;
    const at = (wave: number) => ({ ...run, wave });
    expect(nodeWaves(at(1), battle)).toEqual([1, 2]);
    // Two fights in, then loot and a shop: the next fight still plays waves 5-6.
    expect(nodeWaves(at(5), battle)).toEqual([5, 6]);
    expect(nodeWaves(at(9), elite)).toEqual([8, 9]);
    expect(nodeWaves(at(12), battle)).toEqual([8, 9]);
    expect(nodeWaves(at(3), boss)).toEqual([10, 10]);
    expect(nodeWaves(run, run.map.rows.flat().find((n) => !isFight(n) && n.kind !== 'boss')!)).toBeNull();
  });

  it('needs a fighter to replace once the roster is full; built units stay', () => {
    let run = started(5, 'grove');
    run = enterNode(run, D, reachable(run)[0]!.id);
    run = playNode(run);
    run.army.players[0]!.fighters = Array.from({ length: ROSTER_CAP }, (_, i) => `x${i}`);
    expect(chooseReward(run, D, 0)).toBe(run);
    const replaced = chooseReward(run, D, 0, 'x3');
    expect(replaced.army.players[0]!.fighters).not.toContain('x3');
    expect(replaced.army.players[0]!.fighters).toHaveLength(ROSTER_CAP);
    expect(replaced.army.units).toEqual(run.army.units);
  });

  it('shops for lumber, rests and heals up to max HP', () => {
    let run = started(9, 'frost');
    run.status = 'shop';
    run.shop = [{ kind: 'relic', relic: 'tin-crown', price: 50 }, { kind: 'heal', price: 10 }];
    run.army.players[0]!.lumber = 55;
    run.army.king.hp = 100;
    run = shopBuy(run, D, 0);
    expect(run.relics).toEqual(['tin-crown']);
    expect(run.army.king.hp).toBe(100 + Math.round(D.units.king!.hp * 0.15));
    expect(shopBuy(run, D, 0)).toBe(run);
    expect(shopBuy(run, D, 1)).toBe(run);
    run = leaveShop(run);
    expect(run.status).toBe('map');
    run.status = 'rest';
    const healed = rest(run, D, 'heal');
    expect(healed.army.king.hp).toBe(Math.min(kingMax(run, D), run.army.king.hp + Math.round(kingMax(run, D) * 0.3)));
    expect(kingMax(run, D)).toBe(kingMaxHp(campaignData(D, ['tin-crown']), 0));
    const trained = rest(run, D, 'train');
    expect(trained.army.players[0]!.workers).toBe(run.army.players[0]!.workers + 1);
  });

  it('is lost when the king falls and round-trips through JSON', () => {
    let run = started(5, 'grove');
    run = enterNode(run, D, reachable(run)[0]!.id);
    const lost = finishBattle(run, D, { won: false });
    expect(lost.status).toBe('lost');
    expect(parseRun(JSON.stringify(run))).toEqual(run);
    expect(parseRun('{"version":99}')).toBeNull();
    // v1 saves (waves by map row) continue after the waves fought so far.
    const v1 = { ...run, version: 1, wave: undefined, stats: { ...run.stats, waves: 4 } };
    expect(parseRun(JSON.stringify(v1))).toMatchObject({ version: RUN_VERSION, wave: 5 });
    expect(parseRun('nope')).toBeNull();
    // v2 saves knew one act: they get the fields the acts added.
    const { curses: _c, seenEvents: _s, difficulty: _d, ...v2 } = { ...run, version: 2, stats: { waves: 2, nodes: 1, leaks: 0, elites: 0 } };
    expect(parseRun(JSON.stringify(v2))).toMatchObject({ version: RUN_VERSION, curses: [], seenEvents: [], difficulty: 0, stats: { waves: 2, bosses: 0 } });
  });
});

/** A stand-in for the full game's pack: three acts, a finale and a boss relic. */
const BOSS_RELIC: RelicDef = { id: 'test-banner', name: 'Test Banner', text: 'TEST', rarity: 'boss', run: { restHeal: 0.1 } };
const FULL: CampaignPack = { id: 'full', acts: 3, finale: { wave: 31, count: 6 }, relics: [BOSS_RELIC] };

/** Walks a run to its end without simulating fights: every battle is won with the army unchanged. */
function walk(run: RunState, onStep?: (run: RunState) => void): RunState {
  for (let step = 0; step < 400 && run.status !== 'won' && run.status !== 'lost'; step++) {
    onStep?.(run);
    if (run.status === 'map') run = enterNode(run, D, reachable(run)[0]!.id);
    else if (run.status === 'battle') run = finishBattle(run, D, { won: true, state: run.army });
    else if (run.status === 'reward') run = chooseReward(run, D, 0, run.army.players[0]!.fighters[0]);
    else if (run.status === 'shop') run = leaveShop(run);
    else if (run.status === 'rest') run = rest(run, D, 'heal');
    else if (run.status === 'act') run = nextAct(run);
    else if (run.status === 'event') {
      const def = eventDef(run.event!.id)!;
      if (run.event!.result === undefined) run = chooseEvent(run, D, def.choices.findIndex((c) => !c.can || c.can(run, D)));
      else run = leaveEvent(run);
    }
  }
  return run;
}

describe('acts', () => {
  afterEach(() => usePack(DEMO_PACK));

  it('ends the demo with the first boss', () => {
    const run = walk(newRun(D, 11, 'clockwork'));
    expect(run.status).toBe('won');
    expect(run.act).toBe(1);
    expect(run.stats.bosses).toBe(1);
    expect(nextAct(run)).toBe(run);
  });

  it('plays three acts and the finale with the full pack', () => {
    usePack(FULL);
    const acts: number[] = [];
    const bossWaves: number[] = [];
    const run = walk(newRun(D, 11, 'clockwork'), (r) => {
      if (r.status === 'act') acts.push(r.act);
      if (r.status === 'battle' && findNode(r.map, r.at!)!.kind === 'boss') bossWaves.push(nodeBattle(r, D)!.campaign.firstWave);
    });
    expect(run.status).toBe('won');
    expect(acts).toEqual([1, 2, 3]);
    expect(bossWaves).toEqual([10, 20, 30, 31]);
    expect(run.act).toBe(4);
    expect(inFinale(run)).toBe(true);
    expect(run.stats.bosses).toBe(4);
    // The only boss relic was offered and taken after the first boss.
    expect(run.relics).toContain(BOSS_RELIC.id);
    expect(runMods(run).restHeal).toBeCloseTo(0.1);
  });

  it('rewards an act boss with a boss relic, a higher draft and a healed king', () => {
    usePack(FULL);
    let run = newRun(D, 3, 'grove');
    const boss = run.map.rows.at(-1)![0]!;
    run = { ...run, at: boss.id, status: 'battle', wave: 10 };
    run.army.king.hp = 100;
    run = finishBattle(run, D, { won: true, state: run.army });
    expect(run.status).toBe('reward');
    expect(run.rewards.map((r) => r.kind)).toEqual(['relic', 'draft']);
    expect(run.rewards[0]!.options).toHaveLength(3);
    expect(run.rewards[0]!.options[0]).toBe(BOSS_RELIC.id);
    expect(run.rewards[1]!.options.every((id) => fighterTier(D, id) <= 4)).toBe(true);
    expect(run.army.king.hp).toBe(100 + Math.round(kingMax(run, D) * ACT_HEAL));
    run = chooseReward(chooseReward(run, D, null), D, null);
    expect(run.status).toBe('act');
    const act2 = nextAct(run);
    expect(act2).toMatchObject({ act: 2, at: null, status: 'map' });
    expect(reachable(act2)).toHaveLength(3);
    expect(nodeWaves(act2, reachable(act2)[0]!)).toEqual([11, 12]);
    expect(nodeWaves(act2, act2.map.rows.at(-1)![0]!)).toEqual([20, 20]);
  });

  it('has a rest or a shop before the finale, then one fixed wave without the guard', () => {
    usePack(FULL);
    const map = generateAct(1, 4);
    expect(map.rows.map((r) => r.map((n) => n.kind))).toEqual([['rest', 'shop'], ['boss']]);
    expect(map.rows[1]![0]!.waves).toEqual([31, 31]);
    const data = campaignData(D, []);
    expect(data.waves[30]).toMatchObject({ creep: D.waves[30]!.creep, count: 6 });
    expect(data.waves[30]!.endless).toBeUndefined();
    let run: RunState = { ...newRun(D, 1, 'grove'), act: 4, map, wave: 31 };
    run = enterNode(run, D, map.rows[0]![0]!.id);
    run = enterNode(rest(run, D, 'heal'), D, map.rows[1]![0]!.id);
    expect(nodeBattle(run, D)!.campaign.kingGuard).toBeUndefined();
    // Earlier acts guard the king.
    let early = newRun(D, 1, 'grove');
    early = enterNode(early, D, reachable(early)[0]!.id);
    expect(nodeBattle(early, D)!.campaign.kingGuard).toBe(KING_GUARD);
  });

  it('makes the creeps tougher on hard', () => {
    const creep = D.waves[0]!.creep;
    const hard = runDataOf(newRun(D, 1, 'grove', { difficulty: 1 }));
    expect(hard.units[creep]!.hp).toBe(Math.round(D.units[creep]!.hp * DIFFICULTIES[1]!.hp));
    expect(newRun(D, 1, 'grove', { difficulty: 9 }).difficulty).toBe(0);
  });
});

const runDataOf = (run: RunState) => campaignData(D, run.relics, run.curses, run.difficulty);

describe('king guard', () => {
  /** Waves 8-9 against an empty lane: every creep reaches the king. */
  function leakAll(guard: boolean) {
    let run = newRun(D, 5, 'grove');
    run = { ...run, wave: 8 };
    run = enterNode(run, D, reachable(run)[0]!.id);
    const b = nodeBattle(run, D)!;
    const { kingGuard, ...bare } = b.campaign;
    const g = new Game({ seed: b.seed, data: b.data, players: [{ id: 'me', name: 'Me', team: 0, builder: run.builder }], campaign: guard ? b.campaign : bare });
    let guards = 0;
    for (let i = 0; i < 100_000 && g.phase !== 'over'; i++) {
      g.apply({ type: 'startWave', player: 0 });
      guards += g.tick().filter((e) => e.type === 'kingGuard').length;
    }
    return { g, guards, max: kingMax(run, D), kingGuard: kingGuard! };
  }

  it('caps what a wave of leaks costs the king and clears the rest', () => {
    const { g, guards, max, kingGuard } = leakAll(true);
    expect(g.winner).toBe(0);
    expect(guards).toBe(2);
    const hp = g.campaignState().king.hp;
    expect(hp).toBeGreaterThanOrEqual(max * (1 - 2 * kingGuard) - 1);
    expect(hp).toBeLessThan(max * 0.5);
  });

  it('is what keeps that king alive', () => {
    expect(leakAll(false).g.winner).not.toBe(0);
  });
});

describe('events and curses', () => {
  afterEach(() => usePack(DEMO_PACK));

  /** A run standing in an event, with an army to drill and resources to spend. */
  function inEvent(id: string): RunState {
    const run = newRun(D, 4, 'clockwork');
    const node = run.map.rows[1]![0]!;
    node.kind = 'event';
    const me = run.army.players[0]!;
    me.gold = 500;
    me.lumber = 500;
    run.army.units = [{ owner: 0, def: me.fighters[0]!, col: 0, row: 0, invested: 10 }];
    return { ...run, at: node.id, status: 'event', event: { id } };
  }

  it('puts events on the map and shows each once before repeating', () => {
    let seen = 0;
    for (let seed = 1; seed <= 50; seed++) seen += generateAct(seed, 1).rows.flat().filter((n) => n.kind === 'event').length;
    expect(seen).toBeGreaterThan(20);
    let run = newRun(D, 4, 'clockwork');
    const ids: string[] = [];
    for (let i = 0; i < allEvents().length; i++) {
      const node = run.map.rows[0]![0]!;
      node.kind = 'event';
      run = enterNode({ ...run, at: null, status: 'map' }, D, node.id);
      expect(run.status).toBe('event');
      ids.push(run.event!.id);
      run = leaveEvent(chooseEvent(run, D, eventDef(run.event!.id)!.choices.length - 1));
      expect(run.status).toBe('map');
    }
    expect(new Set(ids).size).toBe(allEvents().length);
  });

  it('applies every choice of every event the same way each time, without touching the input', () => {
    for (const def of allEvents()) {
      def.choices.forEach((choice, i) => {
        const run = inEvent(def.id);
        const before = JSON.stringify(run);
        if (choice.can && !choice.can(run, D)) throw new Error(`${def.id}/${choice.label} can't be tested`);
        const a = chooseEvent(run, D, i);
        expect(JSON.stringify(run)).toBe(before);
        expect(a).toEqual(chooseEvent(run, D, i));
        expect(a.event!.result).toMatch(/\S/);
        // The outcome is read first; a second choice is refused.
        expect(chooseEvent(a, D, 0)).toBe(a);
        expect(leaveEvent(a).status).toBe('map');
        expect(leaveEvent(a).event).toBeUndefined();
      });
    }
  });

  it('refuses choices the run cannot pay for', () => {
    const run = inEvent('goblin-directions');
    run.army.players[0]!.gold = 0;
    expect(chooseEvent(run, D, 0)).toBe(run);
    expect(leaveEvent(run)).toBe(run);
    expect(chooseEvent(run, D, 1).event!.result).toBeTruthy();
  });

  it('drills a built fighter into its upgrade at the cost of king HP', () => {
    const run = inEvent('training-grounds');
    const after = chooseEvent(run, D, 0);
    expect(D.units[run.army.units[0]!.def]!.upgradesTo).toContain(after.army.units[0]!.def);
    expect(after.army.king.hp).toBe(run.army.king.hp - Math.round(kingMax(run, D) * 0.1));
  });

  it('can turn the node into an elite fight that pays a prize', () => {
    let run = inEvent('royal-banquet');
    ambush(run, new Rng(1), 40);
    expect(run.status).toBe('battle');
    expect(run.event).toBeUndefined();
    const b = nodeBattle(run, D)!;
    expect(b.node.kind).toBe('elite');
    expect(b.campaign.affix).toBeDefined();
    const gold = run.army.players[0]!.gold;
    run = finishBattle(run, D, { won: true, state: run.army });
    expect(run.army.players[0]!.gold).toBe(gold + 40);
    expect(run.rewards.map((r) => r.kind)).toEqual(['draft', 'relic']);
  });

  it('carries curses in the data and the drafts until a shop lifts them', () => {
    let run = newRun(D, 4, 'clockwork');
    expect(draftFor({ ...run }, D, new Rng(1))).toHaveLength(DRAFT_OPTIONS);
    for (const c of allCurses()) expect(addCurse(run, D, c.id)).toBe(true);
    expect(addCurse(run, D, 'leaky-roof')).toBe(false);
    expect(runDataOf(run).units.king!.hpRegen).toBe(0);
    expect(draftFor({ ...run }, D, new Rng(1))).toHaveLength(DRAFT_OPTIONS - 1);
    // One-off twists from events are used up by the draft.
    const twisted: RunState = { ...run, draftBonus: 1, rival: { builder: 'grove', drafts: 1 } };
    const offer = draftFor(twisted, D, new Rng(1));
    expect(offer).toHaveLength(DRAFT_OPTIONS);
    expect(D.builders.grove!.fighters).toContain(offer[0]);
    expect(twisted.draftBonus).toBeUndefined();
    expect(twisted.rival).toBeUndefined();
    const shop = run.map.rows[0]![0]!;
    shop.kind = 'shop';
    run = enterNode(run, D, shop.id);
    const cleanse = run.shop.findIndex((o) => o.kind === 'cleanse');
    expect(run.shop[cleanse]!.price).toBe(PRICES.cleanse);
    run.army.players[0]!.lumber = PRICES.cleanse;
    const curses = run.curses.length;
    run = shopBuy(run, D, cleanse);
    expect(run.curses).toHaveLength(curses - 1);
  });

  it('passes the content checks the full game\'s pack runs too', () => {
    expect(contentProblems(D)).toEqual([]);
  });

  it('keeps every text within its card', () => {
    const fits = (text: string, box: { width: number; lines: number }) => {
      const lines = wrapLines(text, box.width);
      return lines.length <= box.lines && lines.every((l) => l.length <= box.width);
    };
    for (const r of allRelics()) expect(fits(r.text, CARD_TEXT), r.id).toBe(true);
    for (const r of allRelics()) expect(wrapLines(r.name.toUpperCase(), CARD_TEXT.width).length, r.id).toBeLessThanOrEqual(2);
    for (const c of allCurses()) expect(c.text.length, c.id).toBeLessThanOrEqual(44);
    for (const l of allStory()) expect(fits(l.text, STORY_TEXT), l.text).toBe(true);
    for (const l of allStory()) expect(l.name.length, l.name).toBeLessThanOrEqual(30);
    for (const e of allEvents()) {
      expect(fits(e.text, SCENE_TEXT), e.id).toBe(true);
      expect(e.choices.length, e.id).toBeLessThanOrEqual(3);
      for (const c of e.choices) {
        expect(c.label.length, `${e.id}/${c.label}`).toBeLessThanOrEqual(12);
        expect(fits(c.text, CHOICE_TEXT), `${e.id}/${c.label}`).toBe(true);
      }
    }
  });

  it('tells act 1 in every build, colored by the prologue\'s rescue', () => {
    const act = actStory(1)!;
    expect(act.intro.length).toBeGreaterThan(0);
    expect(storyFor(act.cleared, 'forge').some((l) => l.rescue === 'forge')).toBe(true);
    expect(storyFor(act.cleared, 'forge').some((l) => l.rescue === 'post')).toBe(false);
    expect(storyFor(act.cleared, undefined).every((l) => !l.rescue)).toBe(true);
    expect(actStory(2)).toBeUndefined();
    expect(endingStory(true).length).toBeGreaterThan(0);
    expect(endingStory(false).length).toBeGreaterThan(0);
    const run = newRun(D, 1, 'grove');
    expect(tell(tell(run, 'intro-1'), 'intro-1').told).toEqual(['intro-1']);
  });

  it('adds the pack\'s relics to the base ones and discounts the shop', () => {
    usePack(FULL);
    expect(relicDef(BOSS_RELIC.id)).toBe(BOSS_RELIC);
    expect(relicDef('constructor')).toBeUndefined();
    // Boss relics never show up in shops or treasure.
    for (let seed = 1; seed <= 30; seed++) expect(relicOptions(new Rng(seed), [], 20)).not.toContain(BOSS_RELIC.id);
    let run = newRun(D, 4, 'clockwork');
    run.relics = ['merchants-seal'];
    const shop = run.map.rows[0]![0]!;
    shop.kind = 'shop';
    run = enterNode(run, D, shop.id);
    expect(run.shop.find((o) => o.kind === 'heal')!.price).toBe(Math.round(PRICES.heal * 0.8));
  });
});

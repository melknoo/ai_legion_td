import { describe, expect, it } from 'vitest';
import { armorMultiplier } from './damage.ts';
import { Game, type CampaignConfig, type GameEvent } from './game.ts';
import { testData } from './testData.ts';
import { TRANSIT_AREA } from './geometry.ts';
import type { GameData, Rules } from './types.ts';
import { STATUS, type AbilityDef } from './abilities.ts';

function newGame(data: GameData = testData(), seed = 1): Game {
  return new Game({
    seed,
    data,
    players: [
      { id: 'a', name: 'Alice', team: 0, builder: 'grove' },
      { id: 'b', name: 'Bob', team: 1, builder: 'grove' },
    ],
  });
}

function withRules(rules: Partial<Rules>): GameData {
  const data = testData();
  return { ...data, rules: { ...data.rules, ...rules } };
}

function runUntil(game: Game, done: (events: GameEvent[]) => boolean, maxTicks = 40000): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < maxTicks; i++) {
    const ev = game.tick();
    all.push(...ev);
    if (done(ev)) return all;
  }
  throw new Error('condition not reached');
}

const phaseIs = (phase: string) => (ev: GameEvent[]) => ev.some((e) => e.type === 'phase' && e.phase === phase);
const fightersOf = (g: Game, player: number) => [...g.units.values()].filter((u) => u.kind === 'fighter' && u.owner === player);

function defend(g: Game, player: number): void {
  g.apply({ type: 'build', player, unit: 'archer', col: 0, row: 2 });
  g.apply({ type: 'build', player, unit: 'archer', col: 0, row: 4 });
  g.apply({ type: 'build', player, unit: 'sprout', col: 1, row: 3 });
}

describe('damage', () => {
  it('applies the WC3 armor formula', () => {
    expect(armorMultiplier(0, 0.06)).toBe(1);
    expect(armorMultiplier(5, 0.06)).toBeCloseTo(1 - 0.3 / 1.3);
    expect(armorMultiplier(-5, 0.06)).toBeCloseTo(2 - 0.94 ** 5);
  });
});

describe('build phase commands', () => {
  it('places a fighter, charges gold and rejects invalid placements', () => {
    const g = newGame();
    expect(g.apply({ type: 'build', player: 0, unit: 'sprout', col: 0, row: 0 })).toEqual({ ok: true });
    expect(g.players[0]!.gold).toBe(225);
    expect(g.apply({ type: 'build', player: 0, unit: 'sprout', col: 0, row: 0 })).toMatchObject({ error: 'cell occupied' });
    expect(g.apply({ type: 'build', player: 0, unit: 'oak', col: 1, row: 0 })).toMatchObject({ error: 'unit not available for builder' });
    expect(g.apply({ type: 'build', player: 0, unit: 'sprout', col: 99, row: 0 })).toMatchObject({ error: 'invalid cell' });
    g.players[0]!.gold = 10;
    expect(g.apply({ type: 'build', player: 0, unit: 'sprout', col: 1, row: 0 })).toMatchObject({ error: 'not enough gold' });
  });

  it('refunds fully in the build phase a fighter was placed, half afterwards', () => {
    const g = newGame();
    g.apply({ type: 'build', player: 0, unit: 'sprout', col: 0, row: 0 });
    const f = fightersOf(g, 0)[0]!;
    expect(g.apply({ type: 'upgrade', player: 0, unitId: f.id, to: 'oak' })).toEqual({ ok: true });
    expect(f.maxHp).toBe(700);
    expect(g.apply({ type: 'upgrade', player: 1, unitId: f.id, to: 'oak' })).toMatchObject({ error: 'not your fighter' });
    expect(g.apply({ type: 'sell', player: 0, unitId: f.id })).toEqual({ ok: true });
    expect(g.players[0]!.gold).toBe(250);

    g.apply({ type: 'build', player: 0, unit: 'sprout', col: 0, row: 0 });
    runUntil(g, phaseIs('fight'));
    expect(g.apply({ type: 'build', player: 0, unit: 'sprout', col: 2, row: 0 })).toMatchObject({ error: 'building only during build phase' });
    runUntil(g, phaseIs('build'));
    const gold = g.players[0]!.gold;
    g.apply({ type: 'sell', player: 0, unitId: fightersOf(g, 0)[0]!.id });
    expect(g.players[0]!.gold).toBe(gold + 12);
  });
});

describe('waves', () => {
  it('fighters clear a wave, get restored, and bounty, level bonus and income are paid', () => {
    const g = newGame();
    defend(g, 0);
    defend(g, 1);
    const gold = g.players[0]!.gold;
    const events = runUntil(g, phaseIs('build'));
    expect(g.wave).toBe(2);
    expect(g.players[0]!.leaks).toBe(0);
    const bounties = events.filter((e) => e.type === 'gold' && e.reason === 'bounty' && e.player === 0).length;
    expect(bounties).toBe(6);
    expect(g.players[0]!.gold).toBe(gold + 6 * 3 + 11 + 10);
    expect(g.phaseEndsAtMs - g.timeMs).toBe(3000);
    for (const f of fightersOf(g, 0)) {
      expect(f.dead).toBe(false);
      expect(f.hp).toBe(f.maxHp);
      expect([f.area, f.x, f.y]).toEqual([f.homeArea, f.homeX, f.homeY]);
    }
  });

  it('undefended lanes leak to the king; idle fighters of cleared lanes warp to their king', () => {
    const g = newGame();
    defend(g, 0);
    const king = g.king(1);
    const events = runUntil(g, phaseIs('build'));
    expect(g.players[1]!.leaks).toBe(6);
    expect(events.some((e) => e.type === 'damage' && e.targetId === king.id)).toBe(true);
    const aliceFighters = new Set(fightersOf(g, 0).map((f) => f.id));
    expect(events.some((e) => e.type === 'warp' && aliceFighters.has(e.unitId))).toBe(true);
    // Leak damage carries over into the next wave.
    expect(king.hp).toBeLessThan(king.maxHp);
  });

  it('leaks walk out of sight for leakDelayMs before they reach the king', () => {
    const g = newGame(withRules({ leakDelayMs: 3000 }));
    defend(g, 0);
    const kingArena = g.arenaOf(1);
    let leakAt = -1;
    let leakId = -1;
    runUntil(g, (ev) => {
      const leak = ev.find((e) => e.type === 'leak');
      if (leak?.type === 'leak' && leakAt < 0) [leakAt, leakId] = [g.timeMs, leak.unitId];
      return leakAt >= 0;
    });
    const creep = g.units.get(leakId)!;
    expect(creep.area).toBe(TRANSIT_AREA);
    // On the way it neither fights nor ends the wave.
    runUntil(g, () => g.timeMs >= leakAt + 2900);
    expect(creep.area).toBe(TRANSIT_AREA);
    expect(g.phase).toBe('fight');
    runUntil(g, () => g.timeMs >= leakAt + 3100);
    expect(creep.area).toBe(kingArena);
    // The rest of the wave still leaks and hurts the king.
    runUntil(g, phaseIs('build'));
    expect(g.players[1]!.leaks).toBe(6);
    expect(g.king(1).hp).toBeLessThan(g.king(1).maxHp);
  });

  it('kings regenerate during the build phase, faster with regen upgrades', () => {
    const g = newGame();
    defend(g, 0);
    runUntil(g, phaseIs('build'));
    const [slow, fast] = [g.king(0), g.king(1)];
    slow.hp = fast.hp = 1000;
    g.players[1]!.lumber = 1000;
    g.apply({ type: 'upgradeKing', player: 1, stat: 'regen' });
    for (let i = 0; i < 20; i++) g.tick(); // 1 s
    expect(slow.hp).toBeCloseTo(1000 + 5);
    expect(fast.hp).toBeCloseTo(1000 + 5 + 5);
  });

  it('buffs both kings every buffEvery waves', () => {
    const g = newGame();
    runUntil(g, phaseIs('build'));
    expect(g.king(0).mods.armor).toBe(2);
    expect(g.king(1).mods.attackSpeed).toBeCloseTo(0.1);
  });

  it('ends the game when a king dies', () => {
    const data = testData();
    data.units.king = { ...data.units.king!, hp: 30, hpRegen: 0, attack: { ...data.units.king!.attack, damage: [1, 1] } };
    const g = newGame(data);
    defend(g, 1);
    runUntil(g, (ev) => ev.some((e) => e.type === 'gameOver'));
    expect(g.phase).toBe('over');
    expect(g.winner).toBe(1);
    expect(g.tick()).toEqual([]);
  });

  it('keeps the endless finale going until a king falls', () => {
    const data = { ...withRules({ finaleFirstIntervalS: 0 }), waves: [{ creep: 'grub', count: 4, levelBonus: 0, endless: true }] };
    data.units.king = { ...data.units.king!, hp: 400, hpRegen: 0 };
    const g = newGame(data);
    defend(g, 0);
    const events = runUntil(g, (ev) => ev.some((e) => e.type === 'gameOver'));
    expect(g.winner).toBe(0);
    expect(events.filter((e) => e.type === 'gold' && e.reason === 'bounty')).toHaveLength(0);
    expect(events.filter((e) => e.type === 'phase' && e.phase === 'build')).toHaveLength(0);
  });
});

describe('economy', () => {
  it('workers gather lumber over time and are capped', () => {
    const g = newGame();
    expect(g.apply({ type: 'buyWorker', player: 0 })).toEqual({ ok: true });
    expect(g.players[0]!.gold).toBe(200);
    for (let i = 0; i < 200; i++) g.tick(); // 10 s
    expect(g.players[0]!.lumber).toBe(50 + 2 * 2);
    expect(g.players[1]!.lumber).toBe(50 + 2);
    g.apply({ type: 'buyWorker', player: 0 });
    expect(g.apply({ type: 'buyWorker', player: 0 })).toMatchObject({ error: 'worker limit reached' });
  });

  it('ending the build phase early pays its wood and king regeneration at once', () => {
    const atWaveStart = (early: boolean) => {
      const g = newGame(withRules({ firstBuildMs: 45_000 }));
      g.apply({ type: 'buyWorker', player: 0 });
      for (let i = 0; i < 37; i++) g.tick(); // off the 10 s wood beat
      g.king(0).hp = g.king(1).hp = 1000;
      if (early) expect(g.endBuildPhase()).toEqual({ ok: true });
      runUntil(g, phaseIs('fight'));
      return { lumber: g.players.map((p) => p.lumber), kings: [g.king(0).hp, g.king(1).hp], timeMs: g.timeMs };
    };
    const [late, early] = [atWaveStart(false), atWaveStart(true)];
    expect(early.timeMs).toBeLessThan(late.timeMs);
    expect(early.lumber).toEqual(late.lumber);
    expect(late.lumber[0]).toBeGreaterThan(50);
    expect(early.kings[0]).toBeCloseTo(late.kings[0]!);
    expect(early.kings[1]).toBeCloseTo(late.kings[1]!);
    expect(late.kings[0]).toBeGreaterThan(1000);
  });

  it('king upgrades cost lumber, add income and stop at the cap', () => {
    const g = newGame();
    const king = g.king(0);
    expect(g.apply({ type: 'upgradeKing', player: 0, stat: 'hp' })).toEqual({ ok: true });
    expect(king.maxHp).toBe(5000 + 450);
    expect(g.players[0]!.income).toBe(13);
    expect(g.players[0]!.lumber).toBe(30);
    g.apply({ type: 'upgradeKing', player: 0, stat: 'hp' });
    expect(king.maxHp).toBe(5000 + 450 + 475);
    expect(g.apply({ type: 'upgradeKing', player: 0, stat: 'hp' })).toMatchObject({ error: 'king upgrade maxed' });
  });
});

describe('sends', () => {
  it('bought in the build phase join the coming wave on the enemy lane', () => {
    const g = newGame(withRules({ startWorkers: 0 }));
    expect(g.apply({ type: 'sendMerc', player: 0, merc: 'brute' })).toEqual({ ok: true });
    runUntil(g, phaseIs('fight'));
    const mercs = [...g.units.values()].filter((u) => u.kind === 'merc');
    expect(mercs.map((m) => [m.area, m.team])).toEqual([[1, 0]]);
  });

  it('bought during a wave raise income and join the enemy lane next wave', () => {
    const g = newGame(withRules({ startWorkers: 0 }));
    runUntil(g, phaseIs('fight'));
    expect(g.apply({ type: 'sendMerc', player: 0, merc: 'brute' })).toEqual({ ok: true });
    expect(g.players[0]!.lumber).toBe(30);
    expect(g.players[0]!.income).toBe(12);
    g.apply({ type: 'sendMerc', player: 0, merc: 'brute' });
    expect(g.apply({ type: 'sendMerc', player: 0, merc: 'brute' })).toMatchObject({ error: 'not enough lumber' });
    expect([...g.units.values()].filter((u) => u.kind === 'merc')).toHaveLength(0);
    runUntil(g, phaseIs('build'));
    runUntil(g, phaseIs('fight'));
    const mercs = [...g.units.values()].filter((u) => u.kind === 'merc');
    expect(mercs).toHaveLength(2);
    expect(mercs.every((m) => m.area === 1 && m.team === 0)).toBe(true);
  });

  it('stay listed on the buyer until they are released', () => {
    const g = newGame(withRules({ startWorkers: 0 }));
    g.apply({ type: 'sendMerc', player: 0, merc: 'brute' });
    expect(g.players[0]!.queuedSends).toEqual(['brute']);
    expect(g.players[1]!.queuedSends).toEqual([]);
    runUntil(g, phaseIs('fight'));
    expect(g.players[0]!.queuedSends).toEqual([]);
    g.apply({ type: 'sendMerc', player: 0, merc: 'brute' });
    runUntil(g, phaseIs('build'));
    expect(g.players[0]!.queuedSends).toEqual(['brute']);
  });
});

describe('hostile commands', () => {
  it('reject inherited property names and junk instead of breaking the game', () => {
    const g = newGame();
    const before = { ...g.players[0]! };
    for (const name of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
      expect(g.apply({ type: 'sendMerc', player: 0, merc: name })).toMatchObject({ ok: false });
      expect(g.apply({ type: 'build', player: 0, unit: name, col: 0, row: 0 })).toMatchObject({ ok: false });
      expect(g.apply({ type: 'upgradeKing', player: 0, stat: name as 'hp' })).toMatchObject({ ok: false });
    }
    const junk = [{}, null, 7, ['brute']] as unknown as string[];
    for (const merc of junk) expect(g.apply({ type: 'sendMerc', player: 0, merc })).toMatchObject({ ok: false });
    expect(g.players[0]).toMatchObject({ lumber: before.lumber, income: before.income, queuedSends: [] });
    expect(() => runUntil(g, phaseIs('build'), 4000)).not.toThrow();
  });
});

describe('determinism', () => {
  it('replays identically from the same seed and commands', () => {
    const run = () => {
      const g = newGame(testData(), 42);
      defend(g, 0);
      for (let i = 0; i < 3000; i++) {
        if (i === 200) g.apply({ type: 'sendMerc', player: 1, merc: 'brute' });
        g.tick();
      }
      return JSON.stringify([...g.units.values()]) + JSON.stringify(g.players);
    };
    expect(run()).toBe(run());
  });
});

describe('legion content', () => {
  it('is consistent: every referenced unit exists and builders have six tiers', async () => {
    const { LEGION_DATA: d } = await import('../data/legion.ts');
    expect(Object.keys(d.builders).length).toBeGreaterThanOrEqual(5);
    expect(d.waves).toHaveLength(31);
    for (const b of Object.values(d.builders)) {
      expect(b.fighters).toHaveLength(b.random ? 0 : 6);
      for (const id of b.fighters) expect(d.units[id]).toBeDefined();
    }
    for (const u of Object.values(d.units)) for (const to of u.upgradesTo ?? []) expect(d.units[to]).toBeDefined();
    for (const w of d.waves) expect(d.units[w.creep]?.bounty).toBeDefined();
    for (const m of Object.values(d.mercs)) expect(d.units[m.unit]).toBeDefined();
    const { FIGHTER_ABILITIES } = await import('../data/abilities.ts');
    for (const id of Object.keys(FIGHTER_ABILITIES)) expect(d.units[id], `abilities for unknown fighter ${id}`).toBeDefined();
  });

  it('chimera eggs hatch into a same-tier fighter of another builder, paid at egg price', async () => {
    const { LEGION_DATA: d } = await import('../data/legion.ts');
    const g = new Game({ seed: 3, data: d, players: [{ id: 'a', name: 'A', team: 0, builder: 'chimera' }, { id: 'b', name: 'B', team: 1, builder: 'grove' }] });
    const gold = g.players[0]!.gold;
    expect(g.apply({ type: 'build', player: 0, unit: 'chimera-egg-2', col: 0, row: 0 }).ok).toBe(true);
    const [u] = fightersOf(g, 0);
    const def = d.units[u!.def]!;
    expect(def.tier).toBe(2);
    expect(def.morph).toBeUndefined();
    expect(Object.values(d.builders).some((b) => b.id !== 'chimera' && b.fighters.includes(u!.def))).toBe(true);
    expect(g.players[0]!.gold).toBe(gold - d.units['chimera-egg-2']!.goldCost!);
    expect(u!.invested).toBe(d.units['chimera-egg-2']!.goldCost);
  });

  it('a prophet rolls one fighter per tier from the other builders, seeded', async () => {
    const { LEGION_DATA: d, PROPHET } = await import('../data/legion.ts');
    const roster = (seed: number) =>
      new Game({ seed, data: d, players: [{ id: 'a', name: 'A', team: 0, builder: PROPHET }, { id: 'b', name: 'B', team: 1, builder: 'grove' }] }).players[0]!.fighters;
    const r = roster(5);
    expect(r.map((id) => d.units[id]!.tier)).toEqual([1, 2, 3, 4, 5, 6]);
    for (const id of r) expect(Object.values(d.builders).some((b) => !b.random && !d.units[id]!.morph && b.fighters.includes(id))).toBe(true);
    expect(roster(5)).toEqual(r);
    const g = new Game({ seed: 5, data: d, players: [{ id: 'a', name: 'A', team: 0, builder: PROPHET }, { id: 'b', name: 'B', team: 1, builder: 'grove' }] });
    expect(g.apply({ type: 'build', player: 0, unit: r[0]!, col: 0, row: 0 }).ok).toBe(true);
    const other = d.builders.grove!.fighters.find((id) => !r.includes(id))!;
    expect(g.apply({ type: 'build', player: 0, unit: other, col: 1, row: 0 }).ok).toBe(false);
  });

  it('prophets reroll for rising gold and lumber, a limited number of times', async () => {
    const { PROPHET } = await import('../data/legion.ts');
    const base = testData();
    const data = { ...base, builders: { ...base.builders, [PROPHET]: { id: PROPHET, name: 'Prophet', fighters: [], random: true } } };
    // The test data has tier-less fighters only; give them tiers so a roster can be rolled.
    data.units = { ...data.units, sprout: { ...data.units.sprout!, tier: 1 }, archer: { ...data.units.archer!, tier: 2 } };
    const g = new Game({ seed: 1, data, players: [{ id: 'a', name: 'A', team: 0, builder: PROPHET }, { id: 'b', name: 'B', team: 1, builder: 'grove' }] });
    const p = g.players[0]!;
    expect(p.fighters).toEqual(['sprout', 'archer']);
    const { gold, lumber } = p;
    expect(g.apply({ type: 'reroll', player: 0 }).ok).toBe(true);
    expect(g.apply({ type: 'reroll', player: 0 }).ok).toBe(true);
    // rerollCost 10: 10 + 20 spent, and the test rules allow two rerolls.
    expect([p.gold, p.lumber, p.rerolls]).toEqual([gold - 30, lumber - 30, 2]);
    expect(g.apply({ type: 'reroll', player: 0 })).toEqual({ ok: false, error: 'no rerolls left' });
    expect(g.apply({ type: 'reroll', player: 1 }).ok).toBe(false);
  });

  it('prophet shuffle rolls a new roster after each wave; built fighters stay upgradable', async () => {
    const { LEGION_DATA: d, PROPHET } = await import('../data/legion.ts');
    const players = [{ id: 'a', name: 'A', team: 0 as const, builder: PROPHET }, { id: 'b', name: 'B', team: 1 as const, builder: 'grove' }];
    const plain = new Game({ seed: 9, data: d, players });
    const g = new Game({ seed: 9, data: d, players, prophetShuffle: true });
    const p = g.players[0]!;
    // The first roster is the same as in All Prophet.
    expect(p.fighters).toEqual(plain.players[0]!.fighters);
    const first = [...p.fighters];
    const built = first.find((id) => d.units[id]!.upgradesTo?.length)!;
    expect(g.apply({ type: 'build', player: 0, unit: built, col: 0, row: 4 }).ok).toBe(true);
    expect(g.apply({ type: 'reroll', player: 0 }).ok).toBe(true);
    runUntil(g, phaseIs('fight'));
    runUntil(g, phaseIs('build'));
    expect(p.fighters).not.toEqual(first);
    expect(p.fighters.map((id) => d.units[id]!.tier)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(p.rerolls).toBe(0);
    expect(g.players[1]!.fighters).toEqual(d.builders.grove!.fighters);
    const unit = fightersOf(g, 0).find((u) => u.def === built)!;
    p.gold = 10_000;
    expect(g.apply({ type: 'upgrade', player: 0, unitId: unit.id, to: d.units[built]!.upgradesTo![0]! }).ok).toBe(true);
  });

  it('bots play the prophet', async () => {
    const { LEGION_DATA: d, PROPHET } = await import('../data/legion.ts');
    const { botCommands } = await import('./bot.ts');
    const g = new Game({ seed: 2, data: d, players: [{ id: 'a', name: 'A', team: 0, builder: PROPHET }, { id: 'b', name: 'B', team: 1, builder: PROPHET }] });
    for (let i = 0; i < 400; i++) {
      for (const p of [0, 1]) for (const cmd of botCommands(g, p)) g.apply(cmd);
      g.tick();
    }
    expect(fightersOf(g, 0).length).toBeGreaterThan(0);
    expect(fightersOf(g, 1).length).toBeGreaterThan(0);
  });

  it('a bot-free 4v4 game with no defenders ends by a king dying', async () => {
    const { LEGION_DATA: d } = await import('../data/legion.ts');
    const builders = Object.keys(d.builders);
    const g = new Game({
      seed: 7,
      data: d,
      players: Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, team: (i < 4 ? 0 : 1) as 0 | 1, builder: builders[i % 4]! })),
    });
    // Team 0 places a few T1 fighters each, team 1 nothing.
    for (let p = 0; p < 4; p++) for (let row = 0; row < 5; row++) g.apply({ type: 'build', player: p, unit: d.builders[builders[p]!]!.fighters[0]!, col: 0, row });
    runUntil(g, (ev) => ev.some((e) => e.type === 'gameOver'), 400_000);
    expect(g.winner).toBe(0);
  });
});

describe('wire protocol', () => {
  it('round-trips visual events', async () => {
    const { decodeEvents, encodeEvents } = await import('../net/protocol.ts');
    const events: GameEvent[] = [
      { type: 'attack', unitId: 3, targetId: 9, x: 100, y: 40, flightMs: 450 },
      { type: 'damage', sourceId: 3, targetId: 9, amount: 12, area: 1, x: 100, y: 40 },
      { type: 'death', unitId: 9, killerId: null, area: 1, x: 100, y: 40 },
      { type: 'leak', unitId: 5, player: 2 },
      { type: 'phase', phase: 'fight', wave: 4, endsAtMs: 9000 },
      { type: 'gameOver', winner: 1 },
      { type: 'arenaEnd', winner: 0, gold: 100 },
      { type: 'phase', phase: 'arena', wave: 11, endsAtMs: 1000 },
    ];
    expect(decodeEvents(encodeEvents(events))).toEqual(events);
  });

  it('cleans chat text', async () => {
    const { CHAT_MAX, chatText } = await import('../net/protocol.ts');
    expect(chatText('  gg  wp\n')).toBe('gg wp');
    expect(chatText('Gr\u00fc\u00dfe\u0007!')).toBe('Gr e !');
    expect(chatText('x'.repeat(200))).toHaveLength(CHAT_MAX);
    expect(chatText('   ')).toBe('');
    expect(chatText(42)).toBe('');
    expect(chatText(undefined)).toBe('');
  });

  it('cleans player names', async () => {
    const { NAME_MAX, playerName } = await import('../net/protocol.ts');
    expect(playerName('  max  ')).toBe('MAX');
    expect(playerName('Dr. <Evil>')).toBe('DR EVIL');
    expect(playerName('a'.repeat(30))).toHaveLength(NAME_MAX);
    expect(playerName('!!!')).toBe('');
    expect(playerName(null)).toBe('');
  });
});

describe('food and farms', () => {
  it('blocks building past the food cap until a farm is upgraded', () => {
    const data = withRules({ startFood: 2 });
    data.units.sprout = { ...data.units.sprout!, food: 1 };
    const g = newGame(data);
    g.apply({ type: 'build', player: 0, unit: 'sprout', col: 0, row: 0 });
    g.apply({ type: 'build', player: 0, unit: 'sprout', col: 0, row: 1 });
    expect(g.foodUsed(0)).toBe(2);
    expect(g.apply({ type: 'build', player: 0, unit: 'sprout', col: 0, row: 2 })).toMatchObject({ error: 'not enough food' });
    expect(g.apply({ type: 'upgradeFarm', player: 0 })).toEqual({ ok: true });
    expect(g.players[0]!.foodCap).toBe(10);
    expect(g.apply({ type: 'build', player: 0, unit: 'sprout', col: 0, row: 2 })).toEqual({ ok: true });
    expect(g.apply({ type: 'upgradeFarm', player: 0 })).toMatchObject({ error: 'farm maxed' });
  });
});

describe('send unlocks', () => {
  it('rejects sends before their unlock wave', () => {
    const data = testData();
    data.mercs.brute = { ...data.mercs.brute!, minWave: 2 };
    const g = newGame(data);
    runUntil(g, phaseIs('fight'));
    expect(g.apply({ type: 'sendMerc', player: 0, merc: 'brute' })).toMatchObject({ error: 'unlocks at wave 2' });
  });
});

describe('arena', () => {
  it('pits both armies against each other after an arena wave and pays the winners', () => {
    const g = newGame(withRules({ arenaWaves: [1] }));
    defend(g, 0);
    g.apply({ type: 'build', player: 1, unit: 'sprout', col: 0, row: 2 });
    const events = runUntil(g, (ev) => ev.some((e) => e.type === 'arenaEnd'));
    expect(events.some((e) => e.type === 'phase' && e.phase === 'arena')).toBe(true);
    const end = events.find((e) => e.type === 'arenaEnd') as Extract<GameEvent, { type: 'arenaEnd' }>;
    expect(end.winner).toBe(0);
    expect(end.gold).toBe(10);
    expect(g.phase).toBe('build');
    expect(g.wave).toBe(2);
    for (const f of fightersOf(g, 0)) expect([f.area, f.x, f.dead]).toEqual([f.homeArea, f.homeX, false]);
  });

  it('gives a build phase before the arena, and fighters built in it join the battle', () => {
    const g = newGame(withRules({ arenaWaves: [1] }));
    defend(g, 0);
    defend(g, 1);
    runUntil(g, phaseIs('build'));
    expect(g.arenaNext).toBe(true);
    expect(g.phaseEndsAtMs - g.timeMs).toBe(g.data.rules.arenaBuildMs);
    expect(g.apply({ type: 'build', player: 0, unit: 'sprout', col: 2, row: 0 })).toEqual({ ok: true });
    runUntil(g, phaseIs('arena'));
    expect(g.arenaNext).toBe(false);
    expect(fightersOf(g, 0).every((f) => f.area === g.battleArena() && !f.fresh)).toBe(true);
    runUntil(g, phaseIs('build'));
    expect(g.arenaNext).toBe(false);
    expect(g.phaseEndsAtMs - g.timeMs).toBe(g.buildDurationMs(2));
  });
});

describe('abilities', () => {
  /** Alice defends with one archer carrying `abilities`; Bob's lane is irrelevant. */
  function withArcher(abilities: AbilityDef[], tweak?: (d: GameData) => void) {
    const data = testData();
    data.units.archer = { ...data.units.archer!, abilities };
    tweak?.(data);
    const g = newGame(data);
    g.apply({ type: 'build', player: 0, unit: 'archer', col: 0, row: 2 });
    return g;
  }
  const damageBy = (events: GameEvent[], sourceId: number) =>
    events.filter((e): e is Extract<GameEvent, { type: 'damage' }> => e.type === 'damage' && e.sourceId === sourceId);
  const archerId = (g: Game) => fightersOf(g, 0)[0]!.id;

  it('auras boost allies in range, crits multiply the main hit', () => {
    const g = withArcher([
      { name: 'Might', kind: 'aura', stat: 'damage', amount: 1, radius: 2000 },
      { name: 'Deadeye', kind: 'crit', chance: 1, multiplier: 2 },
    ]);
    const events = runUntil(g, (ev) => ev.some((e) => e.type === 'damage'));
    const hit = damageBy(events, archerId(g))[0]!;
    expect(hit.amount).toBeGreaterThanOrEqual(20 * 2 * 2);
    expect(events.some((e) => e.type === 'effect' && e.effect === 'crit')).toBe(true);
  });

  it('splash and multishot hit several creeps per attack', () => {
    for (const ability of [
      { name: 'Blast', kind: 'splash', radius: 400, ratio: 1 },
      { name: 'Volley', kind: 'multishot', targets: 3, ratio: 1 },
    ] satisfies AbilityDef[]) {
      const g = withArcher([ability]);
      const events = runUntil(g, (ev) => new Set(damageBy(ev, archerId(g)).map((e) => e.targetId)).size > 1, 4000);
      expect(new Set(damageBy(events.slice(-50), archerId(g)).map((e) => e.targetId)).size).toBeGreaterThan(1);
    }
  });

  it('poison keeps ticking and stuns stop the target from acting', () => {
    const g = withArcher([
      { name: 'Venom', kind: 'poison', dps: 4, durationMs: 3000 },
      { name: 'Bash', kind: 'stun', chance: 1, durationMs: 3000 },
    ]);
    runUntil(g, (ev) => ev.some((e) => e.type === 'effect' && e.effect === 'stun'));
    const grub = [...g.units.values()].find((u) => u.kind === 'creep' && u.status & STATUS.stunned);
    expect(grub).toBeDefined();
    expect(grub!.status & STATUS.poisoned).toBeTruthy();
    const later: GameEvent[] = [];
    for (let i = 0; i < 10; i++) later.push(...g.tick());
    expect(later.some((e) => e.type === 'attack' && e.unitId === grub!.id)).toBe(false);
  });

  it('creeps never push a fighting fighter back', () => {
    const data = testData();
    data.units.sprout = { ...data.units.sprout!, hp: 1_000_000, attack: { ...data.units.sprout!.attack, damage: [0, 0] } };
    // A big crowd of melee grubs piling up behind each other.
    data.waves[0] = { ...data.waves[0]!, count: 40 };
    data.units.grub = { ...data.units.grub!, attack: { ...data.units.grub!.attack, range: 40 } };
    const g = newGame(data);
    g.apply({ type: 'build', player: 0, unit: 'sprout', col: 0, row: 2 });
    const sprout = fightersOf(g, 0)[0]!;
    runUntil(g, phaseIs('fight'));
    let maxX = -Infinity;
    let engagedX: number | null = null;
    for (let i = 0; i < 600; i++) {
      g.tick();
      if (engagedX === null && sprout.targetId !== null) engagedX = sprout.x;
      if (engagedX !== null) maxX = Math.max(maxX, sprout.x);
    }
    expect(engagedX).not.toBeNull();
    // Creeps march in +x; being shoved would carry the sprout that way.
    expect(maxX - engagedX!).toBeLessThan(2);
  });

  it('ranged damage lands when the shot arrives, not when it leaves', () => {
    const g = withArcher([]);
    const shot = runUntil(g, (ev) => ev.some((e) => e.type === 'attack' && e.unitId === archerId(g))).find(
      (e): e is Extract<GameEvent, { type: 'attack' }> => e.type === 'attack' && e.unitId === archerId(g),
    )!;
    expect(shot.flightMs).toBeGreaterThan(0);
    const target = g.units.get(shot.targetId)!;
    const hp = target.hp;
    const firedAt = g.timeMs;
    let landed: GameEvent[] = [];
    while (!damageBy(landed, archerId(g)).length && g.timeMs - firedAt < 5000) {
      expect(target.hp).toBe(hp);
      landed = g.tick();
    }
    expect(g.timeMs - firedAt).toBeGreaterThanOrEqual(shot.flightMs);
    const flight = landed;
    expect(damageBy(flight, archerId(g))[0]?.targetId).toBe(shot.targetId);
  });

  it('a shot fizzles when its target dies on the way', () => {
    const g = withArcher([]);
    const shot = runUntil(g, (ev) => ev.some((e) => e.type === 'attack' && e.unitId === archerId(g))).find(
      (e): e is Extract<GameEvent, { type: 'attack' }> => e.type === 'attack' && e.unitId === archerId(g),
    )!;
    g.units.get(shot.targetId)!.dead = true;
    const later: GameEvent[] = [];
    for (let i = 0; i < shot.flightMs / 50 + 2; i++) later.push(...g.tick());
    expect(damageBy(later, archerId(g)).some((e) => e.targetId === shot.targetId)).toBe(false);
  });

  it('melee crowded by allies still reaches and fights its target', () => {
    const data = testData();
    // A pack of sprouts gangs up on one immortal, harmless creep that shoots from afar and so stands still.
    data.waves[0] = { ...data.waves[0]!, count: 1 };
    data.units.grub = { ...data.units.grub!, hp: 1_000_000, attack: { ...data.units.grub!.attack, damage: [0, 0], range: 400 } };
    data.rules = { ...data.rules, startGold: 10_000 };
    const g = newGame(data);
    for (let col = 0; col < 2; col++) for (let row = 0; row < 9; row++) g.apply({ type: 'build', player: 0, unit: 'sprout', col, row });
    runUntil(g, phaseIs('fight'));
    const swung = new Set<number>();
    for (let i = 0; i < 1200; i++) for (const e of g.tick()) if (e.type === 'attack') swung.add(e.unitId);
    for (const f of fightersOf(g, 0)) expect(swung.has(f.id)).toBe(true);
  });

  it('bosses keep stuns only a quarter as long', () => {
    const g = withArcher([{ name: 'Bash', kind: 'stun', chance: 1, durationMs: 4000 }], (d) => {
      d.units[d.waves[0]!.creep]!.boss = true;
    });
    runUntil(g, (ev) => ev.some((e) => e.type === 'effect' && e.effect === 'stun'));
    const boss = [...g.units.values()].find((u) => u.kind === 'creep' && u.status & STATUS.stunned)!;
    const stun = boss.buffs.find((b) => b.kind === 'stun')!;
    expect(stun.untilMs - g.timeMs).toBeLessThanOrEqual(1000);
  });

  it('lifesteal and heal restore HP; thorns hurt melee attackers', () => {
    const data = testData();
    data.units.sprout = {
      ...data.units.sprout!,
      hp: 2000,
      abilities: [
        { name: 'Thorns', kind: 'thorns', ratio: 1 },
        { name: 'Mend', kind: 'heal', amount: 50, radius: 600, cooldownMs: 1000 },
      ],
    };
    const g = newGame(data);
    g.apply({ type: 'build', player: 0, unit: 'sprout', col: 0, row: 2 });
    const sprout = fightersOf(g, 0)[0]!;
    const events = runUntil(g, (ev) => ev.some((e) => e.type === 'effect' && e.effect === 'heal'), 6000);
    expect(events.some((e) => e.type === 'damage' && e.sourceId === sprout.id && e.targetId !== sprout.id)).toBe(true);
    const thorn = events.find((e) => e.type === 'damage' && e.targetId !== sprout.id && e.sourceId === sprout.id);
    expect(thorn).toBeDefined();
  });

  it('a thorns aura makes melee allies return damage, small shares included', () => {
    const data = testData();
    data.units.sprout = { ...data.units.sprout!, hp: 3000 };
    // The ward stands at the back and is never hit itself; the sprout has no thorns of its own.
    data.units.archer = { ...data.units.archer!, abilities: [{ name: 'Ward', kind: 'aura', stat: 'thorns', amount: 0.05, radius: 2000 }] };
    const g = newGame(data);
    g.apply({ type: 'build', player: 0, unit: 'sprout', col: 0, row: 2 });
    g.apply({ type: 'build', player: 0, unit: 'archer', col: 4, row: 2 });
    const sprout = fightersOf(g, 0).find((u) => u.def === 'sprout')!;
    // A grub hit (5-7, minus armor) returns well under 1 HP, but it still lands.
    const events = runUntil(g, (ev) => ev.some((e) => e.type === 'damage' && e.sourceId === sprout.id && e.amount < 1), 8000);
    const reflect = events.find((e) => e.type === 'damage' && e.sourceId === sprout.id && e.amount < 1);
    expect(reflect && reflect.type === 'damage' && reflect.amount).toBeGreaterThan(0);
  });

  it('novas blast every enemy nearby', () => {
    const g = withArcher([{ name: 'Quake', kind: 'nova', damage: 5, radius: 2000, cooldownMs: 500 }]);
    // A nova once several creeps have spawned hits all of them in the same tick.
    const tick = runUntil(g, (ev) => ev.some((e) => e.type === 'effect' && e.effect === 'nova') && damageBy(ev, archerId(g)).length > 2);
    expect(tick.length).toBeGreaterThan(0);
  });

  it('kings learn granted abilities after their wave', () => {
    const data = withRules({});
    data.rules.king = { ...data.rules.king, grants: [{ wave: 1, ability: { name: 'Royal Aura', kind: 'aura', stat: 'armor', amount: 5, radius: 800 } }] };
    const g = newGame(data);
    runUntil(g, phaseIs('build'));
    expect(g.king(0).granted.map((a) => a.name)).toEqual(['Royal Aura']);
  });
});

describe('legion abilities', () => {
  it('only reference existing fighters', async () => {
    const { FIGHTER_ABILITIES } = await import('../data/abilities.ts');
    const { LEGION_DATA } = await import('../data/legion.ts');
    for (const id of Object.keys(FIGHTER_ABILITIES)) expect(LEGION_DATA.units[id]?.abilities?.length).toBeGreaterThan(0);
  });

  it('summon helpers that exist and that no builder can build', async () => {
    const { LEGION_DATA: d } = await import('../data/legion.ts');
    const buildable = new Set(Object.values(d.builders).flatMap((b) => b.fighters));
    const summons = Object.values(d.units).flatMap((u) => (u.abilities ?? []).filter((a) => a.kind === 'summon'));
    expect(summons.length).toBeGreaterThanOrEqual(7);
    for (const a of summons) {
      if (a.kind !== 'summon') continue;
      const helper = d.units[a.unit];
      expect(helper, a.unit).toBeDefined();
      expect(buildable.has(a.unit)).toBe(false);
      expect(helper!.tier ?? helper!.goldCost ?? helper!.food).toBeUndefined();
    }
  });
});

describe('ascended fighters (second upgrade stage)', () => {
  it('follow their final upgrade, cost what was put in and grow by STAT_GROWTH', async () => {
    const { LEGION_DATA: d } = await import('../data/legion.ts');
    const { ASCENSIONS, STAT_GROWTH } = await import('../data/ascended.ts');
    for (const a of ASCENSIONS) {
      const from = d.units[a.from]!;
      const up = d.units[a.id]!;
      expect(from.upgradesTo).toContain(a.id);
      expect([up.tier, up.upgradesTo, up.morph]).toEqual([undefined, undefined, undefined]);
      expect(up.hp / from.hp).toBeCloseTo(1 + STAT_GROWTH, 1);
      expect(up.food).toBe((from.food ?? 0) + 1);
    }
    // Not in any roster or morph pool: only reachable by upgrading.
    const buildable = new Set(Object.values(d.builders).flatMap((b) => b.fighters));
    for (const a of ASCENSIONS) expect(buildable.has(a.id)).toBe(false);
  });

  it('upgrade cogling -> gearknight -> cog templar in a game', async () => {
    const { LEGION_DATA: d } = await import('../data/legion.ts');
    const g = new Game({ seed: 1, data: d, players: [{ id: 'a', name: 'A', team: 0, builder: 'clockwork' }, { id: 'b', name: 'B', team: 1, builder: 'grove' }] });
    const p = g.players[0]!;
    p.gold = 1000;
    p.foodCap = 50;
    expect(g.apply({ type: 'build', player: 0, unit: 'cogling', col: 0, row: 0 }).ok).toBe(true);
    const u = fightersOf(g, 0)[0]!;
    expect(g.apply({ type: 'upgrade', player: 0, unitId: u.id, to: 'gearknight' }).ok).toBe(true);
    expect(g.apply({ type: 'upgrade', player: 0, unitId: u.id, to: 'cog-templar' }).ok).toBe(true);
    expect([u.def, u.invested, p.gold]).toEqual(['cog-templar', 25 + 125 + 150, 1000 - 300]);
  });
});

describe('summons', () => {
  function withSummoner(summon: Partial<Extract<AbilityDef, { kind: 'summon' }>> = {}) {
    const data = testData();
    data.units.imp = {
      id: 'imp', name: 'Imp', hp: 100, armor: 0, armorType: 'light', moveSpeed: 270, radius: 14,
      attack: { damage: [30, 30], cooldownMs: 500, range: 90, type: 'normal' },
    };
    data.units.archer = { ...data.units.archer!, abilities: [{ name: 'Call', kind: 'summon', unit: 'imp', count: 2, radius: 2000, label: 'IMPS', ...summon }] };
    const g = newGame(data);
    g.apply({ type: 'build', player: 0, unit: 'archer', col: 0, row: 4 });
    return g;
  }
  const helpers = (g: Game) => [...g.units.values()].filter((u) => u.summoner !== undefined);

  it('call their helpers once per wave; the helpers fight for the owner and vanish at wave end', () => {
    const g = withSummoner();
    const archer = fightersOf(g, 0)[0]!;
    const events = runUntil(g, () => helpers(g).length > 0);
    expect(events.filter((e) => e.type === 'effect' && e.effect === 'summon')).toHaveLength(2);
    for (const h of helpers(g)) expect([h.kind, h.owner, h.team, h.summoner, h.area]).toEqual(['fighter', 0, 0, archer.id, archer.area]);
    // No second call in the same wave, even after the helpers fell.
    const fight = runUntil(g, phaseIs('build'));
    expect(fight.filter((e) => e.type === 'effect' && e.effect === 'summon')).toHaveLength(0);
    expect(fight.some((e) => e.type === 'gold' && e.reason === 'bounty' && e.player === 0)).toBe(true);
    // Gone after the wave, not revived on the grid; food untouched.
    expect(helpers(g)).toHaveLength(0);
    expect(fightersOf(g, 0)).toHaveLength(1);
    expect(g.foodUsed(0)).toBe(0);
    // The next wave calls them again.
    runUntil(g, phaseIs('fight'));
    runUntil(g, () => helpers(g).length > 0);
    expect(helpers(g)).toHaveLength(2);
  });

  it('respect cooldown, cap and lifetime', () => {
    const g = withSummoner({ count: 1, cooldownMs: 1000, durationMs: 1500, max: 1 });
    runUntil(g, () => helpers(g).length > 0);
    const first = helpers(g)[0]!;
    const born = g.timeMs;
    // The cap holds while it stands; it leaves when its time is up, then the next one comes.
    runUntil(g, () => !g.units.has(first.id) || g.phase !== 'fight');
    expect(g.timeMs - born).toBeLessThanOrEqual(1500);
    expect(helpers(g).length).toBeLessThanOrEqual(1);
    runUntil(g, () => helpers(g).length > 0 || g.phase !== 'fight');
    if (g.phase === 'fight') expect(helpers(g)[0]!.id).not.toBe(first.id);
  });

  it('replay identically', () => {
    const play = () => {
      const g = withSummoner({ cooldownMs: 2000, durationMs: 3000, max: 3 });
      defend(g, 1);
      runUntil(g, phaseIs('build'));
      return JSON.stringify([...g.units.values()]) + g.timeMs;
    };
    expect(play()).toBe(play());
  });
});

describe('campaign nodes (PvE)', () => {
  const solo = (data: GameData, campaign: CampaignConfig, seed = 1) =>
    new Game({ seed, data, players: [{ id: 'a', name: 'Alice', team: 0, builder: 'grove' }], campaign });
  const over = (ev: GameEvent[]) => ev.some((e) => e.type === 'gameOver');

  it('plays only its waves and is won once the last one is cleared', () => {
    const g = solo(testData(), { firstWave: 2, lastWave: 2 });
    expect([g.pve, g.wave, g.phaseEndsAtMs]).toEqual([true, 2, g.buildDurationMs(2)]);
    defend(g, 0);
    const events = runUntil(g, over);
    expect(g.winner).toBe(0);
    expect(events.filter((e) => e.type === 'phase' && e.phase === 'fight').map((e) => e.type === 'phase' && e.wave)).toEqual([2]);
    expect(g.players[0]!.gold).toBeGreaterThan(0);
  });

  it('is lost when the king falls', () => {
    const base = testData();
    const data = { ...base, units: { ...base.units, king: { ...base.units.king!, hp: 10, hpRegen: 0, attack: { ...base.units.king!.attack, damage: [0, 0] as [number, number] } } } };
    const g = solo(data, { firstWave: 1, lastWave: 2 });
    runUntil(g, over);
    expect(g.winner).toBe(1);
  });

  it('has no sends and never ticks into an arena', () => {
    const g = solo(withRules({ arenaWaves: [1] }), { firstWave: 1, lastWave: 2 });
    expect(g.apply({ type: 'sendMerc', player: 0, merc: 'brute' }).ok).toBe(false);
    defend(g, 0);
    const events = runUntil(g, over);
    expect(events.some((e) => e.type === 'phase' && e.phase === 'arena')).toBe(false);
  });

  it('resumes the next node from a snapshot: army, economy and king', () => {
    const g = solo(testData(), { firstWave: 1, lastWave: 1 });
    g.players[0]!.gold = 1000;
    defend(g, 0);
    g.apply({ type: 'upgrade', player: 0, unitId: fightersOf(g, 0).find((u) => u.def === 'sprout')!.id, to: 'oak' });
    g.apply({ type: 'upgradeKing', player: 0, stat: 'hp' });
    g.apply({ type: 'upgradeKing', player: 0, stat: 'attack' });
    runUntil(g, over);
    g.king(0).hp -= 300;
    const snap = g.campaignState();
    const next = solo(testData(), { firstWave: 2, lastWave: 2, start: snap });
    expect(next.campaignState()).toEqual(snap);
    expect(fightersOf(next, 0).map((u) => [u.def, u.cell, u.fresh])).toEqual(fightersOf(g, 0).map((u) => [u.def, u.cell, false]));
    expect([next.king(0).maxHp, next.king(0).mods.damage]).toEqual([g.king(0).maxHp, g.king(0).mods.damage]);
    // A restored fighter sells at the normal refund, not as freshly placed.
    const oak = fightersOf(next, 0).find((u) => u.def === 'oak')!;
    const gold = next.players[0]!.gold;
    next.apply({ type: 'sell', player: 0, unitId: oak.id });
    expect(next.players[0]!.gold).toBe(gold + Math.floor(oak.invested * 0.5));
  });

  it('applies elite affixes to wave creeps', () => {
    const g = solo(testData(), { firstWave: 1, lastWave: 1, affix: { hpMul: 2, countMul: 1.5, armor: 3, abilities: [{ name: 'Spikes', kind: 'thorns', ratio: 0.2 }] } });
    defend(g, 0);
    const spawned = new Set<number>();
    runUntil(g, (ev) => {
      for (const e of ev) if (e.type === 'spawn' && g.units.get(e.unitId)?.kind === 'creep') spawned.add(e.unitId);
      return over(ev);
    });
    expect(spawned.size).toBe(9);
    const g2 = solo(testData(), { firstWave: 1, lastWave: 1, affix: { hpMul: 2, armor: 3, abilities: [{ name: 'Spikes', kind: 'thorns', ratio: 0.2 }] } });
    const creep = runUntil(g2, (ev) => ev.some((e) => e.type === 'spawn' && g2.units.get(e.unitId)?.kind === 'creep'));
    const c = [...g2.units.values()].find((u) => u.kind === 'creep')!;
    expect(creep.length).toBeGreaterThan(0);
    expect([c.maxHp, c.mods.armor, c.granted.map((a) => a.name)]).toEqual([120, 3, ['Spikes']]);
  });
});

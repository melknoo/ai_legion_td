import { describe, expect, it } from 'vitest';
import { LEGION_DATA as D } from '../data/legion.ts';
import { Game } from '../sim/game.ts';
import { botCommands } from '../sim/bot.ts';
import { enterNode, finishBattle, newWatch, nodeBattle, parseRun, reachable, type RunState } from './run.ts';
import { rescue, WATCH_WAVES } from './watch.ts';

function battle(run: RunState) {
  const started = run.status === 'battle' ? run : enterNode(run, D, reachable(run)[0]!.id);
  const b = nodeBattle(started, D)!;
  const game = new Game({
    seed: b.seed, data: b.data, campaign: b.campaign,
    players: [{ id: 'you', team: 0, name: 'You', builder: run.builder }],
  });
  return { started, game };
}

function play(run: RunState) {
  const { started, game } = battle(run);
  for (let i = 0; i < 8000 && game.phase !== 'over'; i++) {
    for (const cmd of botCommands(game, 0)) game.apply(cmd);
    game.tick();
  }
  expect(game.winner).toBe(0);
  return finishBattle(started, D, { won: true, state: game.campaignState(), leaks: game.players[0]!.leaks });
}

describe('The Last Watch', () => {
  it('waits indefinitely for Pip and GO, blocks the old economy and pays only the promised gold', () => {
    const run = newWatch(D, 7);
    const { game } = battle(run);
    const player = game.players[0]!;
    expect(player).toMatchObject({ gold: 25, income: 0, workers: 0, lumber: 0, fighters: ['cogling'] });
    expect(game.data.waves.map((w) => w.count)).toEqual([4, 8, 8, 12, 16, 1]);
    expect(game.apply({ type: 'startWave', player: 0 }).ok).toBe(false);
    expect(game.apply({ type: 'build', player: 0, unit: 'rifler', col: 0, row: 4 }).ok).toBe(false);
    game.king(0).hp -= 100;
    for (let i = 0; i < 5000; i++) game.tick();
    expect(game.phase).toBe('build');
    expect(game.king(0).hp).toBe(run.army.king.hp - 100);
    expect(game.apply({ type: 'build', player: 0, unit: 'cogling', col: 1, row: 4 }).ok).toBe(true);
    const pip = [...game.units.values()].find((u) => u.pip)!;
    expect(game.apply({ type: 'reposition', player: 0, unitId: pip.id, col: 2, row: 4 }).ok).toBe(false);
    expect(game.apply({ type: 'sell', player: 0, unitId: pip.id }).ok).toBe(true);
    expect(game.apply({ type: 'startWave', player: 0 }).ok).toBe(false);
    const second = play(run);
    expect(second.army.players[0]).toMatchObject({ gold: 60, fighters: ['cogling', 'rifler'] });
    expect(second.army.units[0]?.pip).toBe(true);
    const next = battle(second).game;
    next.players[0]!.lumber = 500;
    expect(next.apply({ type: 'buyWorker', player: 0 }).ok).toBe(false);
    expect(next.apply({ type: 'upgradeFarm', player: 0 }).ok).toBe(false);
    expect(next.apply({ type: 'upgradeKing', stat: 'hp', player: 0 }).ok).toBe(false);
    expect(next.apply({ type: 'sell', player: 0, unitId: [...next.units.values()].find((u) => u.pip)!.id }).ok).toBe(false);
    expect(D.rules.startGold).toBe(300);
    expect(D.waves[0]?.count).toBe(36);
    expect(D.units['stone-golem']!.boss).toBeFalsy();
  });

  it.each(['forge', 'post'] as const)('saves the %s rescue once and can win through the boss', (choice) => {
    let run = newWatch(D, 42);
    expect(rescue(run, choice)).toBe(run);
    for (let wave = 1; wave <= 3; wave++) run = play(run);
    expect(run.status).toBe('rescue');
    expect(reachable(run)).toEqual([]);
    const branch = rescue(parseRun(JSON.stringify(run))!, choice);
    expect(branch.watch?.rescue).toBe(choice);
    expect(rescue(branch, choice)).toBe(branch);
    expect(branch.army.players[0]!.gold).toBe(run.army.players[0]!.gold);
    expect(branch.army.units.filter((u) => u.pip)).toHaveLength(1);
    expect(branch.army.units.find((u) => u.pip)!.def).toBe(choice === 'forge' ? 'gearknight' : 'cogling');
    expect(branch.army.units.some((u) => u.def === 'brass-captain')).toBe(choice === 'post');
    expect(new Set(branch.army.units.map((u) => [u.col, u.row].join())).size).toBe(branch.army.units.length);
    const fourth = battle(branch).game;
    const hero = [...fourth.units.values()].find((u) => u.pip)!;
    const move = (col: number, row: number) => fourth.apply({ type: 'reposition', player: 0, unitId: hero.id, col, row });
    expect(move(-1, 0).ok).toBe(false);
    const occupied = branch.army.units.find((u) => !u.pip)!;
    expect(move(occupied.col, occupied.row).ok).toBe(false);
    expect(move(8, 8).ok).toBe(true);
    expect(fourth.campaignState().units.find((u) => u.pip)).toMatchObject({ col: 8, row: 8 });
    expect(fourth.players[0]!.gold).toBe(branch.army.players[0]!.gold);
    fourth.apply({ type: 'startWave', player: 0 });
    fourth.tick();
    expect(move(9, 8).ok).toBe(false);
    run = play(play(branch));
    const { game } = battle(run);
    expect(game.data.units['stone-golem']).toMatchObject({ name: 'Bellbreaker', boss: true, bounty: 0 });
    const pip = [...game.units.values()].find((u) => u.pip)!;
    const to = choice === 'forge' ? 'cog-templar' : 'gearknight';
    expect(game.apply({ type: 'upgrade', player: 0, unitId: pip.id, to }).ok).toBe(true);
    expect(game.campaignState().units.find((u) => u.pip)!.def).toBe(to);
    run = play(run);
    expect(run.status).toBe('won');
    expect(run.stats.waves).toBe(WATCH_WAVES.length);
    expect(parseRun(JSON.stringify(run))).toEqual(run);
  });

  it('loses one wall per defeat and restores the exact wave without duplicating money or troops', () => {
    let run = newWatch(D, 3);
    const fourth = rescue(play(play(play(run))), 'post');
    run = battle(fourth).started;
    const seed = nodeBattle(run, D)!.seed;
    for (let walls = 2; walls >= 0; walls--) {
      run = finishBattle(run, D, { won: false, leaks: 8 });
      expect(run.watch?.barricades).toBe(walls);
      expect(run.status).toBe(walls ? 'battle' : 'lost');
      expect(run.wave).toBe(4);
      expect(run.army.players).toEqual(fourth.army.players);
      expect(run.army.units).toEqual(fourth.army.units);
      if (walls) expect(nodeBattle(parseRun(JSON.stringify(run))!, D)!.seed).toBe(seed);
    }
    expect(run.army.king.hp).toBe(0);
    expect(run.stats.leaks).toBe(24);
  });
});

import { describe, expect, it } from 'vitest';
import { LEGION_DATA as D } from '../data/legion.ts';
import { Game } from '../sim/game.ts';
import { newProfile, parseProfile, withRun } from './profile.ts';
import { enterNode, finishBattle, newRun, newWatch, nodeBattle, parseRun, reachable, type RunState } from './run.ts';

function playNode(run: RunState) {
  const started = enterNode(run, D, reachable(run)[0]!.id);
  const b = nodeBattle(started, D)!;
  const game = new Game({
    seed: b.seed, data: b.data, campaign: b.campaign,
    players: [{ id: 'you', team: 0, name: 'You', builder: run.builder }],
  });
  return { started, game };
}

describe('The Long Road', () => {
  it('remembers the last victorious watch, including a promotion, through a failed replay', () => {
    const w = newWatch(D, 3);
    w.watch!.rescue = 'forge';
    w.status = 'won';
    w.army.units.push({ owner: 0, def: 'cog-templar', row: 3, col: 2, pip: true, invested: 150 });
    const first = withRun(newProfile('', 0), w);
    const replay = withRun(first, { ...w, watch: { barricades: 0, rescue: 'post' }, status: 'lost' });
    expect(parseProfile(JSON.stringify(replay)).profile!.meta.watch).toEqual({ cleared: true, rescue: 'forge', pip: 'cog-templar' });
  });

  it.each(['forge', 'post'] as const)('travels with Pip after saving the %s and earns supplies once', rescue => {
    const run = newRun(D, 4, 'clockwork', { origin: { rescue, pip: 'gearknight' } });
    const { started, game } = playNode(run);
    const me = game.players[0]!;
    expect(me).toMatchObject({ gold: 60, workers: 0, lumber: 0 });
    expect(game.data.waves.slice(0, 2).map(w => w.count)).toEqual([14, 22]);
    expect(game.data.units['cog-templar']!.goldCost).toBe(rescue === 'forge' ? 135 : 150);
    expect(run.army.units.some(u => u.def === 'brass-captain')).toBe(rescue === 'post');
    const pip = [...game.units.values()].find(u => u.pip)!;
    expect(game.apply({ type: 'sell', player: 0, unitId: pip.id }).ok).toBe(false);
    expect(game.apply({ type: 'reposition', player: 0, unitId: pip.id, col: 1, row: 3 }).ok).toBe(true);
    expect(game.apply({ type: 'buyWorker', player: 0 }).ok).toBe(false);
    expect(game.apply({ type: 'build', player: 0, unit: 'rifler', col: 4, row: 4 }).ok).toBe(true);
    for (let i = 0; i < 4000; i++) game.tick();
    expect(game.timeMs).toBe(0);
    for (let i = 0; i < 8000 && game.phase !== 'over'; i++) {
      if (game.phase === 'build') game.endBuildPhase();
      game.tick();
    }
    expect(game.winner).toBe(0);
    const after = finishBattle(started, D, { won: true, state: game.campaignState(), leaks: me.leaks });
    expect(after.army.players[0]).toMatchObject({ workers: 1, lumber: 97, gold: 210 });
    expect(after.army.units.filter(u => u.pip)).toHaveLength(1);
    expect(parseRun(JSON.stringify(after))).toEqual(after);
    expect(run.journey!.supplies.workers).toBe(1);
  });

  it('applies veteran bonuses only to Pip, including after upgrades', () => {
    const run = newRun(D, 6, 'clockwork', { origin: { rescue: 'forge' } });
    run.journey!.rank = 2;
    run.army.players[0]!.gold = 500;
    const { game } = playNode(run);
    const pip = [...game.units.values()].find(u => u.pip)!;
    expect(game.apply({ type: 'upgrade', player: 0, unitId: pip.id, to: 'cog-templar' }).ok).toBe(true);
    expect(pip.maxHp).toBe(D.units['cog-templar']!.hp + 300);
    expect(pip.mods.damage).toBe(30);
    expect(game.data.units['cog-templar']!.hp).toBe(D.units['cog-templar']!.hp);
  });

  it('preserves classic expeditions and the base balance', () => {
    const run = newRun(D, 4, 'clockwork');
    const { game } = playNode(run);
    expect(game.players[0]).toMatchObject({ gold: 300, workers: 1, lumber: 97 });
    expect(game.data.waves[0]!.count).toBe(36);
    expect(run.army.units).toEqual([]);
    game.tick();
    expect(game.timeMs).toBeGreaterThan(0);
  });
});

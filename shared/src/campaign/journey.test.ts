import { describe, expect, it } from 'vitest';
import { LEGION_DATA as D } from '../data/legion.ts';
import { Game } from '../sim/game.ts';
import { assignFacility } from './village.ts';
import { settleRun } from './meta.ts';
import { runMods, runData } from './ops.ts';
import { newProfile, parseProfile, withRun } from './profile.ts';
import { chooseReward, enterNode, finishBattle, newRun, newWatch, nodeBattle, parseRun, reachable, type RunState } from './run.ts';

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
    const old = JSON.parse(JSON.stringify(first));
    delete old.meta.watch.pip;
    expect(parseProfile(JSON.stringify(old)).profile!.meta.watch.pip).toBe('cog-templar');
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
    expect(after.army.players[0]).toMatchObject({ workers: 1, lumber: 97, gold: 210 + 15 * Math.max(0, 3 - me.leaks) });
    expect(after.army.units.filter(u => u.pip)).toHaveLength(1);
    expect(parseRun(JSON.stringify(after))).toEqual(after);
    expect(run.journey!.supplies.workers).toBe(1);
  });

  it.each(['forge', 'post'] as const)('plays the bridge mission for %s and settles its reward once', rescue => {
    const run = newRun(D, 5, 'clockwork', { origin: { rescue } });
    const first = playNode(run);
    const camp = finishBattle(first.started, D, { won: true, state: first.game.campaignState(), leaks: 1 });
    expect(camp.journey?.report).toContain('2/3 SAFE +30G');
    const next = chooseReward(camp, D, null);
    const { game, started } = playNode(next);
    expect(game.campaign?.order).toBe(rescue === 'forge' ? 'siege' : undefined);
    game.wave = 4;
    game.players[0]!.gold = 500;
    expect(game.apply({ type: 'build', player: 0, unit: 'rifler', col: 3, row: 3 }).ok).toBe(rescue === 'post');
    const pip = [...game.units.values()].find(u => u.pip)!;
    expect(game.apply({ type: 'reposition', player: 0, unitId: pip.id, col: 2, row: 4 }).ok).toBe(true);
    const result = { won: true, state: game.campaignState(), leaks: 2 };
    const after = finishBattle(started, D, result);
    const veteran = D.units.gearknight!;
    expect(runData(after, D).units.gearknight!.armor).toBe(veteran.armor + (rescue === 'forge' ? 1 : 0));
    const ignis = D.units['warlord-ignis']!;
    expect(runData(after, D).units[ignis.id]!.armor).toBe(rescue === 'forge' ? Math.max(0, ignis.armor - 4) : ignis.armor);
    expect(after.journey?.rank).toBe(rescue === 'forge' ? 1 : 0);
    expect(after.army.players[0]!.fighters.includes('brass-captain')).toBe(rescue === 'post');
    expect(finishBattle(after, D, result)).toBe(after);
    expect(reachable(chooseReward(after, D, null)).length).toBeGreaterThan(1);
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

  it('keeps new buildings on defeat and applies one unlocked service only to future story runs', () => {
    const run = newRun(D, 5, 'clockwork', { origin: { rescue: 'forge' } });
    run.stats.waves = 4;
    const home = withRun(newProfile('', 0), run);
    expect(home.meta.village).toBe(2);
    expect(assignFacility(home, 3)).toBe(home);
    const selected = assignFacility(home, 2);
    expect(runMods(run).shopDiscount).toBe(0);
    const end = settleRun(selected, { ...run, status: 'lost' })!.profile;
    const loaded = parseProfile(JSON.stringify(end)).profile!;
    expect(loaded.meta.facility).toBe(2);
    const again = newRun(D, 7, 'grove', { origin: { rescue: 'post', facility: loaded.meta.facility } });
    expect(runMods(again).shopDiscount).toBe(0.1);
    expect(withRun(loaded, again).meta.village).toBe(2);
    expect(settleRun(loaded, { ...again, stats: { ...again.stats, bosses: 1 }, status: 'won' })!.profile.meta.village).toBe(3);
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

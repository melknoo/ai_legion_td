import { afterEach, describe, expect, it } from 'vitest';
import { LEGION_DATA as D } from '../data/legion.ts';
import { achievementDef, award } from './achievements.ts';
import { buyTalent, builderUnlocked, difficultiesOpen, renownFor, settleRun, talentCost, talentLevel, unlockBuilder, type PackMeta } from './meta.ts';
import { kingMax, queueRelics, runMods } from './ops.ts';
import { DEMO_PACK, usePack } from './pack.ts';
import { HISTORY, newProfile, parseProfile, withRun } from './profile.ts';
import { relicOptions } from './relics.ts';
import { Rng } from '../sim/rng.ts';
import { chooseReward, finishBattle, newRun, nodeBattle, enterNode, reachable, type RunState } from './run.ts';
import type { TalentDef } from './talents.ts';

const TALENTS: TalentDef[] = [
  { id: 'gold', branch: 'treasury', name: 'Gold', text: 'START WITH +25 GOLD', costs: [10, 20], start: (run, level) => void (run.army.players[0]!.gold += 25 * level) },
  { id: 'crown', branch: 'crown', name: 'Crown', text: 'KING +10% MAX HP', costs: [30], data: (d, level) => ({ ...d, units: { ...d.units, king: { ...d.units.king!, hp: Math.round(d.units.king!.hp * (1 + 0.1 * level)) } } }) },
  { id: 'guard', branch: 'crown', name: 'Guard', text: 'GUARD -5%', costs: [5, 5], run: { guard: -0.05 } },
  { id: 'heirloom', branch: 'scouting', name: 'Heirloom', text: 'START WITH A RELIC', costs: [15], start: (run) => queueRelics(run, relicOptions(new Rng(run.seed), [], 3)) },
];
const META: PackMeta = { starters: ['clockwork', 'grove'], builderCosts: { frost: 40 }, talents: TALENTS };

const finished = (status: 'won' | 'lost', patch: Partial<RunState> = {}): RunState => ({
  ...newRun(D, 1, 'grove'),
  status,
  stats: { waves: 12, nodes: 9, leaks: 3, elites: 2, bosses: 1 },
  relics: ['whetstone'],
  ...patch,
});

describe('renown and records', () => {
  afterEach(() => usePack(DEMO_PACK));

  it('pays for waves, elites, bosses and the win, more on hard', () => {
    expect(renownFor(finished('lost'))).toBe(12 + 10 + 15);
    expect(renownFor(finished('won'))).toBe(12 + 10 + 15 + 25);
    expect(renownFor(finished('won', { difficulty: 1 }))).toBe(Math.round((12 + 10 + 15 + 25) * 1.5));
  });

  it('books a finished run once and forgets it', () => {
    const run = finished('won', { act: 4 });
    const profile = withRun(newProfile('', 0), run);
    const { profile: after, record } = settleRun(profile, run)!;
    expect(after.run).toBeUndefined();
    expect(after.meta.renown).toBe(record.renown);
    expect(after.meta.stats).toEqual({ runs: 1, wins: 1, waves: 12, elites: 2, bosses: 1, bestAct: 4 });
    expect(after.meta.history).toEqual([record]);
    expect(after.meta.seenRelics).toEqual(['whetstone']);
    expect(difficultiesOpen(profile)).toBe(1);
    expect(difficultiesOpen(after)).toBe(2);
    // Not a run in progress, not the prologue.
    expect(settleRun(profile, { ...run, status: 'map' })).toBeNull();
    expect(settleRun(profile, { ...run, watch: { barricades: 1 } })).toBeNull();
    // The slot survives storage with everything it gained.
    expect(parseProfile(JSON.stringify(after)).profile).toEqual(after);
  });

  it('awards achievements once, for the run and for the totals', () => {
    const run = finished('won', { stats: { waves: 12, nodes: 9, leaks: 3, elites: 3, bosses: 1 }, curses: ['leaky-roof'] });
    const first = settleRun(withRun(newProfile('', 0), run), run)!;
    expect(first.earned.map((a) => a.id).sort()).toEqual(['border-fort', 'clean-sweep', 'cursed-crown', 'elite-hunter']);
    expect(first.profile.meta.wonWith).toEqual(['grove']);
    const again = settleRun(first.profile, run)!;
    expect(again.earned).toEqual([]);
    expect(again.profile.meta.achievements).toEqual(first.profile.meta.achievements);
    // The prologue's achievement comes with its flag, without a run.
    const cleared = withRun(newProfile('', 0), { ...finished('won'), watch: { barricades: 3 } });
    expect(award(cleared).earned.map((a) => a.id)).toEqual(['last-watch']);
    expect(award(newProfile('', 0)).earned).toEqual([]);
    expect(achievementDef('constructor')).toBeUndefined();
  });

  it('keeps the newest runs only', () => {
    let profile = newProfile('', 0);
    for (let i = 0; i < HISTORY + 3; i++) profile = settleRun(profile, finished('lost', { seed: i, builder: `b${i}` }))!.profile;
    expect(profile.meta.history).toHaveLength(HISTORY);
    expect(profile.meta.history[0]!.builder).toBe(`b${HISTORY + 2}`);
    expect(profile.meta.stats.runs).toBe(HISTORY + 3);
  });
});

describe('talents and builders', () => {
  afterEach(() => usePack(DEMO_PACK));

  it('leaves every builder open and sells nothing without a pack', () => {
    const profile = newProfile('', 0);
    expect(builderUnlocked(profile, 'frost')).toBe(true);
    expect(buyTalent({ ...profile, meta: { ...profile.meta, renown: 999 } }, 'gold').meta.talents).toEqual({});
  });

  it('unlocks builders for renown', () => {
    usePack({ id: 'full', acts: 3, meta: META });
    let profile = newProfile('', 0);
    expect(builderUnlocked(profile, 'grove')).toBe(true);
    expect(builderUnlocked(profile, 'frost')).toBe(false);
    expect(unlockBuilder(profile, D, 'frost')).toBe(profile);
    profile = { ...profile, meta: { ...profile.meta, renown: 50 } };
    expect(unlockBuilder(profile, D, 'constructor')).toBe(profile);
    expect(unlockBuilder(profile, D, 'grove')).toBe(profile);
    profile = unlockBuilder(profile, D, 'frost');
    expect(profile.meta.renown).toBe(10);
    expect(builderUnlocked(profile, 'frost')).toBe(true);
    expect(unlockBuilder(profile, D, 'frost')).toBe(profile);
  });

  it('buys talent levels up to the highest one', () => {
    usePack({ id: 'full', acts: 3, meta: META });
    let profile = newProfile('', 0);
    profile = { ...profile, meta: { ...profile.meta, renown: 35 } };
    expect(talentCost(profile, 'gold')).toBe(10);
    profile = buyTalent(buyTalent(profile, 'gold'), 'gold');
    expect(talentLevel(profile, 'gold')).toBe(2);
    expect(profile.meta.renown).toBe(5);
    expect(talentCost(profile, 'gold')).toBeNull();
    expect(buyTalent(profile, 'gold')).toBe(profile);
    expect(buyTalent(profile, 'crown')).toBe(profile);
    expect(buyTalent(profile, 'nonsense')).toBe(profile);
    // Levels from a tampered save are capped.
    expect(talentLevel({ ...profile, meta: { ...profile.meta, talents: { gold: 99 } } }, 'gold')).toBe(2);
  });

  it('gives a new run what the talents promise, and only a new one', () => {
    usePack({ id: 'full', acts: 3, meta: META });
    const plain = newRun(D, 5, 'grove');
    const run = newRun(D, 5, 'grove', { talents: { gold: 2, crown: 1, guard: 2, heirloom: 1, nonsense: 3 } });
    expect(run.talents).toEqual({ gold: 2, crown: 1, guard: 2, heirloom: 1 });
    expect(run.army.players[0]!.gold).toBe(plain.army.players[0]!.gold + 50);
    expect(kingMax(run, D)).toBe(Math.round(kingMax(plain, D) * 1.1));
    expect(run.army.king.hp).toBe(kingMax(run, D));
    expect(runMods(run).guard).toBeCloseTo(-0.1);
    // The heirloom: a relic to choose before the first node.
    expect(run.status).toBe('reward');
    expect(run.rewards[0]).toMatchObject({ kind: 'relic' });
    let started = chooseReward(run, D, 0);
    expect(started.status).toBe('map');
    started = enterNode(started, D, reachable(started)[0]!.id);
    expect(nodeBattle(started, D)!.campaign.kingGuard).toBeCloseTo(0.25);
    expect(finishBattle(started, D, { won: false }).talents).toEqual(run.talents);
    expect(plain.talents).toBeUndefined();
  });
});

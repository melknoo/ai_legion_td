import { describe, expect, it } from 'vitest';
import { LEGION_DATA as D } from '../data/legion.ts';
import { PROFILE_VERSION, legacyProfile, newProfile, ongoingRun, parseProfile, withRun } from './profile.ts';
import { newRun, newWatch } from './run.ts';

describe('profile slots', () => {
  it('round-trips a profile with a run', () => {
    const p = withRun(newProfile('ONE', 1000), newRun(D, 7, 'clockwork'));
    const read = parseProfile(JSON.stringify(p));
    expect(read.profile).toEqual(p);
    expect(read.profile && 'lostRun' in read && read.lostRun).toBe(false);
  });

  it('reports malformed and unknown slots as damaged', () => {
    expect(parseProfile('{').profile).toBeNull();
    expect(parseProfile('[]').profile).toBeNull();
    expect(parseProfile('null').profile).toBeNull();
    expect(parseProfile(JSON.stringify({ ...newProfile('', 0), version: PROFILE_VERSION + 1 })).profile).toBeNull();
    expect(parseProfile(JSON.stringify({ version: PROFILE_VERSION })).profile).toBeNull();
  });

  it('keeps the slot when only its run is unreadable', () => {
    const p = { ...newProfile('', 0), run: { version: 999 } };
    const read = parseProfile(JSON.stringify(p));
    expect(read.profile?.run).toBeUndefined();
    expect(read.profile && 'lostRun' in read && read.lostRun).toBe(true);
  });

  it('fills meta fields a stored slot lacks and drops bad values', () => {
    const stored = { version: PROFILE_VERSION, name: 5, created: 'x', playtime: -3, meta: { renown: 12, stats: { wins: 2, runs: 'many' } } };
    const p = parseProfile(JSON.stringify(stored)).profile!;
    expect(p.name).toBe('');
    expect(p.created).toBe(0);
    expect(p.playtime).toBe(0);
    expect(p.meta.renown).toBe(12);
    expect(p.meta.watch).toEqual({ cleared: false });
    expect(p.meta.stats).toEqual({ runs: 0, wins: 2, waves: 0, elites: 0, bosses: 0, bestAct: 0 });
  });

  it('turns the old single autosave into a slot', () => {
    const run = newRun(D, 3, 'grove');
    const p = legacyProfile(JSON.stringify(run), true, 50)!;
    expect(p.run).toEqual(run);
    expect(p.meta.watch.cleared).toBe(true);
    expect(legacyProfile(null, false, 50)?.run).toBeUndefined();
    expect(legacyProfile('{"version":999}', true, 50)).toBeNull();
  });

  it('remembers a finished prologue and its rescue', () => {
    const watch = newWatch(D, 1);
    watch.watch!.rescue = 'post';
    let p = withRun(newProfile('', 0), watch);
    expect(p.meta.watch).toEqual({ cleared: false, rescue: 'post' });
    expect(ongoingRun(p)).toBe(watch);
    p = withRun(p, { ...watch, status: 'won' });
    expect(p.meta.watch.cleared).toBe(true);
    expect(ongoingRun(p)).toBeNull();
    // A later run or no run at all doesn't forget it.
    p = withRun(p, undefined);
    expect(p.run).toBeUndefined();
    expect(p.meta.watch).toEqual({ cleared: true, rescue: 'post' });
  });
});

import { parseRun, type RunState } from './run.ts';

/**
 * A save slot: one player's progress across runs plus at most one run in progress. Pure data; the
 * client picks where it is stored (browser storage or a file next to the desktop app).
 */
export const PROFILE_VERSION = 1;
export const SLOTS = 3;

export interface ProfileStats {
  runs: number;
  wins: number;
  waves: number;
  elites: number;
  bosses: number;
  /** Furthest act reached in any run. */
  bestAct: number;
}

export interface ProfileMeta {
  renown: number;
  /** The prologue: cleared once, and whom the player went after (colors later dialogue). */
  watch: { cleared: boolean; rescue?: 'forge' | 'post' };
  stats: ProfileStats;
}

export interface Profile {
  version: number;
  name: string;
  /** Epoch ms. */
  created: number;
  /** Seconds played in this slot. */
  playtime: number;
  meta: ProfileMeta;
  run?: RunState;
}

const newMeta = (): ProfileMeta => ({
  renown: 0,
  watch: { cleared: false },
  stats: { runs: 0, wins: 0, waves: 0, elites: 0, bosses: 0, bestAct: 0 },
});

export function newProfile(name: string, now: number): Profile {
  return { version: PROFILE_VERSION, name, created: now, playtime: 0, meta: newMeta() };
}

export type ProfileRead =
  /** `lostRun`: the slot is fine, but its run in progress came from a build this one can't read. */
  | { profile: Profile; lostRun: boolean }
  | { profile: null };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);

/**
 * Reads a stored slot. Unknown or malformed slots return `{ profile: null }`: the caller shows them
 * as damaged and never overwrites them. Meta fields a newer build added get their defaults.
 */
export function parseProfile(json: string): ProfileRead {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { profile: null };
  }
  if (!isObject(raw) || raw.version !== PROFILE_VERSION || !isObject(raw.meta)) return { profile: null };
  const defaults = newMeta();
  const meta = raw.meta;
  const watch = isObject(meta.watch) ? meta.watch : {};
  const stats = isObject(meta.stats) ? meta.stats : {};
  const profile: Profile = {
    version: PROFILE_VERSION,
    name: typeof raw.name === 'string' ? raw.name.slice(0, 16) : '',
    created: count(raw.created),
    playtime: count(raw.playtime),
    meta: {
      renown: count(meta.renown),
      watch: {
        cleared: watch.cleared === true,
        ...(watch.rescue === 'forge' || watch.rescue === 'post' ? { rescue: watch.rescue } : {}),
      },
      stats: Object.fromEntries(Object.keys(defaults.stats).map((k) => [k, count(stats[k])])) as unknown as ProfileStats,
    },
  };
  if (raw.run === undefined || raw.run === null) return { profile, lostRun: false };
  const run = parseRun(JSON.stringify(raw.run));
  if (run) profile.run = run;
  return { profile, lostRun: !run };
}

/**
 * A slot from the single autosave older builds kept (`run` = its JSON or null, `cleared` = the
 * prologue flag). Null when that run can't be read: the old save then stays where it is.
 */
export function legacyProfile(run: string | null, cleared: boolean, now: number): Profile | null {
  const profile = newProfile('', now);
  profile.meta.watch.cleared = cleared;
  if (run !== null) {
    const parsed = parseRun(run);
    if (!parsed) return null;
    if (parsed.watch?.rescue) profile.meta.watch.rescue = parsed.watch.rescue;
    if (parsed.watch && parsed.status === 'won') profile.meta.watch.cleared = true;
    profile.run = parsed;
  }
  return profile;
}

/** The profile with its run replaced; a finished prologue is remembered in the meta. */
export function withRun(profile: Profile, run: RunState | undefined): Profile {
  const next: Profile = { ...profile, meta: { ...profile.meta, watch: { ...profile.meta.watch } } };
  if (run) next.run = run;
  else delete next.run;
  if (run?.watch?.rescue) next.meta.watch.rescue = run.watch.rescue;
  if (run?.watch && run.status === 'won') next.meta.watch.cleared = true;
  return next;
}

/** A run that can still be continued. */
export function ongoingRun(profile: Profile): RunState | null {
  const run = profile.run;
  return run && run.status !== 'won' && run.status !== 'lost' ? run : null;
}

import { FACILITIES, villageProgress } from './village.ts';
import { pipForm, type PipForm } from './journey.ts';
import { parseRun, type RunState } from './run.ts';

/**
 * A save slot: one player's progress across runs plus at most one run in progress. Pure data; the
 * client picks where it is stored (browser storage or a file next to the desktop app).
 */
export const PROFILE_VERSION = 1;
export const SLOTS = 3;
/** Finished runs a slot remembers. */
export const HISTORY = 10;

export interface ProfileStats {
  runs: number;
  wins: number;
  waves: number;
  elites: number;
  bosses: number;
  /** Furthest act reached in any run. */
  bestAct: number;
}

/** A finished run, for the records. */
export interface RunRecord {
  builder: string;
  won: boolean;
  /** Act it ended in (one past the last act: the finale). */
  act: number;
  waves: number;
  difficulty: number;
  renown: number;
}

export interface ProfileMeta {
  /** Buildings completed, and the one-based index supplying the next journey (0: none). */
  village: number;
  facility: number;
  /** Unspent renown, the currency between runs. */
  renown: number;
  /** The prologue: cleared once, and who accompanies the next expedition. */
  watch: { cleared: boolean; rescue?: 'forge' | 'post'; pip?: PipForm };
  stats: ProfileStats;
  /** Builders bought on top of the pack's starters. */
  builders: string[];
  /** Talent levels by id. */
  talents: Record<string, number>;
  /** Newest first. */
  history: RunRecord[];
  /** Relics a finished run carried: the collection. */
  seenRelics: string[];
  /** Builders a run was won with. */
  wonWith: string[];
  achievements: string[];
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
  village: 0,
  facility: 0,
  renown: 0,
  watch: { cleared: false },
  stats: { runs: 0, wins: 0, waves: 0, elites: 0, bosses: 0, bestAct: 0 },
  builders: [],
  talents: {},
  history: [],
  seenRelics: [],
  wonWith: [],
  achievements: [],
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
/** Ids as stored: short strings, each once. */
const ids = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((s): s is string => typeof s === 'string' && s.length <= 40))].slice(0, 500) : []);

function record(v: unknown): RunRecord | null {
  if (!isObject(v) || typeof v.builder !== 'string') return null;
  return { builder: v.builder.slice(0, 40), won: v.won === true, act: count(v.act), waves: count(v.waves), difficulty: count(v.difficulty), renown: count(v.renown) };
}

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
  const talents = isObject(meta.talents) ? meta.talents : {};
  const village = Math.min(FACILITIES.length, Math.floor(count(meta.village)));
  const facility = Math.floor(count(meta.facility));
  const profile: Profile = {
    version: PROFILE_VERSION,
    name: typeof raw.name === 'string' ? raw.name.slice(0, 16) : '',
    created: count(raw.created),
    playtime: count(raw.playtime),
    meta: {
      village,
      facility: facility <= village ? facility : 0,
      renown: Math.floor(count(meta.renown)),
      watch: {
        cleared: watch.cleared === true,
        ...(typeof watch.pip === 'string' && pipForm(watch.pip) ? { pip: pipForm(watch.pip) } : {}),
        ...(watch.rescue === 'forge' || watch.rescue === 'post' ? { rescue: watch.rescue } : {}),
      },
      stats: Object.fromEntries(Object.keys(defaults.stats).map((k) => [k, count(stats[k])])) as unknown as ProfileStats,
      builders: ids(meta.builders),
      talents: Object.fromEntries(ids(Object.keys(talents)).map((k) => [k, Math.floor(count(talents[k]))])),
      history: (Array.isArray(meta.history) ? meta.history : []).flatMap((r) => record(r) ?? []).slice(0, HISTORY),
      seenRelics: ids(meta.seenRelics),
      wonWith: ids(meta.wonWith),
      achievements: ids(meta.achievements),
    },
  };
  if (raw.run === undefined || raw.run === null) return { profile, lostRun: false };
  const run = parseRun(JSON.stringify(raw.run));
  // A pre-journey slot can still contain the victorious watch and Pip's exact form.
  return { profile: run ? withRun(profile, run) : profile, lostRun: !run };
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
    return withRun(profile, parsed);
  }
  return profile;
}

/** The profile with its run replaced; a finished prologue is remembered in the meta. */
export function withRun(profile: Profile, run: RunState | undefined): Profile {
  const next: Profile = { ...profile, meta: { ...profile.meta, watch: { ...profile.meta.watch } } };
  next.meta.village = villageProgress(next.meta.village, run);
  if (run) next.run = run;
  else delete next.run;
  // An abandoned prologue replay must not replace a completed rescue.
  if (run?.watch?.rescue && (!next.meta.watch.cleared || run.status === 'won')) next.meta.watch.rescue = run.watch.rescue;
  if (run?.watch && run.status === 'won') {
    next.meta.watch.cleared = true;
    next.meta.watch.pip = pipForm(run.army.units.find(u => u.pip)?.def);
  }
  return next;
}

/** A run that can still be continued. */
export function ongoingRun(profile: Profile): RunState | null {
  const run = profile.run;
  return run && run.status !== 'won' && run.status !== 'lost' ? run : null;
}

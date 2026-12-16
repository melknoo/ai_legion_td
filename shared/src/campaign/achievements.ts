import { pack } from './pack.ts';
import type { Profile } from './profile.ts';
import type { RunState } from './run.ts';

/**
 * Achievements: earned once per slot, kept in the profile. `check` sees the profile after a
 * change and, when a run just ended, that run. The ids are what a store's achievement API gets
 * (client `platform.ts`), so never rename one that shipped.
 */
export interface AchievementDef {
  id: string;
  name: string;
  /** How to earn it, upper case. */
  text: string;
  check: (profile: Profile, run?: RunState) => boolean;
}

const won = (run?: RunState): run is RunState => run?.status === 'won' && !run.watch;

const ACHIEVEMENT_LIST: AchievementDef[] = [
  { id: 'last-watch', name: 'The Last Watch', text: 'HOLD THE VILLAGE GATE IN THE PROLOGUE', check: (p) => p.meta.watch.cleared },
  { id: 'border-fort', name: 'Border Fort', text: 'BEAT WARLORD IGNIS', check: (_p, run) => !run?.watch && (run?.stats.bosses ?? 0) >= 1 },
  { id: 'clean-sweep', name: 'Clean Sweep', text: 'WIN A RUN WITH FEWER THAN 10 LEAKS', check: (_p, run) => won(run) && run.stats.leaks < 10 },
  { id: 'elite-hunter', name: 'Elite Hunter', text: 'BEAT 3 ELITES IN ONE RUN', check: (_p, run) => !run?.watch && (run?.stats.elites ?? 0) >= 3 },
  { id: 'collector', name: 'Collector', text: 'END A RUN CARRYING 5 RELICS', check: (_p, run) => !run?.watch && (run?.relics.length ?? 0) >= 5 },
  { id: 'cursed-crown', name: 'Cursed Crown', text: 'WIN A RUN WHILE CURSED', check: (_p, run) => won(run) && run.curses.length > 0 },
  { id: 'full-house', name: 'Full House', text: 'END A RUN WITH A ROSTER OF 10', check: (_p, run) => !run?.watch && (run?.army.players[0]?.fighters.length ?? 0) >= 10 },
  { id: 'veteran', name: 'Veteran', text: 'FINISH 10 RUNS', check: (p) => p.meta.stats.runs >= 10 },
  { id: 'hundred-waves', name: 'A Hundred Waves', text: 'CLEAR 100 WAVES IN ALL', check: (p) => p.meta.stats.waves >= 100 },
];

const ACHIEVEMENTS: Record<string, AchievementDef> = Object.fromEntries(ACHIEVEMENT_LIST.map((a) => [a.id, a]));

export function allAchievements(): AchievementDef[] {
  return [...ACHIEVEMENT_LIST, ...(pack().achievements ?? [])];
}

export function achievementDef(id: string): AchievementDef | undefined {
  return Object.hasOwn(ACHIEVEMENTS, id) ? ACHIEVEMENTS[id] : pack().achievements?.find((a) => a.id === id);
}

/** Adds what the profile has newly earned (pass the run that just ended, if one did). */
export function award(profile: Profile, run?: RunState): { profile: Profile; earned: AchievementDef[] } {
  const earned = allAchievements().filter((a) => !profile.meta.achievements.includes(a.id) && a.check(profile, run));
  if (!earned.length) return { profile, earned };
  return { profile: { ...profile, meta: { ...profile.meta, achievements: [...profile.meta.achievements, ...earned.map((a) => a.id)] } }, earned };
}

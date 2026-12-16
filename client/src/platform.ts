/**
 * What the game tells the platform it runs on. Today nothing listens: the browser and the plain
 * desktop app keep achievements in the save slot only. A store build (Steam via steamworks.js in
 * the desktop shell) hooks in here, through a bridge function the preload script would add.
 */
import { desktop } from './desktop.ts';

export const platform = {
  /** An achievement was earned for the first time in a slot. `id` is the achievement's id (shared `achievements.ts`). */
  unlock(id: string): void {
    desktop?.unlockAchievement?.(id);
  },
};

import type { BossStage } from '../sim/game.ts';
import type { AchievementDef } from './achievements.ts';
import type { CurseDef } from './curses.ts';
import type { EventDef } from './events.ts';
import type { PackMeta } from './meta.ts';
import type { RelicDef } from './relics.ts';
import type { Mission } from './missions.ts';
import type { PackStory } from './story.ts';

/**
 * What a build of the campaign contains. This repo ships the demo pack (the prologue and act 1,
 * with the base relics, curses and events); the full game's pack lives outside it and is handed in
 * at start (client: `campaign/pack.ts`, tools: a dynamic import that falls back to the demo).
 */
export interface CampaignPack {
  id: 'demo' | 'full';
  /** Acts in a run; each ends with its boss wave. */
  acts: number;
  /**
   * A last battle after the final act's boss: that wave (1-based, the classic endless one) as a
   * single wave of `count` creeps. Without it the run ends with the last boss.
   */
  finale?: {
    wave: number;
    count: number;
    boss?: { name: string; hp: number; armor: number; damage: [number, number]; cooldownMs: number; stages: BossStage[] };
  };
  /** Added to the base relics, curses and events. */
  relics?: RelicDef[];
  curses?: CurseDef[];
  events?: EventDef[];
  /** The scenes after act 1. */
  story?: PackStory;
  missions?: Mission[];
  /** Added to the base achievements. */
  achievements?: AchievementDef[];
  /** What renown buys between runs. Without it every builder is open and there are no talents. */
  meta?: PackMeta;
  /** Full pack only: a string the demo build is searched for, so paid content can't slip into it. */
  mark?: string;
}

export const DEMO_PACK: CampaignPack = { id: 'demo', acts: 1 };

let current: CampaignPack = DEMO_PACK;

export function pack(): CampaignPack {
  return current;
}

/** Call once at start, before any run is created or loaded. */
export function usePack(p: CampaignPack): void {
  current = p;
}

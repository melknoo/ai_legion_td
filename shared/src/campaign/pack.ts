/**
 * What a build of the campaign contains. This repo ships the demo pack (the prologue and act 1);
 * the full game's pack lives outside it and is handed in at start (client: `campaign/pack.ts`,
 * tools: a dynamic import that falls back to the demo).
 */
export interface CampaignPack {
  id: 'demo' | 'full';
  /** Acts in a run; each ends with its boss wave. */
  acts: number;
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

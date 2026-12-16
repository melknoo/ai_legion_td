import type { CampaignPack } from '@legion/shared';

/**
 * Stands in for the full game's content pack in builds without it (the public demo). The real pack
 * lives outside this repo in `full/index.ts`; `vite.config.ts` points `@legion/full` at it.
 */
export const FULL_PACK: CampaignPack | null = null;

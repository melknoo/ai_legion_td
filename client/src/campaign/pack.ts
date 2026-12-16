import { usePack } from '@legion/shared';
import { FULL_PACK } from '@legion/full';

/** True in builds that carry the full campaign; the demo ends after act 1. */
export const FULL = FULL_PACK !== null;

if (FULL_PACK) usePack(FULL_PACK);

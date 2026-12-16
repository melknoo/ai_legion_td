import { usePack } from '@legion/shared';
import { FULL_PACK } from '@legion/full';

/** True in builds that carry the full campaign; the demo ends after act 1. */
export const FULL = FULL_PACK !== null;

if (FULL_PACK) usePack(FULL_PACK);
// Dev aid: `?acts=3` plays that many acts and a finale with the base content, to try the act flow without the full pack.
else if (import.meta.env.DEV) {
  const acts = Number(new URLSearchParams(location.search).get('acts'));
  if (acts > 1) usePack({ id: 'full', acts, finale: { wave: 31, count: 12 } });
}

import { usePack } from '@legion/shared';
import { FULL_PACK } from '@legion/full';
import { DESKTOP } from '../desktop.ts';

/**
 * The full campaign runs in the desktop app and on a dev server only. A web build never gets the
 * pack in the first place (`vite.config.ts` refuses it); should one slip through anyway, it still
 * plays as the demo.
 */
const pack = DESKTOP || import.meta.env.DEV ? FULL_PACK : null;

/** True in builds that play the full campaign; the demo ends after act 1. */
export const FULL = pack !== null;

if (pack) usePack(pack);
// Dev aid: `?acts=3` plays that many acts and a finale with the base content, to try the act flow without the full pack.
else if (import.meta.env.DEV) {
  const acts = Number(new URLSearchParams(location.search).get('acts'));
  if (acts > 1) usePack({ id: 'full', acts, finale: { wave: 31, count: 12 } });
}

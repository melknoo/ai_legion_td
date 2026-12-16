import { FULL } from './campaign/pack.ts';
import { DESKTOP, desktop } from './desktop.ts';
import { OFFICIAL_SERVER } from './net/server.ts';

/** Where players report bugs and ideas: the Legion Pixel Discord server (an invite that never expires). */
export const FEEDBACK_URL = 'https://discord.gg/UXxjjqBTjC';

/** Where the demo points for the full game: the itch.io page until there is a store page. */
export const STORE_URL = 'https://melleeee.itch.io/legion-pixel';

/** Imprint and privacy notice: a static page next to the game (the desktop app opens the hosted one). */
export const LEGAL_URL = DESKTOP ? `${OFFICIAL_SERVER}/legal.html` : '/legal.html';

/** Full builds say so in the corner of the title: a full game where the demo belongs is seen at once. */
export const VERSION = `V${desktop?.version ?? __APP_VERSION__}${FULL ? ' FULL' : ''}`;

/** Opens a page outside the game (a new tab; the desktop app hands it to the system browser). */
export function openLink(url: string): void {
  window.open(url, '_blank', 'noopener');
}

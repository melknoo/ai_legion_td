/**
 * Desktop app (Electron, `desktop/`): the client is built with `vite build --mode desktop` (the
 * demo) or `--mode desktop-full` (the full game, see `vite.config.ts`) and
 * served from `app://legion/`. The preload script hands over a small bridge as `window.legionDesktop`.
 */
export const DESKTOP = import.meta.env.MODE === 'desktop' || import.meta.env.MODE === 'desktop-full';

interface DesktopBridge {
  /** `--server=URL` from the command line; overrides the address chosen in the options. */
  serverOverride: string | null;
  version: string;
  /** Window state, kept current by the main process (F11 / Alt+Enter toggle it too). */
  isFullscreen(): boolean;
  setFullscreen(on: boolean): void;
  /** Closes the app (missing in shells older than the title's QUIT). */
  quit?(): void;
  /** Store builds only: reports an achievement to the store. */
  unlockAchievement?(id: string): void;
  /** Campaign save files, one per slot (1-based). Missing in shells older than the slots. */
  saves?: {
    /** Every slot's file text, null where there is none. Answers at once (read at start only). */
    readAll(): (string | null)[];
    write(slot: number, json: string): void;
    remove(slot: number): void;
  };
}

export const desktop: DesktopBridge | null = DESKTOP ? ((window as { legionDesktop?: DesktopBridge }).legionDesktop ?? null) : null;

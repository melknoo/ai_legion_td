/** Player settings, kept per browser. */
export interface Settings {
  sound: boolean;
  /** Effects volume 0..1. */
  volume: number;
  /** Music volume 0..1 (0 = none). */
  music: number;
  shake: boolean;
  /** Desktop app: game server address; empty = the official one (`net/server.ts`). */
  server: string;
}

const KEY = 'legion.settings';
const DEFAULTS: Settings = { sound: true, volume: 0.6, music: 0.5, shake: true, server: '' };

let current: Settings | null = null;

export function settings(): Settings {
  if (!current) {
    try {
      current = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
    } catch {
      current = { ...DEFAULTS };
    }
  }
  return current!;
}

export function updateSettings(change: Partial<Settings>): void {
  current = { ...settings(), ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // Storage may be unavailable (private mode); the choice then lasts for this page only.
  }
}

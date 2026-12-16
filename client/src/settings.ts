/** Player settings, kept per browser. */
export interface Settings {
  sound: boolean;
  /** Effects volume 0..1. */
  volume: number;
  /** Music volume 0..1 (0 = none). */
  music: number;
  /** How fast solo and campaign games run: 1, 2 or 3 times. Online games follow the server. */
  speed: number;
  shake: boolean;
  /** Desktop app: game server address; empty = the official one (`net/server.ts`). */
  server: string;
}

const KEY = 'legion.settings';
const DEFAULTS: Settings = { sound: true, volume: 0.6, music: 0.5, speed: 1, shake: true, server: '' };
export const SPEEDS = [1, 2, 3] as const;

/** The stored speed, or normal speed for anything else found there. */
export function gameSpeed(): number {
  const speed = settings().speed;
  return (SPEEDS as readonly number[]).includes(speed) ? speed : 1;
}

/** Steps to the next speed (after the fastest: back to normal) and returns it. */
export function cycleSpeed(step = 1): number {
  const i = (SPEEDS as readonly number[]).indexOf(gameSpeed());
  const speed = SPEEDS[(i + step + SPEEDS.length) % SPEEDS.length]!;
  updateSettings({ speed });
  return speed;
}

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

import {
  SLOTS,
  award,
  legacyProfile,
  newProfile,
  parseProfile,
  settleRun,
  withRun,
  type AchievementDef,
  type Profile,
  type RunRecord,
  type RunState,
} from '@legion/shared';
import { desktop } from '../desktop.ts';
import { platform } from '../platform.ts';

/**
 * Campaign saves: three profile slots, each with its progress and at most one run in progress.
 * The browser keeps them in localStorage; the desktop app in files next to its settings
 * (`saves/slot-N.json` in the user data folder, which a store's cloud sync can pick up).
 * Everything is written at once on every change, so a reload resumes at the node's start.
 */
interface Backend {
  read(slot: number): string | null;
  write(slot: number, json: string): void;
  remove(slot: number): void;
}

const slotKey = (slot: number) => `legion.campaign.slot.${slot}`;
/** Slot opened last; the slot screen points at it. */
const LAST = 'legion.campaign.lastSlot';
/** The single autosave of builds before the slots. */
const LEGACY_RUN = 'legion.campaign.run';
const LEGACY_CLEARED = 'legion.campaign.watch.cleared';

const local = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Storage full or blocked: the game goes on, it just won't survive a reload.
    }
  },
  remove(key: string): void {
    try {
      localStorage.removeItem(key);
    } catch {
      // Nothing to do.
    }
  },
};

const browserBackend: Backend = {
  read: (slot) => local.get(slotKey(slot)),
  write: (slot, json) => local.set(slotKey(slot), json),
  remove: (slot) => local.remove(slotKey(slot)),
};

/** Files are read once at start (the bridge answers synchronously); writes go out as they happen. */
function fileBackend(saves: NonNullable<NonNullable<typeof desktop>['saves']>): Backend {
  const cache = new Map<number, string | null>();
  saves.readAll().forEach((text, i) => cache.set(i + 1, typeof text === 'string' ? text : null));
  return {
    read: (slot) => cache.get(slot) ?? null,
    write: (slot, json) => {
      cache.set(slot, json);
      saves.write(slot, json);
    },
    remove: (slot) => {
      cache.set(slot, null);
      saves.remove(slot);
    },
  };
}

let backend: Backend | null = null;

function store(): Backend {
  if (!backend) {
    backend = desktop?.saves ? fileBackend(desktop.saves) : browserBackend;
    migrateLegacy(backend);
  }
  return backend;
}

/** Moves the old single autosave into slot 1 (only when no slot exists yet and it can be read). */
function migrateLegacy(b: Backend): void {
  const run = local.get(LEGACY_RUN);
  const cleared = local.get(LEGACY_CLEARED) === '1';
  if (run === null && !cleared) return;
  for (let slot = 1; slot <= SLOTS; slot++) if (b.read(slot) !== null) return;
  const profile = legacyProfile(run, cleared, Date.now());
  if (!profile) return;
  b.write(1, JSON.stringify(profile));
  local.remove(LEGACY_RUN);
  local.remove(LEGACY_CLEARED);
}

export type SlotRead =
  | { state: 'empty' }
  /** Unreadable: shown as damaged, never opened or overwritten; the player may delete it. */
  | { state: 'damaged' }
  | { state: 'ok'; profile: Profile; lostRun: boolean };

export function readSlot(slot: number): SlotRead {
  const raw = store().read(slot);
  if (raw === null) return { state: 'empty' };
  const read = parseProfile(raw);
  return read.profile ? { state: 'ok', profile: read.profile, lostRun: read.lostRun } : { state: 'damaged' };
}

export function readSlots(): SlotRead[] {
  return Array.from({ length: SLOTS }, (_, i) => readSlot(i + 1));
}

export function lastSlot(): number {
  const n = Number(local.get(LAST));
  return n >= 1 && n <= SLOTS ? n : 1;
}

let active: { slot: number; profile: Profile; since: number } | null = null;

/** Longest stretch between two saves that counts as played (an open pause menu isn't play). */
const MAX_PLAY_GAP_S = 300;

/** Opens a slot for play, creating its profile when empty. Null for a damaged slot. */
export function openSlot(slot: number): Profile | null {
  if (!Number.isInteger(slot) || slot < 1 || slot > SLOTS) return null;
  const read = readSlot(slot);
  if (read.state === 'damaged') return null;
  const profile = read.state === 'ok' ? read.profile : newProfile('', Date.now());
  active = { slot, profile, since: Date.now() };
  local.set(LAST, String(slot));
  if (read.state === 'empty') write();
  return profile;
}

/** Achievements earned since the scene last asked (shown as toasts). */
let earned: AchievementDef[] = [];

function announce(list: AchievementDef[]): void {
  for (const a of list) platform.unlock(a.id);
  earned.push(...list);
}

/** Achievements earned since the last call. */
export function takeEarned(): AchievementDef[] {
  const out = earned;
  earned = [];
  return out;
}

function write(): void {
  if (!active) return;
  // Whatever changed may have earned something (the prologue cleared, a talent learned).
  const awarded = award(active.profile);
  active.profile = awarded.profile;
  announce(awarded.earned);
  const now = Date.now();
  active.profile = { ...active.profile, playtime: active.profile.playtime + Math.min(MAX_PLAY_GAP_S, Math.max(0, Math.round((now - active.since) / 1000))) };
  active.since = now;
  store().write(active.slot, JSON.stringify(active.profile));
}

/** The open slot's profile (null before a slot was opened). */
export function profile(): Profile | null {
  return active?.profile ?? null;
}

export function activeSlot(): number | null {
  return active?.slot ?? null;
}

let settled: RunRecord | null = null;

/**
 * Stores the run in the open slot. Without one (a dev start), the slot used last is opened.
 * A run that just ended is booked at once (renown, records) and leaves the slot, so closing the
 * game on the result screen loses nothing; saving the same ended run again changes nothing.
 */
export function saveRun(run: RunState): void {
  if (!active && !openSlot(lastSlot())) return;
  const over = !run.watch && (run.status === 'won' || run.status === 'lost');
  if (over) {
    if (!active!.profile.run) return;
    const result = settleRun(active!.profile, run);
    if (result) {
      active!.profile = result.profile;
      settled = result.record;
      announce(result.earned);
      return write();
    }
  }
  active!.profile = withRun(active!.profile, run);
  write();
}

/** What the run that ended last in this session was booked as (for its result screen). */
export function lastSettlement(): RunRecord | null {
  return settled;
}

/** Changes the open slot's profile (a talent bought, a builder unlocked) and saves it. Returns whether anything changed. */
export function updateProfile(change: (profile: Profile) => Profile): boolean {
  if (!active) return false;
  const next = change(active.profile);
  if (next === active.profile) return false;
  active.profile = next;
  write();
  return true;
}

/** The run is over or abandoned: nothing left to continue. */
export function clearRun(): void {
  if (!active) return;
  active.profile = withRun(active.profile, undefined);
  write();
}

export function deleteSlot(slot: number): void {
  if (!Number.isInteger(slot) || slot < 1 || slot > SLOTS) return;
  store().remove(slot);
  if (active?.slot === slot) active = null;
}

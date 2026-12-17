import {
  Game,
  PROPHET,
  Rng,
  TICK_MS,
  botCommands,
  modeIsProphet,
  modeLocksBuilder,
  rollableBuilders,
  type CampaignConfig,
  type Command,
  type CommandResult,
  type GameData,
  type GameEvent,
  type ModeId,
  type PlayerCommand,
  type TeamId,
} from '@legion/shared';
import type { Session } from './Session.ts';

export interface SoloConfig {
  builder: string;
  /** Players per team; bots fill every seat but the local player's. */
  teamSize: number;
  mode: ModeId;
  /** Builder of the first foe bot (showcase duels); random otherwise. */
  foe?: string;
}

export interface LocalOptions {
  seed?: number;
  /** A bot plays the local seat too (showcase clips). */
  autopilot?: boolean;
  /** Campaign node: the local player alone against the waves (config.builder; teamSize, mode and foe unused). */
  campaign?: CampaignConfig;
}

/**
 * Longest stretch of real time one update catches up on. The game keeps running in the background
 * (BattleScene pumps it while the tab is hidden, where timers fire rarely); a laptop waking from sleep
 * shouldn't simulate hours at once.
 */
export const MAX_CATCHUP_MS = 120_000;

/** Runs the simulation in the browser: the local player plus bot allies and opponents. */
export class LocalSession implements Session {
  readonly game: Game;
  readonly localPlayer = 0;
  readonly online = false;
  private acc = 0;
  private readonly prev = new Map<number, { x: number; y: number; area: number }>();
  /** First seat a bot plays: 0 when the local seat runs on autopilot. */
  private readonly firstBot: number;

  constructor(data: GameData, config: SoloConfig, { seed = Date.now() % 100000, autopilot = false, campaign }: LocalOptions = {}) {
    this.firstBot = autopilot ? 0 : 1;
    if (campaign) {
      this.game = new Game({ seed, data, players: [{ id: 'you', name: 'You', team: 0, builder: config.builder }], campaign });
      return;
    }
    // A seeded game rolls its builders from the seed as well, so it replays exactly.
    const rng = new Rng(seed);
    const ids = rollableBuilders(data);
    const random = () => (modeIsProphet(config.mode) ? PROPHET : rng.pick(ids)!);
    const seat = (name: string, team: TeamId, builder = random()) => ({ id: name.toLowerCase(), name, team, builder });
    this.game = new Game({
      seed,
      data,
      players: [
        seat('You', 0, modeLocksBuilder(config.mode) ? random() : config.builder),
        ...Array.from({ length: config.teamSize - 1 }, (_, i) => seat(`Ally ${i + 1}`, 0)),
        ...Array.from({ length: config.teamSize }, (_, i) => seat(`Bot ${i + 1}`, 1, i === 0 && config.foe ? config.foe : random())),
      ],
      prophetShuffle: config.mode === 'aps',
    });
  }

  update(deltaMs: number): GameEvent[] {
    this.acc += Math.min(deltaMs, MAX_CATCHUP_MS);
    const events: GameEvent[] = [];
    while (this.acc >= TICK_MS) {
      this.acc -= TICK_MS;
      events.push(...this.step());
    }
    return events;
  }

  /** Plays ahead without rendering until the build phase of `wave` (or the end of the game). */
  skipToWave(wave: number): void {
    const g = this.game;
    for (let i = 0; i < 400_000 && g.phase !== 'over' && !(g.wave >= wave && g.phase === 'build' && !g.arenaNext); i++) this.step();
  }

  private step(): GameEvent[] {
    for (let p = this.firstBot; p < this.game.players.length; p++) {
      const commands = botCommands(this.game, p);
      const acted = commands.map(cmd => this.game.apply(cmd)).some(result => result.ok);
      if (this.game.campaign?.manual && this.game.phase === 'build' && !acted) this.game.endBuildPhase();
    }
    this.prev.clear();
    for (const u of this.game.units.values()) this.prev.set(u.id, { x: u.x, y: u.y, area: u.area });
    return this.game.tick();
  }

  /** Position between the last two ticks, for smooth rendering. */
  interpolated(unitId: number): { x: number; y: number } | null {
    const u = this.game.units.get(unitId);
    if (!u) return null;
    const p = this.prev.get(unitId);
    if (!p || p.area !== u.area) return { x: u.x, y: u.y };
    const a = this.acc / TICK_MS;
    return { x: p.x + (u.x - p.x) * a, y: p.y + (u.y - p.y) * a };
  }

  send(cmd: PlayerCommand): CommandResult {
    return this.game.apply({ ...cmd, player: this.localPlayer } as Command);
  }

  /** The only human here: ready starts the wave (bots are always ready). */
  setReady(ready: boolean): CommandResult {
    return ready ? this.game.endBuildPhase() : { ok: true };
  }

  readyState(): null {
    return null;
  }
}

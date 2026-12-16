import Phaser from 'phaser';
import { DRAFT_SIZE, LEGION_DATA, MODES, MODE_IDS, PROPHET, ROOM_TITLE_CHARS, ROOM_TITLE_MAX, modeIsProphet, modeLocksBuilder, rollBuilders, rollableBuilders, roomTitle, type ModeId, type RoomListing } from '@legion/shared';
import { builderPortrait, TITLE_PARADE, UNIT_SPRITES, spriteKey } from '../assets/manifest.ts';
import { VIEW_H, VIEW_W, layoutCamera } from '../layout.ts';
import { FEEDBACK_URL, LEGAL_URL, VERSION, openLink } from '../links.ts';
import { DESKTOP, desktop } from '../desktop.ts';
import { OFFICIAL_SERVER, fetchRooms, normalizeServer, serverUrl } from '../net/server.ts';
import { settings, updateSettings } from '../settings.ts';
import type { SoloConfig } from '../session/LocalSession.ts';
import { ff6Window } from '../ui/ff6Window.ts';
import { facesetKey } from '../ui/Hud.ts';
import { TextInput } from '../ui/TextInput.ts';
import { howToPlay } from '../ui/howToPlay.ts';
import { music } from '../audio/music.ts';
import { padContext } from '../ui/gamepad.ts';
import { OPTION_ITEMS, clickStep } from '../ui/options.ts';
import { onKey } from '../ui/keys.ts';
import { TOUCH } from '../ui/touch.ts';
import { FONT } from './BootScene.ts';

type Panel = 'main' | 'solo' | 'create' | 'title' | 'join' | 'code' | 'name' | 'options' | 'server' | 'credits';

/** Shown under CREDITS. Lines of at most 56 characters. */
const CREDITS = [
  'LEGION PIXEL',
  'AN INDEPENDENT GAME, INSPIRED BY THE LANE DEFENSE',
  'CUSTOM MAPS OF CLASSIC STRATEGY GAMES.',
  '',
  'ART, SOUND AND MUSIC: NINJA ADVENTURE ASSET PACK',
  'BY PIXEL-BOY AND AAA (CC0)',
  '',
  'BUILT WITH PHASER, COLYSEUS AND ELECTRON',
  'CODE AND TEXT WRITTEN WITH THE HELP OF AI TOOLS',
  'THANK YOU FOR PLAYING!',
];

interface MenuItem {
  label: () => string;
  action?: () => void;
  /** Option items cycle with left/right. */
  change?: (step: number) => void;
}

/** Night-sky gradient behind the menus (the lobby can be opened without the title first). */
export function addSky(scene: Phaser.Scene): void {
  if (!scene.textures.exists('title-sky')) {
    const tex = scene.textures.createCanvas('title-sky', VIEW_W, VIEW_H)!;
    const ctx = tex.getContext();
    const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    g.addColorStop(0, '#06061c');
    g.addColorStop(0.6, '#1c1c58');
    g.addColorStop(1, '#3a2a6a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    tex.refresh();
  }
  scene.add.image(0, 0, 'title-sky').setOrigin(0, 0);
}

const NAME_KEY = 'legion.name';
/** Public games the join list shows at once. */
const LIST_ROWS = 6;
const LIST_REFRESH_MS = 3000;
const BUILDERS = Object.keys(LEGION_DATA.builders);

/** FF6-style title screen and main menu: solo setup, create/join online games, player name. */
export class TitleScene extends Phaser.Scene {
  private panel: Panel = 'main';
  private items: MenuItem[] = [];
  private index = 0;
  private layer!: Phaser.GameObjects.Container;
  private lines: Phaser.GameObjects.BitmapText[] = [];
  private hand!: Phaser.GameObjects.Image;
  private name = 'PLAYER';
  private solo: SoloConfig = { builder: BUILDERS[0]!, teamSize: 1, mode: 'ap' };
  private draft: string[] = [];
  private input_: TextInput | null = null;
  /** Closes the open How to Play window; the menu ignores its keys meanwhile. */
  private closeHelp: (() => void) | null = null;
  /** Hover only selects after the mouse moved; new panels appear under a resting pointer. */
  private mouseMoved = false;
  /** Solo panel: builder portrait and mode hint, refreshed every frame. */
  private preview: { hint: Phaser.GameObjects.BitmapText; portrait: Phaser.GameObjects.Image } | null = null;
  /** Panel status line, refreshed every frame. */
  private note: { text: Phaser.GameObjects.BitmapText; get: () => string } | null = null;
  /** Create panel: keep the new room out of the public list. */
  private hidden = false;
  /** Create panel: game name; empty means the host's default. */
  private gameTitle = '';
  /** Join panel: the last public game list (null while loading), polled while the panel is open. */
  private rooms: RoomListing[] | null = null;
  private roomsError = false;
  private poll: Phaser.Time.TimerEvent | null = null;

  constructor() {
    super('title');
  }

  create(): void {
    layoutCamera(this);
    music(this, 'title');
    padContext('menu');
    this.name = readName();
    this.drawBackground();
    this.drawLogo();
    this.drawCorners();
    this.hand = this.add.image(0, 0, 'icon-hand').setOrigin(1, 0.5).setDepth(10);
    this.tweens.add({ targets: this.hand, x: '-=2', duration: 300, yoyo: true, repeat: -1 });

    const kb = this.input.keyboard!;
    this.closeHelp = null;
    const key = (event: string, fn: () => void) => onKey(kb, event, () => !this.closeHelp && fn());
    key('keydown-UP', () => this.move(-1));
    key('keydown-DOWN', () => this.move(1));
    key('keydown-LEFT', () => this.items[this.index]?.change?.(-1));
    key('keydown-RIGHT', () => this.items[this.index]?.change?.(1));
    key('keydown-ENTER', () => !this.input_ && this.items[this.index]?.action?.());
    key('keydown-SPACE', () => !this.input_ && this.items[this.index]?.action?.());
    key('keydown-ESC', () => {
      if (this.panel === 'code') this.openList();
      else if (this.panel === 'title') this.show('create');
      else if (this.panel === 'server') this.show('options');
      else if (this.panel !== 'main') this.show('main');
    });
    this.input.on('pointermove', () => (this.mouseMoved = true));
    this.show('main');
  }

  override update(): void {
    this.lines.forEach((t, i) => t.setText(this.items[i]!.label()));
    const sel = this.lines[this.index];
    if (sel) this.hand.setPosition(sel.x - 3, sel.y + 4);
    if (this.preview) {
      const random = this.solo.mode === 'ar';
      this.preview.hint.setText(MODES[this.solo.mode].hint);
      this.preview.portrait.setVisible(!random);
      if (!random) this.preview.portrait.setTexture(facesetKey(builderPortrait(LEGION_DATA.builders[this.soloBuilder()]!)));
    }
    this.note?.text.setText(this.note.get());
  }

  // ---- panels ----------------------------------------------------------------

  private show(panel: Panel): void {
    this.panel = panel;
    this.layer?.destroy();
    this.input_?.destroy();
    this.input_ = null;
    this.preview = null;
    this.note = null;
    if (panel !== 'join') {
      this.poll?.remove();
      this.poll = null;
    }
    this.mouseMoved = false;
    this.layer = this.add.container(0, 0);
    this.index = 0;
    const back = { label: () => 'BACK', action: () => this.show('main') };

    if (panel === 'main') {
      this.items = [
        { label: () => 'SOLO GAME', action: () => this.show('solo') },
        { label: () => 'CAMPAIGN', action: () => this.scene.start('campaign') },
        { label: () => 'CREATE ONLINE GAME', action: () => this.show('create') },
        { label: () => 'JOIN ONLINE GAME', action: () => this.openList() },
        { label: () => 'HOW TO PLAY', action: () => this.openHelp() },
        { label: () => `NAME: ${this.name}`, action: () => this.show('name') },
        { label: () => 'OPTIONS', action: () => this.show('options') },
        { label: () => 'CREDITS', action: () => this.show('credits') },
        // The desktop app has no window menu; the browser has its own way out.
        ...(desktop?.quit ? [{ label: () => 'QUIT', action: () => desktop!.quit!() }] : []),
      ];
      const h = 10 + this.items.length * 14;
      this.window(150, 252 - h, 180, h);
    } else if (panel === 'credits') {
      this.items = [back];
      const top = CREDITS.length * 11 + 6;
      this.window(8, 112, 464, top + 28, top);
      this.layer.add(this.add.bitmapText(240, 120, FONT, CREDITS.join('\n')).setOrigin(0.5, 0).setCenterAlign().setLineSpacing(3).setTint(0xe8e8f0));
    } else if (panel === 'solo') {
      this.items = [
        { label: () => `MODE      < ${MODES[this.solo.mode].name} >`, change: (s) => this.cycleMode(s), action: () => this.cycleMode(1) },
        { label: () => `BUILDER   < ${this.builderLabel()} >`, change: (s) => this.cycleBuilder(s), action: () => this.cycleBuilder(1) },
        { label: () => `TEAM SIZE < ${this.solo.teamSize}V${this.solo.teamSize} >`, change: (s) => this.cycleTeam(s), action: () => this.cycleTeam(1) },
        { label: () => 'START GAME', action: () => this.startSolo() },
        back,
      ];
      this.window(84, 150, 312, 92);
      this.preview = {
        hint: this.add.bitmapText(96, 226, FONT, '').setTint(0xc0c8f0),
        portrait: this.add.image(342, 160, '__DEFAULT').setOrigin(0, 0),
      };
      this.layer.add([this.preview.hint, this.preview.portrait]);
    } else if (panel === 'create') {
      const toggle = () => (this.hidden = !this.hidden);
      this.items = [
        { label: () => `NAME: ${roomTitle(this.gameTitle, this.name)}`, action: () => this.show('title') },
        { label: () => `VISIBILITY < ${this.hidden ? 'PRIVATE' : 'PUBLIC'} >`, change: toggle, action: toggle },
        { label: () => 'CREATE', action: () => this.scene.start('lobby', { create: true, name: this.name, private: this.hidden, title: this.gameTitle }) },
        back,
      ];
      this.window(120, 146, 240, 66);
      this.note = {
        text: this.add.bitmapText(240, 218, FONT, '').setOrigin(0.5, 0).setTint(0xc0c8f0),
        get: () => (this.hidden ? 'JOIN BY ROOM CODE OR LINK ONLY' : 'LISTED FOR EVERYONE TO JOIN'),
      };
      this.layer.add(this.note.text);
    } else if (panel === 'join') {
      const rows = (this.rooms ?? []).slice(0, LIST_ROWS).map((r) => ({ label: () => roomLabel(r), action: () => this.join(r.id) }));
      this.items = [...rows, { label: () => 'ENTER ROOM CODE', action: () => this.show('code') }, back];
      // Header line, plus a status line in place of the rows while the list is empty.
      const top = rows.length ? 14 : 28;
      this.window(80, 116, 320, 16 + top + this.items.length * 14, top);
      this.layer.add(this.add.bitmapText(102, 124, FONT, `${'GAME'.padEnd(ROOM_TITLE_MAX + 1)}${'MODE'.padEnd(13)}SLOTS`).setTint(0xc0c8f0));
      this.note = {
        text: this.add.bitmapText(240, 138, FONT, '').setOrigin(0.5, 0).setTint(0xc0c8f0),
        get: () => (this.roomsError ? 'CANNOT REACH THE SERVER' : !this.rooms ? 'LOADING...' : this.rooms.length ? '' : 'NO OPEN GAMES RIGHT NOW'),
      };
      this.layer.add(this.note.text);
    } else if (panel === 'options') {
      this.items = [
        ...OPTION_ITEMS.map((o) => ({ label: o.label, change: o.change, action: () => o.change(1) })),
        // Desktop app: which game server online games use (the browser always uses its own origin).
        ...(DESKTOP ? [{ label: () => `SERVER: ${serverLabel()}`, action: () => this.show('server') }] : []),
        back,
      ];
      const h = 14 + this.items.length * 14;
      this.window(DESKTOP ? 120 : 132, 234 - h, DESKTOP ? 240 : 216, h);
    } else if (panel === 'server') {
      const submit = (v: string) => this.saveServer(v);
      this.input_ = new TextInput(this, 110, 160, 260, {
        maxLength: 60,
        allowed: /[a-z0-9.:/_-]/,
        initial: settings().server,
        clean: (raw) => raw.trim().toLowerCase(),
        onEnter: submit,
      }).setActive(true);
      this.items = [
        { label: () => 'OK', action: () => submit(this.input_!.value) },
        { label: () => 'USE OFFICIAL SERVER', action: () => submit('') },
        { label: () => 'BACK', action: () => this.show('options') },
      ];
      this.window(100, 140, 280, 104, 34);
      this.layer.add(this.add.bitmapText(240, 146, FONT, 'SERVER ADDRESS (EMPTY = OFFICIAL)').setOrigin(0.5, 0).setTint(0xc0c8f0));
      this.note = {
        text: this.add.bitmapText(240, 228, FONT, '').setOrigin(0.5, 0).setTint(0xc0c8f0),
        get: () => (desktop?.serverOverride ? 'SET BY --SERVER, THAT ONE WINS' : TOUCH ? '' : 'E.G. 192.168.1.5:2567 (CTRL+V)'),
      };
      this.layer.add(this.note.text);
    } else {
      const join = panel === 'code';
      const title = panel === 'title';
      const submit = (v: string) => (join ? this.join(v) : title ? this.saveTitle(v) : this.saveName(v));
      this.input_ = new TextInput(this, 160, 178, 160, {
        maxLength: join || title ? 16 : 10,
        allowed: join ? /[A-Za-z0-9_-]/ : title ? ROOM_TITLE_CHARS : /[A-Z0-9 ]/,
        upperCase: !join,
        initial: join ? '' : title ? roomTitle(this.gameTitle, this.name) : this.name,
        onEnter: submit,
      }).setActive(true);
      this.items = [
        { label: () => (join ? 'JOIN' : 'OK'), action: () => submit(this.input_!.value) },
        join ? { label: () => 'BACK', action: () => this.openList() } : title ? { label: () => 'BACK', action: () => this.show('create') } : back,
      ];
      this.window(150, 158, 180, 74, 34);
      const caption = join ? (TOUCH ? 'ROOM CODE OR LINK' : 'ROOM CODE OR LINK (CTRL+V)') : title ? 'GAME NAME' : 'YOUR NAME';
      this.layer.add(this.add.bitmapText(240, 164, FONT, caption).setOrigin(0.5, 0).setTint(0xc0c8f0));
    }
  }

  /** Menu window with one line per item; `top` leaves room above the items. */
  private openHelp(): void {
    if (this.closeHelp) return;
    // Closed in a later frame, so the Esc or click that closes it doesn't also reach the menu.
    const close = howToPlay(this, () => {
      close();
      this.time.delayedCall(0, () => (this.closeHelp = null));
    });
    this.closeHelp = close;
  }

  private window(x: number, y: number, w: number, h: number, top = 0): void {
    this.layer.add(ff6Window(this, x, y, w, h));
    this.lines = this.items.map((item, i) => {
      const t = this.add.bitmapText(x + 22, y + 8 + top + i * 14, FONT, item.label());
      const zone = this.add.zone(x + 4, y + 5 + top + i * 14, w - 8, 14).setOrigin(0, 0).setInteractive({ useHandCursor: true });
      zone.on('pointermove', () => this.mouseMoved && (this.index = i));
      zone.on('pointerdown', (p: Phaser.Input.Pointer) => {
        this.index = i;
        // Clicking left or right of an option's arrows steps it back/forward.
        if (item.change) item.change(clickStep(t.text, t.x, p.worldX));
        else item.action?.();
      });
      this.layer.add([t, zone]);
      return t;
    });
  }

  private move(step: number): void {
    this.index = (this.index + step + this.items.length) % this.items.length;
  }

  // ---- solo setup -------------------------------------------------------------

  private cycleMode(step: number): void {
    const i = MODE_IDS.indexOf(this.solo.mode);
    this.solo.mode = MODE_IDS[(i + step + MODE_IDS.length) % MODE_IDS.length] as ModeId;
    if (this.solo.mode === 'sd') {
      this.draft = rollBuilders(rollableBuilders(LEGION_DATA), DRAFT_SIZE, Math.random);
      this.solo.builder = this.draft[0]!;
    }
  }

  private cycleBuilder(step: number): void {
    if (modeLocksBuilder(this.solo.mode)) return;
    const pool = this.solo.mode === 'sd' ? this.draft : BUILDERS;
    const i = pool.indexOf(this.solo.builder);
    this.solo.builder = pool[(i + step + pool.length) % pool.length]!;
  }

  private cycleTeam(step: number): void {
    this.solo.teamSize = ((this.solo.teamSize - 1 + step + 4) % 4) + 1;
  }

  private builderLabel(): string {
    return this.solo.mode === 'ar' ? 'RANDOM' : LEGION_DATA.builders[this.soloBuilder()]!.name.toUpperCase();
  }

  /** The builder the solo game will use (All Prophet overrides the pick). */
  private soloBuilder(): string {
    return modeIsProphet(this.solo.mode) ? PROPHET : this.solo.builder;
  }

  private startSolo(): void {
    this.scene.start('battle', { solo: { ...this.solo } });
  }

  // ---- online -------------------------------------------------------------------

  /** Join panel: shows the public game list and keeps it fresh while open. */
  private openList(): void {
    this.rooms = null;
    this.roomsError = false;
    this.show('join');
    void this.loadRooms();
    this.poll ??= this.time.addEvent({ delay: LIST_REFRESH_MS, loop: true, callback: () => void this.loadRooms() });
  }

  private async loadRooms(): Promise<void> {
    let rooms: RoomListing[] | null = null;
    try {
      rooms = await fetchRooms();
    } catch {
      // Shown as a status line; the next poll tries again.
    }
    if (this.panel !== 'join') return;
    const list = rooms ?? [];
    const changed = this.roomsError !== !rooms || JSON.stringify(list) !== JSON.stringify(this.rooms);
    this.roomsError = !rooms;
    if (!changed) return;
    this.rooms = list;
    // Rebuild the rows, keeping the cursor where it was.
    const index = this.index;
    this.show('join');
    this.index = Math.min(index, this.items.length - 1);
  }

  private join(code: string): void {
    if (code.trim()) this.scene.start('lobby', { join: code.trim(), name: this.name });
  }

  private saveTitle(value: string): void {
    this.gameTitle = value.trim();
    this.show('create');
  }

  private saveServer(value: string): void {
    const server = normalizeServer(value);
    if (server === null) return void (this.note && (this.note.get = () => 'NOT A SERVER ADDRESS'));
    updateSettings({ server });
    this.show('options');
  }

  private saveName(value: string): void {
    this.name = value.trim() || 'PLAYER';
    storeName(this.name);
    this.show('main');
  }

  // ---- scenery ----------------------------------------------------------------

  private drawBackground(): void {
    addSky(this);
    for (let i = 0; i < 70; i++) {
      const star = this.add.rectangle(Math.random() * VIEW_W, Math.random() * 150, 1, 1, 0xffffff, 0.4 + Math.random() * 0.6);
      this.tweens.add({ targets: star, alpha: 0.1, duration: 600 + Math.random() * 1800, yoyo: true, repeat: -1, delay: Math.random() * 2000 });
    }
    // Mountain silhouettes.
    const m = this.add.graphics();
    m.fillStyle(0x241848, 1).beginPath().moveTo(0, 240);
    const peaks = [[0, 230], [60, 170], [120, 210], [190, 150], [260, 205], [330, 160], [410, 215], [480, 175], [480, 240]] as const;
    for (const [x, y] of peaks) m.lineTo(x, y);
    m.closePath().fillPath();
    this.add.tileSprite(0, 238, VIEW_W, 32, 'grass').setOrigin(0, 0);
    this.parade();
  }

  /** Creeps endlessly marching across the meadow. */
  private parade(): void {
    TITLE_PARADE.forEach((id, i) => {
      const spec = UNIT_SPRITES[id];
      if (!spec) return;
      const s = this.add.sprite(-20 - i * 70, 252, `${spriteKey(spec)}-Walk`).setScale(2).play(`${spriteKey(spec)}-walk`).setDepth(2);
      this.tweens.add({ targets: s, x: VIEW_W + 520 - i * 70, duration: 26000, repeat: -1 });
    });
  }

  /** Build version (so feedback can name it) and the links out of the game, in the top corners. */
  private drawCorners(): void {
    this.add.bitmapText(4, 4, FONT, VERSION).setTint(0x7078b0);
    let right = VIEW_W - 4;
    for (const [label, url] of [['LEGAL', LEGAL_URL], ['FEEDBACK', FEEDBACK_URL]] as const) {
      const t = this.add.bitmapText(right, 4, FONT, label).setOrigin(1, 0).setTint(0x9aa0d0);
      const w = label.length * 8;
      // Taller than the text, so it can be tapped.
      const zone = this.add.zone(right - w - 4, 0, w + 8, 18).setOrigin(0, 0).setInteractive({ useHandCursor: true });
      zone.on('pointerover', () => t.setTint(0xffd060));
      zone.on('pointerout', () => t.setTint(0x9aa0d0));
      zone.on('pointerup', () => !this.closeHelp && openLink(url));
      right -= w + 12;
    }
  }

  private drawLogo(): void {
    const logo = this.add.bitmapText(VIEW_W / 2, 40, FONT, 'LEGION').setOrigin(0.5).setScale(5).setTint(0xffd060);
    logo.enableFilters().filters!.external.addGlow(0xff8a20, 4, 0, 1, false, 10, 6);
    this.add.bitmapText(VIEW_W / 2, 82, FONT, 'P I X E L').setOrigin(0.5).setScale(2).setTint(0xe8e8f0);
    this.add.bitmapText(VIEW_W / 2, 104, FONT, 'MULTIPLAYER TOWER DEFENSE').setOrigin(0.5).setTint(0x9aa0d0);
    this.tweens.add({ targets: logo, y: 43, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }
}

/** Host of the game server online games use, short enough for the options line. */
function serverLabel(): string {
  const url = serverUrl();
  if (url === OFFICIAL_SERVER) return 'OFFICIAL';
  return url.replace(/^https?:\/\//, '').toUpperCase().slice(0, 18);
}

function roomLabel(r: RoomListing): string {
  const mode = Object.hasOwn(MODES, r.mode) ? MODES[r.mode as ModeId].name : '?';
  return `${r.title.slice(0, ROOM_TITLE_MAX).padEnd(ROOM_TITLE_MAX + 1)}${mode.padEnd(13)}${r.players}/${r.max}`;
}

/** The player's remembered name (set in the menu or the lobby). */
export function readName(): string {
  try {
    return localStorage.getItem(NAME_KEY) || 'PLAYER';
  } catch {
    return 'PLAYER';
  }
}

export function storeName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    // Storage may be unavailable (private mode); the name just isn't remembered.
  }
}

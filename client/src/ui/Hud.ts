import Phaser from 'phaser';
import { canReposition, AURA_SHARE, MELEE_RANGE, TRANSIT_AREA, describeAbility, rerollCost, type AuraStat, type GameView, type KingStat, type TeamId, type UnitDef, type UnitState } from '@legion/shared';
import { bossTexture } from '../campaign/bossArt.ts';
import { DIR, UNIT_SPRITES, builderPortrait, spriteKey } from '../assets/manifest.ts';
import { HUD_H, HUD_Y } from '../layout.ts';
import { activeAuras, auraOn } from '../render/auras.ts';
import { FONT } from '../scenes/BootScene.ts';
import { ff6Window, panelTexture } from './ff6Window.ts';
import { RichLine, richText, type Segment } from './RichLine.ts';
import { MiniButton, ModeTab, SlotButton } from './SlotButton.ts';
import { ARMOR_ICON, ARMOR_INFO, ATTACK_INFO, ATTACK_ORDER, multiplierColor } from './typeInfo.ts';
import { SLOT_KEYS } from './keys.ts';
import { teamColor } from './playerColors.ts';
import { TOUCH, bindPress } from './touch.ts';

/** What the command card offers: fighters for gold, sends for lumber, or wisps, farm and king upgrades. */
export type SlotMode = 'build' | 'send' | 'king';

/** Tab 3: wisp and farm in the top row, the king's upgrades below (command card slot -> what it buys). */
export const KING_SLOTS: Partial<Record<number, 'worker' | 'farm' | KingStat>> = { 0: 'worker', 1: 'farm', 4: 'hp', 5: 'attack', 6: 'regen' };

/** Sends per command card page (the whole 4x3 grid). */
export const SEND_PAGE_SIZE = SLOT_KEYS.length;
/** Build mode: the Prophet's reroll sits in the last slot. */
export const REROLL_SLOT = SLOT_KEYS.length - 1;

export interface HudState {
  /** Fighter slot armed for placement, or null. */
  selectedBuild: number | null;
  selectedUnit: number | null;
  /** Unit under the mouse on the battlefield. */
  hoverUnit: number | null;
  slotMode: SlotMode;
  /** Send and king tabs: the slot a controller points at (null without one). */
  padSlot: number | null;
  sendPage: number;
  /** Online: humans ready for the wave; solo: null (ready starts the wave at once). */
  ready: { ready: number; humans: number; me: boolean } | null;
}

export interface HudActions {
  /** Slot i: pick a fighter to build, send a merc or buy an upgrade, depending on the slot mode. */
  pickSlot(i: number): void;
  /** A tab of the command card; the open send tab turns its page. */
  pickMode(mode: SlotMode): void;
  /** Campaign: end the build phase now. */
  startWave(): void;
  /** Classic: done building (online: once everyone is, the wave starts). */
  toggleReady(): void;
  toggleTypeChart(): void;
  upgrade(to: string): void;
  sell(): void;
}

const MODE_TABS: { mode: SlotMode; key: string; icon: string; label: string }[] = [
  { mode: 'build', key: '1', icon: 'icon-coin', label: 'BUILD' },
  { mode: 'send', key: '2', icon: 'icon-log', label: 'SEND' },
  { mode: 'king', key: '3', icon: 'icon-crown', label: 'KING' },
];

const KING_BUTTONS: Record<KingStat, { icon: string; key: string; title: string }> = {
  hp: { icon: 'btn-hp', key: 'H', title: 'KING HP' },
  attack: { icon: 'btn-attack', key: 'J', title: 'KING ATTACK' },
  regen: { icon: 'btn-regen', key: 'K', title: 'KING REGEN' },
};

type Hover =
  | { on: 'slot'; index: number }
  | { on: 'action'; index: number }
  | { on: 'mode'; mode: SlotMode }
  | { on: 'go' }
  | { on: 'ready' }
  | { on: 'chart' }
  | { on: 'wave' };

/** How the info panel compares a unit: a fighter against the wave, an attacker by its weak spots. */
type Role = 'fighter' | 'attacker' | 'none';

export function facesetKey(unitId: string): string {
  const spec = UNIT_SPRITES[unitId];
  return spec ? `${spriteKey(spec)}-Face` : '__DEFAULT';
}

const pct = (m: number) => `${Math.round(m * 100)}%`;

/** Width of a RichLine (icons are 7 px wide, the bow 8, the heart 9). */
function segmentsWidth(segments: Segment[]): number {
  const iconW: Record<string, number> = { 'icon-heart': 9, 'icon-bow': 8 };
  return segments.reduce((w, s) => w + ('icon' in s ? (iconW[s.icon] ?? 7) + (s.gap ?? 2) : s.text.length * 8 + (s.gap ?? 4)), 0);
}

/**
 * The HUD's Graphics (king bars, minimap) draw after all its images and texts: a Graphics in
 * between them splits their batch into one more draw call each. Overlays sit far above.
 */
export const HUD_GFX_DEPTH = 100;
/** Distinct merc kinds the send queue strip can list. */
const QUEUE_GROUPS = 10;
/** Lines the info panel body can hold. */
const BODY_LINES = 4;
/** Aura stats in the info panel's bonus row. */
const AURA_SHORT: Record<AuraStat, string> = { damage: 'DMG', armor: 'ARM', attackSpeed: 'SPD', regen: 'REG', thorns: 'THORN' };
/** Action buttons under a selected fighter: its upgrade choices, then Sell. */
const ACTION_SLOTS = 5;
/** King HP bars in the top bar; the next-wave button sits right of them. */
const KING_BAR = { x: 304, w: 72 };
/** MY / FOE (or KING) labels left of the king bars. */
const KING_LABEL_X = 276;
/** Gold, lumber, income and food in the top bar, right of the wave counter; wisps right of lumber. */
const RES_X = 96;
/** Gold/lumber gains within this window pop up as one "+N" at their counter. */
const RES_POP_MS = 300;
/** Where each counter sits and how its "+N" is tinted. */
const RES_POP = { gold: { x: RES_X + 10, tint: 0xffe040 }, lumber: { x: RES_X + 64, tint: 0x90e070 } } as const;

// Bottom panels (layout pixels): command card (a column of tabs, then the 4x3 slots), info, minimap.
const CARD = { x: 2, w: 207 };
const TAB = { x: 5, w: 44, h: 23 };
const SLOT = { x: 51, w: 38, h: 23 };
/** Row pitch of tabs and slots. */
const ROW = 24;
const INFO = { x: 211, w: 213 };
/** Text column of the info panel, right of the portrait. */
const INFO_TX = INFO.x + 46;
/** Portraits show their face band, skill icons (24 px) nearly all of it. */
const FACE_CROP = { top: 6, height: SLOT.h };
const SKILL_CROP = { top: 1, height: SLOT.h };

/** Bottom command panels and top status bar, mouse and keyboard driven. */
export class Hud {
  private hover: Hover | null = null;
  private readonly topText: Phaser.GameObjects.BitmapText;
  private readonly objective?: Phaser.GameObjects.BitmapText;
  private readonly bossTitle?: Phaser.GameObjects.BitmapText;
  private readonly roadHint?: Phaser.GameObjects.BitmapText;
  private readonly watchHint?: Phaser.GameObjects.BitmapText;
  /** Classic build phase: the wave counter doubles as the READY button. */
  private readonly readyButton?: { bg: Phaser.GameObjects.Image; check: Phaser.GameObjects.Image; textures: Record<'slot' | 'slotHover' | 'slotActive', string> };
  private readonly kingBars: Phaser.GameObjects.Graphics;
  /** Creeps and sends still alive on each team's side, next to its king bar. */
  private readonly alive: Phaser.GameObjects.BitmapText[];
  private readonly slots: SlotButton[];
  private readonly tabs: Partial<Record<SlotMode, ModeTab>>;
  private readonly hand: Phaser.GameObjects.Image;
  private readonly portrait: Phaser.GameObjects.Image;
  private readonly infoName: Phaser.GameObjects.BitmapText;
  private readonly infoSub: RichLine;
  /** HP, armor and armor type. */
  private readonly defense: RichLine;
  /** Damage and attack type, then MELEE or the reach of a ranged attack. */
  private readonly offense: RichLine;
  private readonly matchup: RichLine;
  private readonly infoBody: RichLine[];
  private readonly waveButton: {
    bg: Phaser.GameObjects.Image;
    icon: Phaser.GameObjects.Image;
    text: Phaser.GameObjects.BitmapText;
    textures: Record<'slot' | 'slotHover' | 'slotActive', string>;
  };
  private waveButtonState = '';
  /** The wave preview stays in the info panel until clicked again (or a unit gets selected). */
  private wavePinned = false;
  private lastSelected: number | null = null;
  private readonly resPop: Record<keyof typeof RES_POP, { last: number | null; pending: number; since: number }> = {
    gold: { last: null, pending: 0, since: 0 },
    lumber: { last: null, pending: 0, since: 0 },
  };
  private readonly actions: SlotButton[];
  private actionTargets: ({ kind: 'upgrade'; to: string } | { kind: 'sell' })[] = [];
  private readonly res: Record<'gold' | 'lumber' | 'income' | 'food' | 'wisps', Phaser.GameObjects.BitmapText>;
  private portraitState = '';
  private readonly queueBox: Phaser.GameObjects.Image;
  private readonly queueLabel: Phaser.GameObjects.BitmapText;
  private readonly queueIcons: { img: Phaser.GameObjects.Image; count: Phaser.GameObjects.BitmapText }[];
  private queueState = '';

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly game: GameView,
    private readonly player: number,
    private readonly act: HudActions,
  ) {
    const hoverFn = (h: Hover) => (over: boolean) => {
      if (over) this.hover = h;
      else if (this.hover && JSON.stringify(this.hover) === JSON.stringify(h)) this.hover = null;
    };

    // Top bar (y 1..24); the battlefield viewport sits below it.
    ff6Window(scene, 2, 1, 476, 23);
    if (!game.pve) {
      // The campaign has its GO tab instead.
      const textures = {
        slot: panelTexture(scene, 88, 21, 'slot'),
        slotHover: panelTexture(scene, 88, 21, 'slotHover'),
        slotActive: panelTexture(scene, 88, 21, 'slotActive'),
      };
      const bg = scene.add.image(4, 2, textures.slot).setOrigin(0, 0).setVisible(false);
      const check = scene.add.image(83, 15, 'icon-check').setOrigin(0, 0).setVisible(false);
      bindPress(bg.setInteractive({ useHandCursor: true }), { onClick: () => act.toggleReady(), onHover: hoverFn({ on: 'ready' }) });
      this.readyButton = { bg, check, textures };
    }
    this.topText = scene.add.bitmapText(8, 4, FONT, '').setLineSpacing(2);
    const myTeam = game.players[player]!.team;
    const watch = game.campaign?.watch;
    // Campaign: just your king (no foe side).
    scene.add.bitmapText(KING_LABEL_X, game.pve ? 9 : 4, FONT, watch ? 'GATE' : game.pve ? 'KING' : 'MY').setTint(teamColor(myTeam));
    if (!game.pve) scene.add.bitmapText(KING_LABEL_X, 14, FONT, 'FOE').setTint(teamColor(myTeam === 0 ? 1 : 0));
    this.kingBars = scene.add.graphics().setDepth(HUD_GFX_DEPTH);
    if (game.campaign?.objective) {
      this.objective = scene.add.bitmapText(240, HUD_Y - 11, FONT, '').setOrigin(0.5, 0).setTint(0xffdf96).setDepth(HUD_GFX_DEPTH + 1);
    }
    if (game.campaign?.stages) {
      this.bossTitle = scene.add.bitmapText(240, HUD_Y - 15, FONT, '').setOrigin(0.5, 0).setTint(0xffdf96).setDepth(HUD_GFX_DEPTH + 1);
    }
    this.alive = [0, 1].map((row) => scene.add.bitmapText(474, 4 + row * 10, FONT, '').setOrigin(1, 0));
    // Next wave: hover shows it in the info panel, a click (or I) pins it there.
    const waveTextures = {
      slot: panelTexture(scene, 52, 21, 'slot'),
      slotHover: panelTexture(scene, 52, 21, 'slotHover'),
      slotActive: panelTexture(scene, 52, 21, 'slotActive'),
    };
    const waveBg = scene.add.image(KING_BAR.x + KING_BAR.w + 4, 2, waveTextures.slot).setOrigin(0, 0);
    const waveIcon = scene.add.image(waveBg.x + 11, 13, '__DEFAULT');
    this.waveButton = {
      bg: waveBg,
      icon: waveIcon,
      text: scene.add.bitmapText(waveBg.x + 21, 4, FONT, '').setLineSpacing(2),
      textures: waveTextures,
    };
    const waveHover = hoverFn({ on: 'wave' });
    bindPress(waveBg.setInteractive({ useHandCursor: true }), { onClick: () => this.toggleWave(), onHover: waveHover });

    // Resources in the top bar, between the wave counter and the options button.
    scene.add.image(RES_X, 5, 'icon-coin').setOrigin(0, 0);
    if (watch) {
      scene.add.bitmapText(RES_X, 14, FONT, 'GOLD').setTint(0xffdb76);
      scene.add.bitmapText(RES_X + 50, 4, FONT, 'WALLS').setTint(0xc0c8f0);
      for (let i = 0; i < 3; i++) scene.add.image(RES_X + 55 + i * 14, 18, 'icon-heart').setAlpha(i < watch.barricades ? 1 : 0.22);
    } else {
      scene.add.image(RES_X + 54, 5, 'icon-log').setOrigin(0, 0);
      scene.add.image(RES_X + 54, 15, 'icon-food').setOrigin(0, 0);
      scene.add.image(RES_X + 104, 5, 'icon-wisp').setOrigin(0, 0);
    }
    this.res = {
      gold: scene.add.bitmapText(RES_X + 10, 4, FONT, ''),
      lumber: scene.add.bitmapText(RES_X + 64, 4, FONT, ''),
      income: scene.add.bitmapText(RES_X, 14, FONT, ''),
      food: scene.add.bitmapText(RES_X + 64, 14, FONT, ''),
      wisps: scene.add.bitmapText(RES_X + 113, 4, FONT, ''),
    };

    if (game.campaign?.marching || game.campaign?.order === 'siege') {
      this.roadHint = scene.add.bitmapText(SLOT.x + 2, HUD_Y + 38, FONT, '').setLineSpacing(4).setTint(0xffe697).setDepth(1);
    }
    if (watch) {
      for (const key of ['lumber', 'income', 'food', 'wisps'] as const) this.res[key].setVisible(false);
      this.watchHint = scene.add.bitmapText(SLOT.x + 2, HUD_Y + 34, FONT, '').setLineSpacing(4).setTint(0xffe697).setDepth(1);
    }

    // Command card: three tabs (1 BUILD, 2 SEND, 3 KING), then the 4x3 slots (QWER / ASDF / YXCV).
    // The campaign has no sends: its second tab starts the wave instead.
    ff6Window(scene, CARD.x, HUD_Y, CARD.w, HUD_H);
    const tabBox = (i: number) => ({ x: TAB.x, y: HUD_Y + 3 + i * ROW, w: TAB.w, h: TAB.h });
    this.tabs = Object.fromEntries(
      MODE_TABS.flatMap((t, i) =>
        (game.pve && t.mode === 'send') || ((watch || game.campaign?.marching) && t.mode === 'king')
          ? []
          : [
              [
                t.mode,
                new ModeTab(scene, {
                  ...tabBox(i),
                  key: TOUCH ? '' : t.key,
                  icon: t.icon,
                  label: t.label,
                  onClick: () => act.pickMode(t.mode),
                  onHover: hoverFn({ on: 'mode', mode: t.mode }),
                }),
              ],
            ],
      ),
    ) as Partial<Record<SlotMode, ModeTab>>;
    if (game.pve) {
      new ModeTab(scene, { ...tabBox(1), key: TOUCH ? '' : '2', icon: 'icon-bow', label: 'GO', onClick: () => act.startWave(), onHover: hoverFn({ on: 'go' }) });
    }
    this.slots = SLOT_KEYS.map((_, i) =>
      new SlotButton(scene, {
        x: SLOT.x + (i % 4) * (SLOT.w + 1),
        y: HUD_Y + 3 + Math.floor(i / 4) * ROW,
        w: SLOT.w,
        h: SLOT.h,
        iconY: 0,
        iconCrop: FACE_CROP,
        badgeRow: true,
        onClick: () => act.pickSlot(i),
        onHover: hoverFn({ on: 'slot', index: i }),
      }),
    );
    this.hand = scene.add.image(0, 0, 'icon-hand').setOrigin(1, 0.5).setDepth(1);
    scene.tweens.add({ targets: this.hand, x: '-=2', duration: 300, yoyo: true, repeat: -1 });

    // Send queue: what this player bought for the next wave start, just above the command card.
    const qy = HUD_Y - 22;
    this.queueBox = ff6Window(scene, 2, qy, 60, 21).setVisible(false);
    this.queueLabel = scene.add.bitmapText(7, qy + 7, FONT, '').setTint(0xc0c8f0);
    this.queueIcons = Array.from({ length: QUEUE_GROUPS }, () => {
      const img = scene.add.image(0, qy + 3, '__DEFAULT').setOrigin(0, 0).setVisible(false);
      return { img, count: scene.add.bitmapText(0, qy + 11, FONT, '') };
    });

    // Middle: info / tooltip, with the damage type chart button in its corner.
    ff6Window(scene, INFO.x, HUD_Y, INFO.w, HUD_H);
    this.portrait = scene.add.image(INFO.x + 4, HUD_Y + 3, '__DEFAULT').setOrigin(0, 0);
    this.infoName = scene.add.bitmapText(INFO_TX, HUD_Y + 3, FONT, '');
    this.infoSub = new RichLine(scene, INFO_TX, HUD_Y + 12);
    this.defense = new RichLine(scene, INFO_TX, HUD_Y + 22);
    this.offense = new RichLine(scene, INFO_TX, HUD_Y + 32);
    this.matchup = new RichLine(scene, INFO.x + 4, HUD_Y + 43);
    this.infoBody = Array.from({ length: BODY_LINES }, () => new RichLine(scene, INFO.x + 4, HUD_Y + 52));
    // Up to four upgrade choices (the elementarch has four) plus Sell.
    this.actions = Array.from({ length: ACTION_SLOTS }, (_, i) =>
      new SlotButton(scene, {
        x: INFO.x + 4 + i * 41,
        y: HUD_Y + 43,
        w: 40,
        h: 31,
        iconY: 1,
        onClick: () => this.runAction(i),
        onHover: hoverFn({ on: 'action', index: i }),
      }),
    );
    const help = TOUCH ? 16 : 13;
    new MiniButton(scene, {
      x: INFO.x + INFO.w - 3 - help,
      y: HUD_Y + 3,
      size: help,
      touchPad: 2,
      text: '?',
      onClick: () => act.toggleTypeChart(),
      onHover: hoverFn({ on: 'chart' }),
    });
  }

  /** Pin or unpin the next-wave preview in the info panel. */
  toggleWave(): void {
    this.wavePinned = !this.wavePinned;
  }

  unpinWave(): void {
    this.wavePinned = false;
  }

  update(s: HudState): void {
    const g = this.game;
    const me = g.players[this.player]!;
    this.drawTop(s);

    // Slots: fighters for gold (placeable between waves, browsable during one), sends for lumber,
    // or wisps, farm and king upgrades.
    const send = s.slotMode === 'send';
    const formationOnly = g.campaign?.order === 'siege' && g.wave > g.campaign.firstWave;
    const open = !formationOnly && (g.phase === 'build' || g.phase === 'fight');
    const prophet = !!g.data.builders[me.builder]?.random;
    const sends = Object.values(g.data.mercs);
    const pages = Math.ceil(sends.length / SEND_PAGE_SIZE);
    const build = g.phase === 'build';
    this.tabs.build?.setState(s.slotMode === 'build');
    this.tabs.send?.setState(send, send && pages > 1 ? `${s.sendPage + 1}/${pages}` : '');
    this.tabs.king?.setState(s.slotMode === 'king');
    this.hand.setVisible(false);
    const wave = g.data.waves[g.wave - 1];
    const creep = wave ? g.data.units[wave.creep] : undefined;
    this.slots.forEach((slot, i) => {
      if (s.slotMode === 'king') {
        const what = KING_SLOTS[i];
        slot.setVisible(!!what && open);
        if (!what) return;
        const k = this.kingSlot(what);
        slot.setContent(k.icon, k.label, {
          corner: TOUCH ? '' : k.key,
          tag: k.tag,
          costIcon: k.costIcon,
          labelColor: k.ok || !k.costIcon ? 0xffffff : 0xff7070,
          iconCrop: SKILL_CROP,
        });
        slot.setState(k.ok, i === s.padSlot);
        return;
      }
      if (send) {
        const merc = sends[s.sendPage * SEND_PAGE_SIZE + i];
        slot.setVisible(!!merc && open);
        if (!merc) return;
        // Advanced sends stay locked until their wave.
        const locked = g.wave < (merc.minWave ?? 0);
        const ok = !locked && me.lumber >= merc.lumberCost;
        slot.setContent(facesetKey(merc.unit), locked ? `W${merc.minWave}` : String(merc.lumberCost), {
          corner: SLOT_KEYS[i],
          costIcon: locked ? undefined : 'icon-log',
          labelColor: ok || locked ? 0xffffff : 0xff7070,
          badges: this.badges(g.data.units[merc.unit]!),
        });
        slot.setState(ok, i === s.padSlot);
        return;
      }
      if (i === REROLL_SLOT && prophet) {
        const left = g.data.rules.prophet.rerolls - me.rerolls;
        const cost = rerollCost(g.data, me);
        const ok = build && left > 0 && me.gold >= cost && me.lumber >= cost;
        slot.setVisible(open);
        slot.setContent(facesetKey(builderPortrait(g.data.builders[me.builder]!)), left > 0 ? String(cost) : 'MAX', {
          corner: SLOT_KEYS[i],
          costIcon: left > 0 ? 'icon-coin' : undefined,
          labelColor: ok || left <= 0 ? 0xffffff : 0xff7070,
        });
        slot.setState(ok);
        return;
      }
      const id = me.fighters[i];
      slot.setVisible(!!id && open);
      if (!id) return;
      const d = g.data.units[id]!;
      const cost = d.goldCost ?? 0;
      const ok = build && g.campaign?.order !== 'ambush' && me.gold >= cost;
      const active = i === s.selectedBuild;
      // The badge backing hints whether this attack type suits the coming wave.
      const vs = creep ? g.data.damageTable[d.attack.type][creep.armorType] : 1;
      slot.setContent(facesetKey(id), String(cost), {
        corner: SLOT_KEYS[i],
        costIcon: 'icon-coin',
        labelColor: ok || !build ? 0xffffff : 0xff7070,
        badges: this.badges(d),
        badgeBg: vs > 1.001 ? 0x1c6a28 : vs < 0.999 ? 0x7a2020 : undefined,
      });
      slot.setState(ok, active, s.selectedBuild !== null && !active);
      if (active) this.hand.setVisible(true).setPosition(slot.root.x + 2, slot.root.y + 12);
    });

    if (this.roadHint) {
      const hint = formationOnly ? 'MOVE TROOPS ONLY.\nTHEN PRESS GO.' : g.campaign?.marching ? 'PIP / SELECT AND\nMOVE. GO TO START.' : '';
      this.roadHint.setText(build && s.slotMode === 'build' ? hint : '');
    }
    if (this.watchHint) {
      const first = g.wave === 1 && me.gold > 0;
      const moving = canReposition(g) && s.selectedUnit !== null && g.units.get(s.selectedUnit)?.cell;
      const hint = moving ? 'EMPTY TILE TO MOVE'
        : first ? (s.selectedBuild === null ? 'SELECT PIP ABOVE' : TOUCH ? 'TAP A TILE TWICE' : 'CLICK A GRID TILE')
        : g.wave === 4 ? 'SELECT A UNIT TO\nMOVE IT. THEN GO.'
        : g.wave === g.data.waves.length && me.gold >= 125 ? 'SELECT PIP TO\nUPGRADE HIM'
        : me.gold >= 25 ? 'ADD TROOPS OR\nSAVE YOUR GOLD' : 'PRESS GO WHEN\nYOU ARE READY';
      this.watchHint.setText(build ? hint : '');
      if (g.phase === 'fight' && creep?.boss) {
        const boss = [...g.units.values()].find((u) => u.def === creep.id && !u.dead);
        if (boss) {
          this.watchHint.setText(creep.name.toUpperCase() + '  ' + pct(boss.hp / boss.maxHp));
          this.kingBars.fillStyle(0x20172e).fillRect(SLOT.x + 2, HUD_Y + 49, 146, 6);
          this.kingBars.fillStyle(0xf17c64).fillRect(SLOT.x + 3, HUD_Y + 50, Math.ceil(144 * boss.hp / boss.maxHp), 4);
        }
      }
    }
    this.res.gold.setText(String(me.gold));
    this.res.lumber.setText(String(me.lumber));
    this.res.income.setText(`INC+${me.income}`);
    this.res.food.setText(`${g.foodUsed(this.player)}/${me.foodCap}`);
    this.res.wisps.setText(`${me.workers}/${g.data.rules.maxWorkers}`);
    this.popRes('gold', me.gold);
    this.popRes('lumber', me.lumber);

    this.drawQueue();
    this.drawInfo(s);
  }

  /**
   * A tab 3 slot: icon, hotkey (they work from every tab), what you have in the corner
   * (wisps, farm or king level) and the price, or MAX.
   */
  private kingSlot(what: 'worker' | 'farm' | KingStat): { icon: string; key: string; tag: string; label: string; costIcon?: string; ok: boolean } {
    const g = this.game;
    const me = g.players[this.player]!;
    const r = g.data.rules;
    if (what === 'worker') {
      const more = me.workers < r.maxWorkers;
      return { icon: 'btn-worker', key: 'B', tag: `${me.workers}`, label: more ? `${r.workerCost}` : 'MAX', costIcon: more ? 'icon-coin' : undefined, ok: more && me.gold >= r.workerCost };
    }
    if (what === 'farm') {
      const farm = r.farms[me.farmLevel];
      const ok = !!farm && me.gold >= farm.gold && me.lumber >= farm.lumber;
      return { icon: 'btn-farm', key: 'G', tag: `${me.farmLevel}`, label: farm ? `${farm.lumber}` : 'MAX', costIcon: farm ? 'icon-log' : undefined, ok };
    }
    const k = KING_BUTTONS[what];
    const lvl = g.kingLevels[me.team][what];
    const more = lvl < this.kingMax(what);
    const cost = r.king.upgradeLumber;
    return { icon: k.icon, key: k.key, tag: `${lvl}`, label: more ? `${cost}` : 'MAX', costIcon: more ? 'icon-log' : undefined, ok: more && me.lumber >= cost };
  }

  /** Bought sends grouped by kind ("imp x3"), with the wave they will join. */
  private drawQueue(): void {
    const g = this.game;
    const queued = g.players[this.player]!.queuedSends;
    const joins = g.phase === 'build' ? g.wave : g.wave + 1;
    const state = `${joins}:${queued.join()}`;
    if (state === this.queueState) return;
    this.queueState = state;
    const counts = new Map<string, number>();
    for (const id of queued) counts.set(id, (counts.get(id) ?? 0) + 1);
    const groups = [...counts].slice(0, QUEUE_GROUPS);
    const label = `W${joins}`;
    this.queueLabel.setText(groups.length ? label : '');
    let x = 7 + label.length * 8 + 4;
    this.queueIcons.forEach((q, i) => {
      const group = groups[i];
      const unit = group && g.data.mercs[group[0]]?.unit;
      const spec = unit ? UNIT_SPRITES[unit] : undefined;
      q.img.setVisible(!!spec);
      q.count.setVisible(!!spec);
      if (!group || !spec) return;
      q.img.setTexture(spec.kind === 'character' ? `${spriteKey(spec)}-Idle` : `${spriteKey(spec)}-Walk`, DIR.left).setX(x);
      const n = group[1] > 1 ? String(group[1]) : '';
      q.count.setText(n).setX(x + 14);
      x += 16 + (n ? n.length * 8 : 0) + 2;
    });
    const w = x + 3;
    this.queueBox.setVisible(groups.length > 0);
    if (groups.length) this.queueBox.setTexture(panelTexture(this.scene, w, 21, 'window'));
  }

  /** Attack and armor type icons for a slot corner. */
  private badges(d: UnitDef): { icon: string; tint: number }[] {
    const atk = ATTACK_INFO[d.attack.type];
    return [
      { icon: atk.icon, tint: atk.color },
      { icon: ARMOR_ICON, tint: ARMOR_INFO[d.armorType].color },
    ];
  }

  // ---- info panel ---------------------------------------------------------------

  private drawInfo(s: HudState): void {
    const g = this.game;
    const me = g.players[this.player]!;
    const r = g.data.rules;
    const h = this.hover;
    if (s.selectedUnit !== this.lastSelected) {
      this.lastSelected = s.selectedUnit;
      if (s.selectedUnit !== null) this.wavePinned = false;
    }
    const selected = s.selectedUnit !== null ? g.units.get(s.selectedUnit) : undefined;
    const ownFighter = selected?.kind === 'fighter' && selected.owner === this.player ? selected : undefined;
    // Hovering the selected unit itself must not hide its upgrade/sell buttons.
    const hoveredOther = s.hoverUnit !== null && s.hoverUnit !== s.selectedUnit;
    const showActions = !!ownFighter && g.phase === 'build' && (!h || h.on === 'action') && !hoveredOther && !this.wavePinned;
    this.updateActions(showActions ? ownFighter : undefined);

    if (h?.on === 'slot') {
      if (s.slotMode === 'king') {
        const what = KING_SLOTS[h.index];
        if (what) return this.showKingSlot(what);
      } else if (s.slotMode === 'send') {
        const merc = Object.values(g.data.mercs)[s.sendPage * SEND_PAGE_SIZE + h.index];
        if (merc) return this.showUnit(merc.unit, `SEND {log}${merc.lumberCost}`, 'attacker', `+${merc.incomeGain} INCOME`);
      } else if (h.index === REROLL_SLOT && g.data.builders[me.builder]?.random) {
        const left = r.prophet.rerolls - me.rerolls;
        const cost = rerollCost(g.data, me);
        const price = left > 0 ? `{coin}${cost} {log}${cost}` : 'NONE LEFT';
        return this.showText(facesetKey(builderPortrait(g.data.builders[me.builder]!)), 'NEW FIGHTERS', `${SLOT_KEYS[REROLL_SLOT]}: ${price}`, `${left}/${r.prophet.rerolls} LEFT`);
      } else {
        const id = me.fighters[h.index];
        const how = g.phase === 'build' ? '' : 'BUILD AFTER WAVE';
        if (id) return this.showUnit(id, `TIER ${h.index + 1}  ${this.price(id)}`, 'fighter', how);
      }
    }
    if (h?.on === 'mode') {
      const key = (n: number) => (TOUCH ? '' : `KEY ${n}`);
      if (h.mode === 'build') return this.showText('icon-coin', 'BUILD', key(1), 'FIGHTERS FOR {coin}GOLD');
      if (h.mode === 'king') return this.showText('icon-crown', 'KING', key(3), 'WISPS, FARM, KING\nUPGRADES');
      const pages = Math.ceil(Object.keys(g.data.mercs).length / SEND_PAGE_SIZE);
      const page = s.slotMode === 'send' ? `\n${TOUCH ? 'TAP' : 'CLICK'} AGAIN: PAGE ${((s.sendPage + 1) % pages) + 1}` : '';
      return this.showText('icon-log', 'SEND', key(2), `HITS FOE, +INCOME${page}`);
    }
    if (h?.on === 'go') {
      return this.showText('icon-bow', 'START WAVE', TOUCH ? '' : 'KEY 2', g.phase === 'build' ? ((g.campaign?.watch || g.campaign?.manual) ? 'START WHEN READY' : 'DONE BUILDING?\nSKIP THE TIMER') : 'WAVE IS RUNNING');
    }
    if (h?.on === 'ready') {
      const online = s.ready !== null;
      const body =
        g.phase !== 'build'
          ? 'WAVE IS RUNNING'
          : !online
            ? 'DONE BUILDING?\nSTART THE WAVE NOW'
            : s.ready?.me
              ? 'WAITING FOR THE\nOTHERS (AGAIN: UNDO)'
              : 'WAVE STARTS ONCE\nEVERYONE IS READY';
      return this.showText('icon-check', 'READY', TOUCH ? '' : 'KEY L', body);
    }
    if (h?.on === 'chart') {
      return this.showText(ARMOR_ICON, 'DAMAGE TYPES', TOUCH ? '' : 'T: OPEN CHART', 'ATTACK VS ARMOR');
    }
    if (h?.on === 'action' && selected) {
      const t = this.actionTargets[h.index];
      if (t?.kind === 'upgrade') return this.showUnit(t.to, `UPGRADE ${this.price(t.to)}`, 'fighter', '');
    }
    if (h?.on === 'wave' || this.wavePinned) return this.showWave(this.nextWave(), true);
    // The armed fighter: on touch there is no hover over its slot to show it.
    const armed = s.slotMode === 'build' && s.selectedBuild !== null ? me.fighters[s.selectedBuild] : undefined;
    if (armed && !hoveredOther) return this.showUnit(armed, `TIER ${s.selectedBuild! + 1}  ${this.price(armed)}`, 'fighter', TOUCH ? 'TAP A SPOT TWICE' : '');
    const hovered = hoveredOther ? g.units.get(s.hoverUnit!) : undefined;
    const live = hovered ?? selected;
    if (live) return this.showLive(live);
    // Idle: preview the wave that is coming (or running).
    if (!g.data.waves[g.wave - 1]) {
      return this.showText('icon-hand', 'COMMANDS', '', TOUCH ? 'TAP UNIT: INFO' : 'CLICK UNIT: INFO');
    }
    this.showWave(g.wave, false);
  }

  /** Price and gain of a tab 3 slot. */
  private showKingSlot(what: 'worker' | 'farm' | KingStat): void {
    const g = this.game;
    const me = g.players[this.player]!;
    const r = g.data.rules;
    if (what === 'worker') {
      return this.showText('btn-worker', `WISP ${me.workers}/${r.maxWorkers}`, `{coin}${r.workerCost}`, `{log}${r.lumberPerWorker} EVERY ${r.lumberIntervalMs / 1000}S`);
    }
    if (what === 'farm') {
      const farm = r.farms[me.farmLevel];
      if (!farm) return this.showText('btn-farm', 'FARM', 'MAXED', '');
      return this.showText('btn-farm', `FARM LV ${me.farmLevel}/${r.farms.length}`, `{coin}${farm.gold} {log}${farm.lumber}`, `+{food}${farm.food} SUPPLY`);
    }
    const k = KING_BUTTONS[what];
    const lvl = g.kingLevels[me.team][what];
    const gain = what === 'hp' ? `+${r.king.hpBase + r.king.hpStep * (lvl + 1)} HP` : what === 'attack' ? `+${r.king.attackStep} DMG` : `+${r.king.regenStep} REGEN`;
    this.showText(k.icon, k.title, `LV ${lvl}/${this.kingMax(what)}  {log}${r.king.upgradeLumber}`, `${gain} +${r.king.upgradeIncome} INC`);
  }

  /** What a fighter costs: gold and food. */
  private price(id: string): string {
    const d = this.game.data.units[id];
    if (this.game.campaign?.watch) return `{coin}${d?.goldCost ?? 0}`;
    return `{coin}${d?.goldCost ?? 0} {food}${d?.food ?? 0}`;
  }

  /** The wave still to come: the current one between waves, the following one while fighting. */
  private nextWave(): number {
    return this.game.phase === 'build' ? this.game.wave : this.game.wave + 1;
  }

  /** Creep, count and bounty of wave `n`; `numbered` labels it "W12" instead of NEXT/NOW. */
  private showWave(n: number, numbered: boolean): void {
    const g = this.game;
    const wave = g.data.waves[n - 1];
    if (!wave) return this.showText('icon-hand', 'LAST WAVE', '', '');
    const creep = g.data.units[wave.creep]!;
    const label = numbered ? `W${n}` : g.phase === 'build' ? 'NEXT' : 'NOW';
    const bounty = g.campaign?.stages ? 'BOSS / ' + g.campaign.stages.length + ' PHASES'
      : g.campaign?.marching ? 'REWARD {coin}' + wave.levelBonus
      : g.campaign?.watch
      ? (creep.boss ? 'BOSS / AREA DAMAGE' : wave.levelBonus ? `REWARD {coin}${wave.levelBonus}` : 'REWARD: RESCUE')
      : wave.endless ? 'ENDLESS FINALE!' : creep.boss ? `BOSS! BOUNTY {coin}${creep.bounty}` : `BOUNTY {coin}${creep.bounty}`;
    this.showUnit(wave.creep, `${label} ${wave.count}X ${Math.round(creep.hp * g.data.rules.creepHpMultiplier)}HP`, 'attacker', bounty);
  }

  private showLive(u: UnitState): void {
    const g = this.game;
    const owner = g.players[u.owner];
    const role =
      u.kind === 'king' ? (g.campaign?.watch ? 'GATE' : 'KING') : u.kind === 'merc' ? 'SEND' : u.kind === 'creep' ? 'CREEP' : u.owner === this.player ? 'YOURS' : owner?.name.toUpperCase() ?? '';
    const refund = u.fresh ? u.invested : Math.floor(u.invested * g.data.rules.sellRefund);
    // Summoned helpers have no grid cell: they leave at the end of the wave.
    const summoned = u.kind === 'fighter' && !u.cell;
    const note = u.pip && g.campaign?.pipRank !== undefined ? `PIP / RANK ${(g.campaign.pipRank ?? 0) + 1}` : g.campaign && (u.pip || !u.invested) && u.kind === 'fighter' ? 'ON WATCH DUTY' : u.leaked ? 'LEAKED!' : summoned ? 'SUMMONED: GONE AFTER\nTHE WAVE' : u.kind === 'fighter' && u.owner === this.player && g.phase !== 'build' ? `SELL {coin}${refund} LATER` : '';
    const compare: Role = u.kind === 'fighter' ? 'fighter' : u.kind === 'king' ? 'none' : 'attacker';
    this.showUnit(u.def, `${role} ${Math.ceil(u.hp)}/${u.maxHp}`, compare, note, u);
  }

  private showUnit(id: string, sub: string, role: Role, body: string, live?: UnitState): void {
    const d = this.game.data.units[id]!;
    const king = live?.kind === 'king';
    const boss = d.boss && this.game.campaign?.stages ? bossTexture(this.scene) : undefined;
    this.setPortrait(king ? 'btn-hp' : boss ?? facesetKey(id));
    this.infoName.setText((live?.pip || (this.game.campaign?.watch && this.game.wave === 1 && id === 'cogling') ? 'PIP / ' : '') + d.name.toUpperCase());
    this.infoSub.set(richText(sub, 0xc0c8f0));
    this.setStats(d, live);
    // A live unit inside auras lists what they add up to instead of the matchup.
    const buffs = live && !live.dead ? activeAuras(auraOn(this.game, live)) : [];
    this.matchup.set(buffs.length ? this.auraRow(buffs) : this.compare(d, role));
    const granted = live?.granted ?? (boss ? this.game.campaign?.stages?.[0]?.abilities : undefined);
    const abilities = [...(d.abilities ?? []), ...(granted ?? [])].map(describeAbility);
    const lines = [...abilities, ...body.split('\n')].filter(Boolean);
    this.setBody(INFO.x + 4, HUD_Y + 52, lines.slice(0, 2));
  }

  /**
   * Fighters: damage dealt to and taken from the current/coming wave.
   * Creeps and sends: the attack types that hit them hardest.
   */
  private compare(d: UnitDef, role: Role): Segment[] {
    const table = this.game.data.damageTable;
    if (role === 'fighter') {
      const wave = this.game.data.waves[this.game.wave - 1];
      const creep = wave ? this.game.data.units[wave.creep] : undefined;
      if (!creep) return [];
      const deal = table[d.attack.type][creep.armorType];
      const take = table[creep.attack.type][d.armorType];
      return [
        { text: 'DEAL', color: 0xc0c8f0 },
        { text: pct(deal), color: multiplierColor(deal), gap: 8 },
        { text: 'TAKE', color: 0xc0c8f0 },
        { text: pct(take), color: multiplierColor(1 / take) },
      ];
    }
    if (role === 'attacker') {
      const weak = ATTACK_ORDER.map((t) => ({ t, m: table[t][d.armorType] }))
        .filter((x) => x.m > 1.001)
        .sort((a, b) => b.m - a.m)
        .slice(0, 2);
      if (!weak.length) return [{ text: 'NO WEAKNESS', color: 0xc0c8f0 }];
      return [{ text: 'WEAK:', color: 0xc0c8f0 }, ...weak.map(({ t }) => ({ text: ATTACK_INFO[t].name, color: ATTACK_INFO[t].color, gap: 6 }))];
    }
    return [];
  }

  /** "AURA SPD+15% ARM+2", each bonus in its aura's colour (purple when an enemy aura takes it away). */
  private auraRow(buffs: { stat: AuraStat; amount: number; color: number }[]): Segment[] {
    const row: Segment[] = [{ text: 'AURA', color: 0xc0c8f0, gap: 6 }];
    for (const b of buffs) {
      const sign = b.amount > 0 ? '+' : '-';
      const value = AURA_SHARE[b.stat] ? pct(Math.abs(b.amount)) : String(Math.round(Math.abs(b.amount) * 10) / 10);
      const next: Segment = { text: `${AURA_SHORT[b.stat]}${sign}${value}`, color: b.color, gap: 6 };
      if (segmentsWidth([...row, next]) > INFO.w - 8) break;
      row.push(next);
    }
    return row;
  }

  private showText(icon: string, name: string, sub: string, body: string): void {
    this.setPortrait(icon);
    this.infoName.setText(name);
    this.infoSub.set(richText(sub, 0xc0c8f0));
    this.defense.set([]);
    this.offense.set([]);
    this.matchup.set([]);
    // Without stats the text starts where they would be, next to the portrait.
    this.setBody(INFO_TX, HUD_Y + 22, body.split('\n'));
  }

  private setBody(x: number, y: number, lines: string[]): void {
    this.infoBody.forEach((line, i) => {
      line.root.setPosition(x, y + i * 9);
      line.set(richText(lines[i] ?? ''));
    });
  }

  /**
   * Definition stats, or a live unit's actual max HP and bonuses, in two rows: defense (HP, armor)
   * and attack (damage, reach), types named in their colours. A damage range too wide for the row
   * (late bosses) shows its average.
   */
  private setStats(d: UnitDef, live?: UnitState): void {
    const atk = ATTACK_INFO[d.attack.type];
    const arm = ARMOR_INFO[d.armorType];
    this.defense.set([
      { icon: 'icon-heart', gap: 2 },
      { text: String(live ? live.maxHp : d.hp), gap: 8 },
      { icon: ARMOR_ICON, tint: arm.color, gap: 2 },
      { text: `${d.armor + (live?.mods.armor ?? 0)} ${arm.name}`, color: arm.color },
    ]);
    const bonus = live?.mods.damage ?? 0;
    const [lo, hi] = [d.attack.damage[0] + bonus, d.attack.damage[1] + bonus];
    const reach: Segment[] =
      d.attack.range <= MELEE_RANGE ? [{ text: 'MELEE', color: 0xc0c8f0 }] : [{ icon: 'icon-bow', gap: 2 }, { text: String(d.attack.range) }];
    const row = (damage: string): Segment[] => [{ icon: atk.icon, tint: atk.color, gap: 2 }, { text: `${damage} ${atk.name}`, color: atk.color, gap: 8 }, ...reach];
    const wide = row(`${lo}-${hi}`);
    this.offense.set(segmentsWidth(wide) > INFO.x + INFO.w - 4 - INFO_TX ? row(String(Math.round((lo + hi) / 2))) : wide);
  }

  private setPortrait(key: string): void {
    if (key === this.portraitState) return;
    this.portraitState = key;
    // Small icons sit centred in the portrait box.
    const small = !key.endsWith('-Face');
    this.portrait
      .setTexture(key)
      .setOrigin(small ? 0.5 : 0, small ? 0.5 : 0)
      .setPosition(INFO.x + (small ? 23 : 4), HUD_Y + (small ? 22 : 3));
  }

  private updateActions(unit: UnitState | undefined): void {
    this.actionTargets = [];
    if (unit && !(this.game.campaign?.order === 'siege' && this.game.wave > this.game.campaign.firstWave)) {
      const ups = (this.game.def(unit).upgradesTo ?? []).slice(0, ACTION_SLOTS - 1);
      for (const to of ups) this.actionTargets.push({ kind: 'upgrade', to });
      if (this.game.campaign?.order !== 'ambush' && (!this.game.campaign || unit.fresh || (!unit.pip && unit.invested))) this.actionTargets.push({ kind: 'sell' });
    }
    const me = this.game.players[this.player]!;
    this.actions.forEach((b, i) => {
      const t = this.actionTargets[i];
      b.setVisible(!!t);
      if (!t || !unit) return;
      if (t.kind === 'upgrade') {
        const cost = this.game.data.units[t.to]?.goldCost ?? 0;
        b.setContent('btn-upgrade', String(cost), { costIcon: 'icon-coin', corner: i === 0 ? 'U' : '', labelColor: me.gold >= cost ? 0xffffff : 0xff7070 });
        b.setState(me.gold >= cost);
      } else {
        const refund = unit.fresh ? unit.invested : Math.floor(unit.invested * this.game.data.rules.sellRefund);
        b.setContent('btn-sell', String(refund), { costIcon: 'icon-coin', corner: 'DEL' }).setState(true);
      }
    });
    // The action buttons take the place of the comparison and the notes.
    const showDetails = !this.actionTargets.length;
    this.infoBody.forEach((line) => line.setVisible(showDetails));
    this.matchup.setVisible(showDetails);
  }

  private runAction(i: number): void {
    const t = this.actionTargets[i];
    if (t?.kind === 'upgrade') this.act.upgrade(t.to);
    else if (t?.kind === 'sell') this.act.sell();
  }

  private kingMax(stat: KingStat): number {
    const k = this.game.data.rules.king;
    return stat === 'hp' ? k.hpMax : stat === 'attack' ? k.attackMax : k.regenMax;
  }

  // ---- top bar ------------------------------------------------------------------

  private drawTop(s: HudState): void {
    const g = this.game;
    const secs = Math.max(0, Math.ceil((g.phaseEndsAtMs - g.timeMs) / 1000));
    const build = g.phase === 'build';
    // Online, once you're ready the line counts who else is.
    const waiting = build && s.ready?.me ? `READY ${s.ready.ready}/${s.ready.humans}` : '';
    const phase = build && (g.campaign?.watch || g.campaign?.manual) ? g.campaign.order === 'siege' && g.wave > g.campaign.firstWave ? 'MOVE' : 'PLAN' : build ? waiting || `${g.arenaNext ? 'ARENA' : 'BUILD'} ${secs}s` : g.phase === 'fight' ? 'FIGHT!' : g.phase === 'arena' ? 'ARENA!' : g.campaign?.watch ? 'DONE' : g.pve ? 'NODE OVER' : 'GAME OVER';
    if (this.readyButton) {
      const b = this.readyButton;
      const me = !!s.ready?.me;
      b.bg.setVisible(build).setTexture(me ? b.textures.slotActive : this.hover?.on === 'ready' ? b.textures.slotHover : b.textures.slot);
      b.check.setVisible(build).setTint(me ? 0x70ff90 : 0x8088b0);
    }
    this.topText.setText(`${g.campaign?.watch ? `WATCH ${g.campaign.firstWave}/${g.data.waves.length}` : g.pve ? `WAVE ${g.wave}` : `WAVE ${g.wave}/${g.data.waves.length}`}\n${phase}`);
    const myTeam = g.players[this.player]!.team;
    const bars = this.kingBars.clear();
    if (this.objective && g.campaign?.objective) {
      const { title, escorts } = g.campaign.objective;
      const order = g.campaign.order;
      const goal = escorts ? Math.max(0, escorts - g.players[this.player]!.leaks) + '/' + escorts + ' SAFE'
        : order === 'ambush' ? 'NO NEW UNITS'
        : order === 'night' ? '20S TO BUILD'
        : g.wave === g.campaign.firstWave ? 'SPEND NOW' : 'MOVE ONLY';
      const text = title + ' / ' + goal;
      const half = text.length * 4 + 6;
      this.objective.setText(text).setVisible(g.phase !== 'over');
      if (g.phase !== 'over') bars.fillStyle(0x160e27, 0.9).fillRect(240 - half, HUD_Y - 14, half * 2, 14);
    }
    if (this.bossTitle && g.campaign?.stages) {
      const boss = [...g.units.values()].find(u => u.kind === 'creep' && !u.dead && g.def(u).boss);
      this.bossTitle.setVisible(!!boss);
      if (boss) {
        const fraction = Math.max(0, boss.hp / boss.maxHp);
        const phase = g.campaign.stages.filter(s => fraction <= s.at).length;
        this.bossTitle.setText(g.def(boss).name.toUpperCase() + '   ' + phase + '/' + g.campaign.stages.length + '   ' + pct(fraction));
        bars.fillStyle(0x160e27, 0.88).fillRect(112, HUD_Y - 17, 256, 17);
        bars.fillStyle(0xef5959).fillRect(116, HUD_Y - 6, Math.ceil(248 * fraction), 4);
        for (const stage of g.campaign.stages.slice(1)) bars.fillStyle(0xffdf96).fillRect(116 + Math.floor(248 * stage.at), HUD_Y - 7, 1, 6);
      }
    }
    // Waves: enemies left per side. Arena battle: each side's fighters still standing.
    const arena = g.phase === 'arena';
    const counts = arena ? this.arenaArmies() : this.attackersAlive();
    const teams: TeamId[] = g.pve ? [myTeam] : [myTeam, myTeam === 0 ? 1 : 0];
    teams.forEach((team, row) => {
      const k = g.king(team);
      // Campaign: one bar, centred in the top bar, right of the longer "KING" label.
      const { x, w } = g.pve ? { x: KING_BAR.x + 8, w: KING_BAR.w - 8 } : KING_BAR;
      const y = g.pve ? 11 : 6 + row * 10;
      bars.fillStyle(0x000000, 0.7).fillRect(x, y, w, 5);
      bars.fillStyle(team === 0 ? 0x60a0ff : 0xff6060, 1).fillRect(x + 1, y + 1, Math.ceil((w - 2) * (k.hp / k.maxHp)), 3);
      // Who clears the wave faster: enemies left on this team's lanes and at its king. In the arena
      // the count is the team's own army, in its colour.
      const n = counts[team];
      const tint = arena ? (team === 0 ? 0x90c0ff : 0xff9090) : n ? 0xffffff : 0x80ff90;
      this.alive[row]!.setText(g.phase === 'build' ? '' : `${n}`).setTint(tint).setY(g.pve ? 9 : 4 + row * 10);
    });
    this.drawWaveButton();
  }

  /** Creep of the next wave with its number and count. */
  private drawWaveButton(): void {
    const g = this.game;
    const n = this.nextWave();
    const wave = g.data.waves[n - 1];
    const b = this.waveButton;
    b.bg.setTexture(this.wavePinned ? b.textures.slotActive : this.hover?.on === 'wave' ? b.textures.slotHover : b.textures.slot);
    const state = `${n}`;
    if (state === this.waveButtonState) return;
    this.waveButtonState = state;
    const spec = wave ? UNIT_SPRITES[wave.creep] : undefined;
    b.icon.setVisible(!!spec);
    if (spec) b.icon.setTexture(spec.kind === 'character' ? `${spriteKey(spec)}-Idle` : `${spriteKey(spec)}-Walk`, DIR.left);
    b.text.setText(wave ? `W${n}\n${wave.count}X` : 'END');
  }

  /** Every gold or lumber gain (bounty, income, wisps, refund) rises as "+N" next to its counter. */
  private popRes(kind: keyof typeof RES_POP, value: number): void {
    const now = this.scene.time.now;
    const p = this.resPop[kind];
    if (p.last !== null && value > p.last) {
      if (!p.pending) p.since = now;
      p.pending += value - p.last;
    }
    p.last = value;
    if (!p.pending || now - p.since < RES_POP_MS) return;
    const x = RES_POP[kind].x + String(value).length * 8 + 4;
    // Rises from the field's top edge into the top bar.
    const t = this.scene.add.bitmapText(x, 30, FONT, `+${p.pending}`).setTint(RES_POP[kind].tint).setDepth(10);
    this.scene.tweens.add({ targets: t, y: 22, alpha: 0, duration: 900, ease: 'Quad.easeOut', onComplete: () => t.destroy() });
    p.pending = 0;
  }

  /** Fighters still standing per team in the arena battle (the sim's winner check counts the same). */
  private arenaArmies(): Record<TeamId, number> {
    const g = this.game;
    const area = g.battleArena();
    const count: Record<TeamId, number> = { 0: 0, 1: 0 };
    for (const u of g.units.values()) if (u.area === area && !u.dead && u.kind === 'fighter') count[u.team]++;
    return count;
  }

  /** Live creeps and sends per defending team, by the area they are in (lanes and king arenas). */
  private attackersAlive(): Record<TeamId, number> {
    const g = this.game;
    const count: Record<TeamId, number> = { 0: 0, 1: 0 };
    const arenas: Record<number, TeamId> = { [g.arenaOf(0)]: 0, [g.arenaOf(1)]: 1 };
    for (const u of g.units.values()) {
      if (u.dead || (u.kind !== 'creep' && u.kind !== 'merc')) continue;
      // Leaks on their way to the king still count for the side they attack.
      const team = g.isLane(u.area) ? g.players[u.area]?.team : u.area === TRANSIT_AREA ? (u.team === 0 ? 1 : 0) : arenas[u.area];
      if (team !== undefined) count[team]++;
    }
    return count;
  }
}

import Phaser from 'phaser';
import {
  ACT_HEAL,
  AFFIXES,
  DIFFICULTIES,
  LEGION_DATA as D,
  MELEE_RANGE,
  PIP_VETERAN,
  ROSTER_CAP,
  WATCH_WAVES,
  newWatch,
  rescue,
  runData,
  CARD_TEXT,
  CHOICE_TEXT,
  SCENE_TEXT,
  SHOP_HEAL,
  skipLumber,
  LANE,
  SLOTS,
  STORY_TEXT,
  actStory,
  builderCost,
  builderUnlocked,
  campaignBuilders,
  chooseEvent,
  chooseReward,
  curseDef,
  currentNode,
  describeAbility,
  difficultiesOpen,
  endingStory,
  enterNode,
  eventDef,
  fighterTier,
  generateAct,
  inFinale,
  FACILITIES,
  assignFacility,
  missionAt,
  runMods,
  kingMax,
  leaveEvent,
  leaveShop,
  newRun,
  nextAct,
  nodeWaves,
  ongoingRun,
  pack,
  reachable,
  relicDef,
  rest,
  restHeal,
  shopBuy,
  storyFor,
  tell,
  unlockBuilder,
  wrapLines,
  type MapNode,
  type StoryLine,
  type RunState,
  type ShopOffer,
} from '@legion/shared';
import { bossTexture } from './bossArt.ts';
import { music } from '../audio/music.ts';
import { padContext } from '../ui/gamepad.ts';
import { sfx } from '../audio/sfx.ts';
import { builderPortrait } from '../assets/manifest.ts';
import { VIEW_H, VIEW_W, layoutCamera } from '../layout.ts';
import { STORE_URL, openLink } from '../links.ts';
import { FONT } from '../scenes/BootScene.ts';
import { addSky } from '../scenes/TitleScene.ts';
import { ff6Window, panelTexture } from '../ui/ff6Window.ts';
import { facesetKey } from '../ui/Hud.ts';
import { onKey } from '../ui/keys.ts';
import { TextButton } from '../ui/TextButton.ts';
import { TOUCH, bindPress } from '../ui/touch.ts';
import { ARMOR_INFO, ATTACK_INFO } from '../ui/typeInfo.ts';
import { playtime, showRecords, showTalents, type HubView } from './hub.ts';
import { activeSlot, clearRun, deleteSlot, lastSettlement, lastSlot, openSlot, profile, readSlots, saveRun, takeEarned, updateProfile, type SlotRead } from './save.ts';
import { village, villageAfter } from './village.ts';

const GOLD = 0xfff080;
const DIM = 0xc0c8f0;
const BAD = 0xff7070;
const OVERLAY_DEPTH = 1000;
const KEYS = ['LEFT', 'RIGHT', 'UP', 'DOWN', 'ENTER', 'SPACE', 'ESC', 'ONE', 'TWO', 'THREE', 'FOUR', 'S', 'DELETE'] as const;
type Key = (typeof KEYS)[number];

/** Map window and node layout (layout pixels). */
const MAP = { x: 2, y: 26, w: 300, h: 242 };
const SIDE = { x: 306, y: 26, w: 172, h: 242 };
const NODE = 26;

const NODE_NAME: Record<MapNode['kind'], string> = { battle: 'BATTLE', elite: 'ELITE', boss: 'BOSS', shop: 'SHOP', rest: 'REST', treasure: 'TREASURE', event: 'EVENT' };

/** Dev aid: `?campaign&builder=x&seed=n` starts a run at once (only for the first visit); `&act=2` starts it in that act, `&hard` on hard. */
let devStartUsed = false;

interface MenuItem {
  label: string;
  action: () => void;
}

const wrap = wrapLines;

const upper = (s: string, max = 99) => s.toUpperCase().slice(0, max);
/** Reach as the battle HUD gives it: melee, or the range in world units. */
const reachText = (range: number) => (range > MELEE_RANGE ? `RANGE ${range}` : 'MELEE');
const builderOf = (fighter: string) => Object.values(D.builders).find((b) => !b.random && b.fighters.includes(fighter));
const actLabel = (run: RunState) => (inFinale(run) ? 'FINALE' : `ACT ${run.act}`);
const RARITY: Record<string, [string, number]> = { common: ['RELIC', DIM], rare: ['RARE', 0xd078ff], boss: ['BOSS RELIC', 0xffb040] };

/**
 * The campaign between battles: save slots, start (continue / new run), builder choice, the act map, and the
 * reward, shop, rest and end overlays. Every run change is saved at once; battles run in BattleScene
 * and come back here with the updated run.
 */
export class CampaignScene extends Phaser.Scene implements HubView {
  private run: RunState | null = null;
  /** Objects of the current view, destroyed on every redraw. */
  private parts: { destroy(): void }[] = [];
  keys: Partial<Record<Key, () => void>> = {};
  /** Difficulty of the next run (index into DIFFICULTIES). */
  private difficulty = 0;
  private freeRun = false;
  private menu: { lines: Phaser.GameObjects.BitmapText[]; items: MenuItem[]; index: number } | null = null;
  private hand!: Phaser.GameObjects.Image;
  private builderIndex = 0;
  private readonly builders = campaignBuilders(D);
  /** Map: which reachable node the keyboard points at. */
  private focus = 0;
  /** Reward/shop/rest cards: which one the keyboard points at. */
  private cardFocus = 0;
  private rewardPage = 0;
  /** The reward window is put aside to look at the map and the roster. */
  private rewardHidden = false;
  /** Slot screen: which slot the keyboard points at. */
  private slotFocus = lastSlot() - 1;
  /** The opened slot held a run from a build this one can't read (said once on the start screen). */
  private lostRun = false;
  /** The story box on top of the current view, while a scene is told. */
  private dialogParts: { destroy(): void }[] = [];
  /** The ending was told for this visit of the end screen. */
  private endingTold = false;
  /** Achievement names waiting for their toast; one shows at a time. */
  private toasts: string[] = [];
  private toast: Phaser.GameObjects.Container | null = null;
  /** Side panel text, set by hovering nodes, faces and relics. */
  private info: Phaser.GameObjects.BitmapText | null = null;
  /** Pulsing reachable nodes; stopped before their icons are destroyed. */
  private pulses: Phaser.Tweens.Tween[] = [];

  constructor() {
    super('campaign');
  }

  init(data?: { run?: RunState }): void {
    this.run = data?.run ?? null;
    this.rewardPage = this.cardFocus = 0;
    this.rewardHidden = false;
  }

  create(): void {
    layoutCamera(this);
    padContext('menu');
    addSky(this);
    this.parts = [];
    this.pulses = [];
    // The scene object is reused between visits.
    this.dialogParts = [];
    this.endingTold = false;
    this.toast = null;
    this.hand = this.add.image(0, 0, 'icon-hand').setOrigin(1, 0.5).setDepth(OVERLAY_DEPTH + 10).setVisible(false);
    this.tweens.add({ targets: this.hand, x: '-=2', duration: 300, yoyo: true, repeat: -1 });
    const kb = this.input.keyboard!;
    for (const k of KEYS) onKey(kb, `keydown-${k}`, () => this.keys[k]?.());
    if (this.run) {
      saveRun(this.run);
      return this.showRun();
    }
    const params = new URLSearchParams(location.search);
    const builder = params.get('builder');
    if (!devStartUsed && builder && this.builders.includes(builder)) {
      devStartUsed = true;
      // Into the slot used last, or the first one that opens.
      [lastSlot(), ...Array.from({ length: SLOTS }, (_, i) => i + 1)].some((slot) => openSlot(slot));
      return this.devRun(builder, Number(params.get('seed')) || 1, Number(params.get('act')) || 1, params.has('hard'));
    }
    // Back from the title with a slot still open: straight to its start screen.
    if (profile()) this.showStart();
    else this.showSlots();
  }

  override update(): void {
    this.showToasts();
    const sel = this.menu?.lines[this.menu.index];
    this.hand.setVisible(!!sel);
    if (sel) this.hand.setPosition(sel.x - 3, sel.y + 4);
  }

  /** A banner per achievement earned, one after the other, over whatever is on screen. */
  private showToasts(): void {
    this.toasts.push(...takeEarned().map((a) => upper(a.name)));
    const name = this.toasts[0];
    if (this.toast || name === undefined) return;
    this.toasts.shift();
    const w = Math.max(160, name.length * 8 + 24);
    const box = ff6Window(this, -w / 2, 0, w, 32, 'slotActive');
    const head = this.add.bitmapText(0, 6, FONT, 'ACHIEVEMENT').setOrigin(0.5, 0).setTint(DIM);
    const label = this.add.bitmapText(0, 18, FONT, name).setOrigin(0.5, 0).setTint(GOLD);
    const toast = this.add.container(VIEW_W / 2, -34, [box, head, label]).setDepth(OVERLAY_DEPTH + 200);
    this.toast = toast;
    sfx(this, 'upgrade');
    this.tweens.add({
      targets: toast,
      y: 4,
      duration: 250,
      ease: 'Back.easeOut',
      hold: 2200,
      yoyo: true,
      onComplete: () => {
        toast.destroy();
        this.toast = null;
      },
    });
  }

  // ---- view plumbing --------------------------------------------------------

  /** For the hub screens (hub.ts), which draw through the same helpers. */
  get host(): Phaser.Scene {
    return this;
  }

  clear(): void {
    this.dialogParts.forEach((p) => p.destroy());
    this.dialogParts = [];
    this.pulses.forEach((t) => t.remove());
    this.pulses = [];
    this.parts.forEach((p) => p.destroy());
    this.parts = [];
    this.keys = {};
    this.menu = null;
    this.info = null;
  }

  keep<T extends { destroy(): void }>(o: T): T {
    this.parts.push(o);
    return o;
  }

  text(x: number, y: number, s: string, color = 0xffffff, depth = 0): Phaser.GameObjects.BitmapText {
    return this.keep(this.add.bitmapText(x, y, FONT, s).setTint(color).setDepth(depth).setLineSpacing(3));
  }

  window(x: number, y: number, w: number, h: number, depth = 0): void {
    this.keep(ff6Window(this, x, y, w, h).setDepth(depth));
  }

  button(x: number, y: number, w: number, label: string, onClick: () => void, depth = 0): TextButton {
    return this.keep(new TextButton(this, x, y, w, label, onClick).setDepth(depth));
  }

  /** Vertical menu with the hand cursor (keys: up/down, Enter/Space). */
  private listMenu(x: number, y: number, w: number, items: MenuItem[]): void {
    this.window(x, y, w, items.length * 14 + 12);
    const lines = items.map((item, i) => {
      const t = this.text(x + 22, y + 8 + i * 14, item.label);
      const zone = this.keep(this.add.zone(x + 4, y + 5 + i * 14, w - 8, 14).setOrigin(0, 0).setInteractive({ useHandCursor: true }));
      zone.on('pointermove', () => this.menu && (this.menu.index = i));
      zone.on('pointerdown', () => item.action());
      return t;
    });
    this.menu = { lines, items, index: 0 };
    const move = (step: number) => this.menu && (this.menu.index = (this.menu.index + step + items.length) % items.length);
    this.keys.UP = () => move(-1);
    this.keys.DOWN = () => move(1);
    this.keys.ENTER = this.keys.SPACE = () => this.menu?.items[this.menu.index]?.action();
  }

  /**
   * Tells a story scene on top of the current view: one speaker's box at a time, advanced by
   * click, Enter or Space; Esc skips the rest. `done` runs after the last line.
   */
  private dialog(lines: StoryLine[], done: () => void): void {
    const told = storyFor(lines, this.run?.journey?.rescue ?? profile()?.meta.watch.rescue);
    const depth = OVERLAY_DEPTH + 50;
    const keys = this.keys;
    const close = () => {
      this.dialogParts.forEach((p) => p.destroy());
      this.dialogParts = [];
      this.keys = keys;
    };
    const show = (i: number) => {
      close();
      const line = told[i];
      if (!line) return done();
      const face = line.name === 'PIP' ? this.run?.army.units.find(u => u.pip)?.def ?? line.face : line.face;
      const portrait = this.run && inFinale(this.run) && face === D.waves[pack().finale!.wave - 1]?.creep ? bossTexture(this) : undefined;
      const next = () => {
        sfx(this, 'click');
        show(i + 1);
      };
      const zone = this.add.zone(0, 0, VIEW_W, VIEW_H).setOrigin(0, 0).setInteractive({ useHandCursor: true }).setDepth(depth);
      zone.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
        e.stopPropagation();
        next();
      });
      this.dialogParts = [
        zone,
        this.add.rectangle(0, 0, VIEW_W, VIEW_H, 0x000010, 0.45).setOrigin(0, 0).setDepth(depth),
        ff6Window(this, 8, 98, 464, 73).setDepth(depth),
        this.add.image(20, 114, portrait ?? facesetKey(face)).setOrigin(0, 0).setDepth(depth),
        this.add.bitmapText(70, 107, FONT, line.name).setTint(GOLD).setDepth(depth),
        this.add.bitmapText(70, 122, FONT, wrap(line.text, STORY_TEXT.width).join('\n')).setLineSpacing(3).setDepth(depth),
        this.add.bitmapText(462, 160, FONT, `${i + 1}/${told.length}`).setOrigin(1, 0).setTint(DIM).setDepth(depth),
      ];
      this.keys = { ENTER: next, SPACE: next, ESC: () => (close(), done()) };
    };
    show(0);
  }

  /** Tells a scene of the run once (remembered in the run), then goes on. */
  private tellOnce(id: string, lines: StoryLine[] | undefined, then: () => void): boolean {
    const run = this.run!;
    if (!lines?.length || run.told.includes(id)) return false;
    this.dialog(lines, () => {
      this.run = tell(this.run!, id);
      saveRun(this.run);
      then();
    });
    return true;
  }

  /** Blocks clicks to the view below an overlay. */
  private blocker(depth: number): void {
    const z = this.keep(this.add.zone(0, 0, VIEW_W, VIEW_H).setOrigin(0, 0).setInteractive().setDepth(depth));
    z.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => e.stopPropagation());
    this.keep(this.add.rectangle(0, 0, VIEW_W, VIEW_H, 0x000010, 0.55).setOrigin(0, 0).setDepth(depth));
  }

  private toTitle(): void {
    this.scene.start('title');
  }

  // ---- save slots ---------------------------------------------------------------

  private slotSummary(read: SlotRead): [string, string] {
    if (read.state === 'empty') return ['NEW GAME', ''];
    if (read.state === 'damaged') return ['DAMAGED SAVE', 'DELETE IT TO REUSE THE SLOT'];
    const p = read.profile;
    const run = ongoingRun(p);
    const where = run
      ? run.watch
        ? `THE LAST WATCH, WAVE ${run.wave}`
        : `${upper(D.builders[run.builder]?.name ?? '?')}, ACT ${run.act}, WAVE ${run.wave}`
      : p.meta.watch.cleared
        ? 'NO RUN IN PROGRESS'
        : 'THE LAST WATCH AWAITS';
    const wins = p.meta.stats.wins ? `   ${p.meta.stats.wins} WINS` : '';
    return [where, `PLAYED ${playtime(p.playtime)}${wins}`];
  }

  /** Three profiles, each with its own progress and run. */
  private showSlots(): void {
    this.clear();
    music(this, 'hub');
    this.keep(village(this));
    this.text(240, 10, 'CAMPAIGN   /   CHOOSE A SAVE', DIM).setOrigin(0.5, 0);
    const slots = readSlots();
    const x = 60;
    const w = 360;
    const h = 36;
    const y0 = 124;
    const frames = slots.map((read, i) => {
      const y = y0 + i * (h + 4);
      const frame = this.keep(this.add.image(x, y, panelTexture(this, w, h, 'slot')).setOrigin(0, 0).setInteractive({ useHandCursor: true }));
      const [line, detail] = this.slotSummary(read);
      this.text(x + 10, y + 7, `SLOT ${i + 1}`, GOLD);
      // 30 characters fit beside the delete button.
      this.text(x + 70, y + 7, upper(line, 30), read.state === 'damaged' ? BAD : 0xffffff);
      this.text(x + 70, y + 20, detail, DIM);
      bindPress(frame, { onClick: () => this.pickSlot(i + 1, read), onHover: (over) => over && focus(i) });
      if (read.state !== 'empty') this.button(x + w - 46, y + 10, 38, 'DEL', () => this.confirmDelete(i + 1));
      return frame;
    });
    const focus = (i: number) => {
      this.slotFocus = (i + SLOTS) % SLOTS;
      frames.forEach((f, j) => f.setTexture(panelTexture(this, w, h, j === this.slotFocus ? 'slotHover' : 'slot')));
    };
    focus(this.slotFocus);
    this.button(x, y0 + SLOTS * (h + 4) + 2, 80, 'BACK', () => this.toTitle());
    if (!TOUCH) this.text(x + w, y0 + SLOTS * (h + 4) + 7, 'ENTER: PLAY   DEL: DELETE', DIM).setOrigin(1, 0);
    this.keys.UP = () => focus(this.slotFocus - 1);
    this.keys.DOWN = () => focus(this.slotFocus + 1);
    this.keys.ENTER = this.keys.SPACE = () => this.pickSlot(this.slotFocus + 1, slots[this.slotFocus]!);
    this.keys.DELETE = () => slots[this.slotFocus]!.state !== 'empty' && this.confirmDelete(this.slotFocus + 1);
    this.keys.ESC = () => this.toTitle();
  }

  private pickSlot(slot: number, read: SlotRead): void {
    if (read.state === 'damaged' || !openSlot(slot)) return sfx(this, 'error');
    sfx(this, 'click');
    this.lostRun = read.state === 'ok' && read.lostRun;
    this.showStart();
  }

  /** Deleting is for good: ask first, with the safe answer under the cursor. */
  private confirmDelete(slot: number): void {
    this.clear();
    this.keep(this.add.bitmapText(VIEW_W / 2, 90, FONT, `DELETE SLOT ${slot}?`).setOrigin(0.5).setScale(2).setTint(BAD));
    this.keep(this.add.bitmapText(VIEW_W / 2, 112, FONT, 'ITS PROGRESS AND ITS RUN ARE LOST FOR GOOD.').setOrigin(0.5).setTint(DIM));
    this.listMenu(140, 130, 200, [
      { label: 'KEEP IT', action: () => this.showSlots() },
      {
        label: 'DELETE',
        action: () => {
          deleteSlot(slot);
          sfx(this, 'sell');
          this.showSlots();
        },
      },
    ]);
    this.keys.ESC = () => this.showSlots();
  }

  // ---- start and builder choice ---------------------------------------------

  private showStart(): void {
    const p = profile();
    if (!p) return this.showSlots();
    this.clear();
    music(this, 'hub');
    const cleared = p.meta.watch.cleared;
    // The village: the prologue's stage, then (at dawn, with whoever was saved) the place every run starts from.
    this.keep(village(this, cleared ? villageAfter(p.meta.watch.rescue, p.meta.village, p.meta.watch.pip) : undefined));
    this.text(8, 10, `CAMPAIGN / SLOT ${activeSlot() ?? 1}`, DIM);
    this.text(472, 10, `RENOWN ${p.meta.renown}`, cleared ? GOLD : DIM).setOrigin(1, 0);
    if (cleared) {
      this.button(156, 3, 168, 'VILLAGE ' + p.meta.village + (TOUCH ? '' : ' (RIGHT)'), () => this.showVillage());
      this.keys.RIGHT = () => this.showVillage();
    }
    this.text(240, 126, cleared ? 'THE LONG ROAD' : 'THE LAST WATCH', GOLD).setOrigin(0.5, 0).setScale(2);
    const items: MenuItem[] = [];
    const ongoing = ongoingRun(p);
    if (ongoing) {
      const node = currentNode(ongoing);
      const where = node ? `ROW ${node.row}` : 'START';
      if (ongoing.watch) items.push({ label: 'CONTINUE WATCH / WAVE ' + ongoing.wave, action: () => this.resume(ongoing) });
      else items.push({ label: `CONTINUE: ${upper(D.builders[ongoing.builder]?.name ?? '?')}, ACT ${ongoing.act} ${where}`, action: () => this.resume(ongoing) });
    }
    const start = (action: () => void) => ongoing ? this.confirmNewRun(action) : action();
    // Players who started a run before the prologue existed keep that way in.
    const road = cleared || !!(p.run && !p.run.watch) || p.meta.stats.runs > 0;
    const watch: MenuItem = { label: cleared ? 'THE LAST WATCH / PROLOGUE' : 'START THE LAST WATCH', action: () => start(() => this.startWatch()) };
    if (!cleared) items.push(watch);
    if (cleared) items.push({ label: 'THE LONG ROAD / STORY', action: () => start(() => this.showBuilders(false)) });
    if (road) items.push({ label: 'FREE RUN / CHOOSE BUILDER', action: () => start(() => this.showBuilders(true)) });
    if (cleared) items.push(watch);
    const home = () => this.showStart();
    if (road) items.push({ label: 'TALENTS', action: () => showTalents(this, home) });
    if (road) items.push({ label: 'RECORDS', action: () => showRecords(this, home) });
    items.push({ label: 'CHANGE SAVE', action: () => this.showSlots() });
    items.push({ label: 'BACK', action: () => this.toTitle() });
    this.listMenu(80, 145, 320, items);
    if (this.lostRun) this.text(8, 22, 'THE OLD RUN CAN NOT BE READ. A NEW RUN REPLACES IT.', BAD);
    this.keys.ESC = () => this.showSlots();
  }

  /** One provision per departure. A running army keeps what it set out with. */
  private showVillage(): void {
    const p = profile()!;
    this.clear();
    const m = p.meta;
    this.keep(village(this, villageAfter(m.watch.rescue, m.village, m.watch.pip)));
    this.text(10, 10, m.watch.rescue === 'post' ? 'BARRACKS / VALE MARCHES WITH PIP' : 'FORGE / UPGRADES COST 10% LESS', GOLD);
    this.button(388, 4, 84, 'BACK', () => this.showStart());
    this.text(240, 128, 'CHOOSE ONE SERVICE FOR THE NEXT STORY RUN', GOLD).setOrigin(0.5, 0);
    const choose = (n: number) => {
      if (!updateProfile(now => assignFacility(now, n))) return sfx(this, 'error');
      sfx(this, 'upgrade');
      this.showVillage();
    };
    const count = Math.min(FACILITIES.length, pack().acts + 2);
    const rows = FACILITIES.slice(0, count).map((f, i) => ({
      label: (m.facility === i + 1 ? '* ' : '  ') + f.name.padEnd(13) + (i < m.village ? f.benefit : 'LOCKED / ' + f.unlock),
      action: () => choose(i + 1),
    }));
    this.listMenu(8, 143, 464, [
      ...rows,
      { label: (m.facility ? '  ' : '* ') + 'TRAVEL WITHOUT A SERVICE', action: () => choose(0) },
      { label: '  BACK TO THE VILLAGE', action: () => this.showStart() },
    ]);
    this.keys.ESC = () => this.showStart();
  }

  /** A new run replaces the saved one for good: ask first. */
  private confirmNewRun(start: () => void): void {
    this.clear();
    this.keep(this.add.bitmapText(VIEW_W / 2, 90, FONT, 'END THE CURRENT RUN?').setOrigin(0.5).setScale(2).setTint(BAD));
    this.keep(this.add.bitmapText(VIEW_W / 2, 112, FONT, 'ITS ARMY AND RELICS ARE LOST.').setOrigin(0.5).setTint(DIM));
    this.listMenu(140, 130, 200, [
      { label: 'KEEP IT', action: () => this.showStart() },
      { label: 'START A NEW RUN', action: start },
    ]);
    this.keys.ESC = () => this.showStart();
  }

  private resume(run: RunState): void {
    this.run = run;
    this.showRun();
  }

  private showBuilders(free = this.freeRun): void {
    this.freeRun = free;
    const p = profile();
    if (!p) return this.showSlots();
    this.clear();
    music(this, 'hub');
    this.text(8, 10, free ? 'FREE RUN / CHOOSE A BUILDER' : 'STORY / WHO WILL JOIN PIP?', GOLD);
    this.text(472, 10, `RENOWN ${p.meta.renown}`, 0xffffff).setOrigin(1, 0);
    const open = (id: string) => builderUnlocked(profile()!, id);
    const current = () => this.builders[this.builderIndex]!;
    /** Starts with the builder under the cursor, or buys it first. */
    const choose = () => {
      const id = current();
      if (open(id)) return this.startRun(id);
      if (!updateProfile((now) => unlockBuilder(now, D, id))) return sfx(this, 'error');
      sfx(this, 'upgrade');
      this.showBuilders();
    };
    // A first pick that can't be played would be a bad start.
    if (!open(current())) this.builderIndex = Math.max(0, this.builders.findIndex(open));
    this.difficulty = Math.min(this.difficulty, difficultiesOpen(p) - 1);
    const cols = 10;
    const cell = 44;
    const x0 = Math.round((VIEW_W - cols * cell) / 2);
    const y0 = 26;
    const frames: Phaser.GameObjects.Image[] = [];
    this.builders.forEach((id, i) => {
      const x = x0 + (i % cols) * cell;
      const y = y0 + Math.floor(i / cols) * cell;
      const frame = this.keep(this.add.image(x, y, panelTexture(this, 42, 42, 'slot')).setOrigin(0, 0).setInteractive({ useHandCursor: true }));
      const face = this.keep(this.add.image(x + 2, y + 2, facesetKey(builderPortrait(D.builders[id]!))).setOrigin(0, 0));
      // Locked builders: dimmed, with their renown price.
      if (!open(id)) {
        face.setTint(0x505068);
        this.text(x + 21, y + 30, String(builderCost(id)), GOLD).setOrigin(0.5, 0);
      }
      bindPress(frame, { onClick: () => (this.builderIndex === i ? choose() : this.pickBuilder(i)), onHover: (over) => over && this.pickBuilder(i) });
      frames.push(frame);
    });
    // Details of the pointed-at builder: its six fighters.
    this.window(20, 120, 440, 116);
    const name = this.text(30, 128, '', GOLD);
    const faces = Array.from({ length: 6 }, (_, i) => this.keep(this.add.image(30 + i * 72, 142, '__DEFAULT').setOrigin(0, 0)));
    const labels = Array.from({ length: 6 }, (_, i) => this.text(30 + i * 72, 184, ''));
    const note = this.text(30, 214, '', DIM);
    const go = this.button(296, 242, 76, 'START', choose);
    this.button(380, 242, 76, 'BACK', () => this.showStart());
    // Hard opens with the first win.
    if (difficultiesOpen(p) > 1) {
      const diff = this.button(24, 242, 180, '', () => {
        this.difficulty = (this.difficulty + 1) % difficultiesOpen(profile()!);
        label();
      });
      const label = () => diff.setLabel(`DIFFICULTY: ${upper(DIFFICULTIES[this.difficulty]!.name)}`);
      label();
    }
    const refresh = () => {
      frames.forEach((f, i) => f.setTexture(panelTexture(this, 42, 42, i === this.builderIndex ? 'slotActive' : 'slot')));
      const b = D.builders[this.builders[this.builderIndex]!]!;
      const cost = builderCost(b.id);
      const locked = !open(b.id);
      name.setText(upper(b.name));
      note
        .setText(!locked ? free ? 'YOU START WITH ITS FIRST TWO FIGHTERS.' : p.meta.watch.rescue === 'post' ? 'PIP AND VALE JOIN YOU. START WITH 60 GOLD.' : 'PIP JOINS YOU. UPGRADES COST 10% LESS.' : p.meta.renown >= cost ? `LOCKED. UNLOCK IT FOR ${cost} RENOWN?` : `LOCKED: ${cost} RENOWN. YOU HAVE ${p.meta.renown}.`)
        .setTint(!locked ? DIM : p.meta.renown >= cost ? GOLD : BAD);
      go.setLabel(locked ? 'UNLOCK' : 'START');
      const fighters = [...b.fighters].sort((a, c) => fighterTier(D, a) - fighterTier(D, c));
      fighters.forEach((id, i) => {
        faces[i]?.setTexture(facesetKey(id));
        labels[i]?.setText(`T${fighterTier(D, id)} ${D.units[id]!.goldCost ?? 0}\n${upper(D.units[id]!.name, 8)}`);
      });
    };
    this.pickBuilder = (i: number) => {
      this.builderIndex = (i + this.builders.length) % this.builders.length;
      refresh();
    };
    refresh();
    this.keys.LEFT = () => this.pickBuilder(this.builderIndex - 1);
    this.keys.RIGHT = () => this.pickBuilder(this.builderIndex + 1);
    this.keys.UP = () => this.pickBuilder(this.builderIndex - cols);
    this.keys.DOWN = () => this.pickBuilder(this.builderIndex + cols);
    this.keys.ENTER = this.keys.SPACE = choose;
    this.keys.ESC = () => this.showStart();
  }

  private pickBuilder = (_i: number): void => {};

  private startRun(builder: string, seed = Math.floor(Math.random() * 1e9)): void {
    sfx(this, 'click');
    const p = profile();
    this.run = newRun(D, seed, builder, {
      difficulty: this.difficulty,
      talents: p?.meta.talents,
      origin: !this.freeRun && p?.meta.watch.cleared ? { rescue: p.meta.watch.rescue ?? 'forge', pip: p.meta.watch.pip, facility: p.meta.facility } : undefined,
    });
    this.commit();
  }

  /** Dev start: a later act begins with the builder's whole roster and gold to build an army for it. */
  private devRun(builder: string, seed: number, act: number, hard: boolean): void {
    const run = newRun(D, seed, builder, { difficulty: hard ? 1 : 0 });
    if (act > 1) {
      const me = run.army.players[0]!;
      run.act = act;
      run.map = generateAct(seed, act);
      run.wave = (act - 1) * 10 + 1;
      me.fighters = [...D.builders[builder]!.fighters];
      me.gold += 1200 * (act - 1);
      me.workers = 4;
      me.foodCap += 30 * (act - 1);
    }
    this.commit(run);
  }

  /** Saves the run and shows whatever it needs next. */
  private commit(run?: RunState): void {
    if (run) this.run = run;
    saveRun(this.run!);
    this.showRun();
  }

  // ---- the run ----------------------------------------------------------------

  private showRun(): void {
    const run = this.run!;
    if (run.watch) return this.showWatch();
    if (run.status === 'won' || run.status === 'lost') return this.showEnd();
    this.drawMap();
    const decision = run.journey?.decision;
    const fork = pack().story?.fork;
    if (run.at === null && decision !== undefined && fork?.choices[decision] && this.tellOnce('decision', [fork.choices[decision]!.response], () => this.showRun())) return;
    // An act opens with its scene, over the fresh map.
    if (run.status === 'map' && run.at === null && this.tellOnce(`intro-${run.act}`, actStory(run.act)?.intro, () => this.showRun())) return;
    if (run.journey && run.status === 'reward' && run.wave === 3 && this.tellOnce('camp', [
      { face: 'rifler', name: 'NEL / LUMBER CAMP', text: 'THE CARTS ARE IN. MY RIFLERS ARE YOURS TO TRAIN. CHOOSE A NEW FIGHTER, OR CHECK YOUR FORMATION WITH ARMY.' },
      { face: 'runesage', name: 'BRAM / LUMBER CAMP', text: 'WISPS GATHER WOOD. OPEN THE KING TAB TO HIRE MORE, BUILD FARMS FOR YOUR TROOPS OR REINFORCE THE KING. TAKE YOUR TIME BEFORE GO.' },
    ], () => this.showRun())) return;
    if (run.status === 'reward') this.rewardHidden ? this.rewardAside() : this.rewardOverlay();
    else if (run.status === 'shop') this.shopOverlay();
    else if (run.status === 'rest') this.restOverlay();
    else if (run.status === 'event') this.eventOverlay();
    else if (run.status === 'act') this.actOverlay();
    else if (run.status === 'battle') this.battleOverlay();
  }

  // ---- the last watch ---------------------------------------------------------

  /** Once a wave has started, pause and reload both return to its saved briefing. */
  private showWatch(): void {
    this.clear();
    const run = this.run!;
    const watch = run.watch!;
    const wave = run.wave;
    const forge = watch.rescue === 'forge';
    const ended = run.status === 'won' || run.status === 'lost';
    const won = run.status === 'won';
    music(this, !ended ? 'watch' : won ? 'won' : 'lost');
    this.keep(village(this, run));
    this.text(16, 10, 'I   THE LAST WATCH', GOLD);
    this.text(462, 10, ended ? (won ? 'DAWN' : 'FALLEN') : 'WAVE ' + wave + ' / ' + WATCH_WAVES.length, DIM).setOrigin(1, 0);
    this.keys.ESC = () => this.toTitle();

    if (run.status === 'rescue') {
      this.window(8, 126, 464, 37);
      this.text(20, 133, 'TWO SIGNAL FIRES', GOLD);
      this.text(20, 146, 'ONE ROAD WILL CLOSE. WHO DO YOU GO AFTER?');
      const choices = [
        ['hearthsmith', 'THE FORGE', 'SAVE THE SMITH', 'PIP GETS ARMOR.\nUPGRADES -10% LATER.'],
        ['brass-captain', 'THE WATCHPOST', 'SAVE THE GUARD', 'VALE STAYS WITH PIP.\n+10% DAMAGE NEARBY.'],
      ] as const;
      this.cards(166, 226, 76, 2, (i, x, y) => {
        const [id, title, action, benefit] = choices[i]!;
        const depth = OVERLAY_DEPTH + 2;
        this.keep(this.add.image(x + 9, y + 16, facesetKey(id)).setOrigin(0, 0).setDepth(depth));
        this.text(x + 54, y + 10, title, GOLD, depth);
        this.text(x + 54, y + 24, action, 0xffffff, depth);
        this.text(x + 54, y + 41, benefit, 0x96edc1, depth);
      }, (i) => this.take(rescue(run, i === 0 ? 'forge' : 'post')));
      this.button(196, 248, 88, 'MENU', () => this.toTitle());
      return;
    }

    const pip = run.army.units.find((u) => u.pip)?.def ?? 'cogling';
    const scenes: [string, string, string, string][] = [
      ['runesage', 'BRAM / GATE WARDEN', "THE ARMY WILL BE HERE TOMORROW. THAT'S WHAT THEY SAID YESTERDAY. UNTIL THEN, WE HAVE PIP.", 'PLACE PIP ON THE GRID. PRESS GO WHEN READY.'],
      ['rifler', 'NEL / RIFLER', 'I HEARD THAT LITTLE ENGINE FROM THE RIDGE. GIVE ME A CLEAR SHOT AND I CAN COVER HIM.', 'HIRE A RIFLER OR TWO MORE COGLINGS.'],
      [pip, 'PIP', 'TICK. TICK. THREE TUGS ON THE BELL ROPE. BRAM SAYS THAT MEANS SOMEONE NEEDS HELP.', 'KEEP YOUR RIFLERS BEHIND THE FRONT LINE.'],
      forge
        ? ['hearthsmith', 'ORIN / SMITH', 'MY GIRL SAID TO GIVE HIM OUR BEST PLATE. GO ON, PIP. SHOW THEM WHAT A GEARKNIGHT CAN DO.', 'PIP REFLECTS DAMAGE. SELECT HIM TO MOVE HIM.']
        : ['brass-captain', 'VALE / BRASS CAPTAIN', 'THEY CUT THE BELL ROPE AT THE POST. WHEN I SAW YOUR LIGHT, I KNEW WHICH WAY TO RUN.', 'MOVE ALLIES NEAR VALE FOR 10% EXTRA DAMAGE.'],
      ['runesage', 'BRAM / GATE WARDEN', 'THE LAST CART IS STILL ON THE ROAD. KEEP THE HAWKS OFF THEM UNTIL THEY REACH THE GATE.', '85 GOLD CAN BUY A RIFLER AND A COGLING.'],
      forge
        ? ['hearthsmith', 'ORIN / AT THE VILLAGE', 'THAT GOLEM TORE THE BELL FROM THE TOWER. MY DAUGHTER FOUND ENOUGH BRASS TO FIT PIP WITH TEMPLAR PLATE.', 'SPREAD OUT. SELECT PIP TO UPGRADE FOR 125 GOLD.']
        : ['brass-captain', 'VALE / AT THE VILLAGE', 'THE FORGE IS COLD. MY GUARD BROUGHT ONE SUIT OF ARMOR OUT OF THE ASHES. IT MIGHT JUST FIT PIP.', 'SPREAD OUT. SELECT PIP TO UPGRADE FOR 125 GOLD.'],
    ];
    const ending: [string, string, string, string] = won
      ? [pip, 'PIP / THE FIRST BELL', forge
        ? 'ORIN CAST A NEW BELL FROM THE BROKEN GOLEM. PIP RANG IT UNTIL EVERY HOUSE HAD A LIGHT IN THE WINDOW.'
        : 'VALE TIED A NEW ROPE TO THE BELL. THIS TIME PIP RANG IT TWICE. EVERYONE WAS HOME.', 'PIP WILL GO WITH YOU. THE WATCH HOLDS THE GATE.']
      : ['runesage', 'BRAM / THE LAST WALL', 'THE GATE GAVE WAY. I GOT THE FAMILIES INTO THE WOODS. PIP KEPT HIS LITTLE LAMP ON FOR US.', 'TRY A STRONGER FRONT LINE NEXT TIME.'];
    const [portrait, name, speech, hint] = ended ? ending : scenes[wave - 1]!;
    this.window(8, 126, 464, 73);
    this.keep(this.add.image(20, 142, facesetKey(portrait)).setOrigin(0, 0));
    this.text(70, 135, name, GOLD);
    this.text(70, 150, wrap(speech, 48).join('\n'));
    this.text(18, 207, watch.retry ? 'GATE RESTORED. REBUILD YOUR DEFENSE AND TRY AGAIN.' : hint, 0xadeccf);
    if (ended) {
      this.text(18, 222, run.stats.waves + ' WAVES   ' + run.stats.leaks + ' LEAKS   ' + watch.barricades + ' WALLS', DIM);
      const again = () => this.startWatch();
      this.button(14, 244, 110, 'PLAY AGAIN', again);
      if (won) this.button(173, 244, 134, 'THE LONG ROAD', () => this.startRunFromWatch());
      this.button(376, 244, 90, 'MENU', () => this.showStart());
      this.keys.ENTER = this.keys.SPACE = won ? () => this.startRunFromWatch() : again;
      return;
    }
    const b = run.status === 'battle' ? currentNode(run)! : reachable(run)[0]!;
    const data = runData(run, D);
    const enemy = data.waves[wave - 1]!;
    const amount = run.army.players[0]!.gold;
    const walls = watch.barricades + (watch.barricades === 1 ? ' WALL' : ' WALLS');
    this.text(18, 222, walls + '   ' + amount + ' GOLD   ' + enemy.count + 'X ' + upper(data.units[enemy.creep]!.name), DIM);
    const begin = () => run.status === 'battle' ? this.toBattle() : this.go(b);
    this.button(14, 244, 90, 'MENU', () => this.toTitle());
    this.button(290, 244, 176, run.status === 'battle' ? 'REPLAY WAVE' : wave === 6 ? 'FACE BELLBREAKER' : 'PREPARE DEFENSE', begin).setActive(true);
    this.keys.ENTER = this.keys.SPACE = begin;
  }

  /** Keep the first departure simple. Later runs may recruit another builder in town. */
  private startRunFromWatch(): void {
    this.freeRun = false;
    this.difficulty = 0;
    this.startRun('clockwork');
  }

  private startWatch(): void {
    sfx(this, 'click');
    this.commit(newWatch(D, Math.floor(Math.random() * 1e9)));
  }

  private drawMap(): void {
    this.clear();
    const run = this.run!;
    music(this, inFinale(run) ? 'rift' : run.act === 2 ? 'road2' : run.act >= 3 ? 'road3' : 'road1');
    const me = run.army.players[0]!;
    // Top bar: builder and act, king HP, gold and lumber, menu.
    this.window(2, 1, 476, 23);
    this.text(8, 8, `${actLabel(run)} ${upper(D.builders[run.builder]?.name ?? '?', 10)}`, GOLD).setInteractive().on('pointerover', () => this.setInfo(this.actInfo()));
    const max = kingMax(run, D);
    const bar = this.keep(this.add.graphics());
    bar.fillStyle(0x000000, 0.7).fillRect(176, 10, 60, 6);
    bar.fillStyle(0x60a0ff, 1).fillRect(177, 11, Math.ceil(58 * Math.max(0, run.army.king.hp / max)), 4);
    this.text(140, 8, 'KING');
    this.text(240, 8, `${Math.round(run.army.king.hp)}/${max}`);
    this.keep(this.add.image(320, 7, 'icon-coin').setOrigin(0, 0));
    this.text(330, 8, `${me.gold}`);
    this.keep(this.add.image(370, 7, 'icon-log').setOrigin(0, 0));
    this.text(380, 8, `${me.lumber}`);
    this.button(426, 4, 48, run.journey ? 'HOME' : 'MENU', () => run.journey ? this.showStart() : this.toTitle());

    // The act map: row 1 at the bottom, the boss on top.
    this.window(MAP.x, MAP.y, MAP.w, MAP.h);
    const rows = run.map.rows;
    const step = (MAP.h - 2 * 22) / Math.max(1, rows.length - 1);
    const pos = (n: MapNode) => ({
      x: Math.round(MAP.x + (MAP.w * (n.col + 1)) / (rows[n.row - 1]!.length + 1)),
      y: Math.round(MAP.y + MAP.h - 22 - (n.row - 1) * step),
    });
    const options = reachable(run);
    const visited = new Set(run.visited);
    const at = currentNode(run);
    const lines = this.keep(this.add.graphics());
    for (const row of rows) {
      for (const n of row) {
        const a = pos(n);
        for (const id of n.next) {
          const t = rows.flat().find((m) => m.id === id)!;
          const b = pos(t);
          const taken = visited.has(n.id) && visited.has(t.id);
          const open = at?.id === n.id && options.some((o) => o.id === t.id);
          lines.lineStyle(open ? 2 : 1, open ? GOLD : taken ? 0xffffff : 0x5a5a90, open || taken ? 1 : 0.8).lineBetween(a.x, a.y, b.x, b.y);
        }
      }
    }
    this.focus = Math.min(this.focus, Math.max(0, options.length - 1));
    const frames = new Map<string, Phaser.GameObjects.Image>();
    for (const row of rows) {
      for (const n of row) {
        const { x, y } = pos(n);
        const canGo = options.some((o) => o.id === n.id);
        const frame = this.keep(this.add.image(x, y, panelTexture(this, NODE, NODE, n.id === at?.id ? 'slotActive' : 'slot')).setInteractive({ useHandCursor: canGo }));
        const icon = this.keep(this.add.image(x, y, `node-${n.kind}`));
        if (visited.has(n.id) && n.id !== at?.id) {
          frame.setAlpha(0.5);
          icon.setAlpha(0.5);
        } else if (!canGo && n.id !== at?.id) {
          icon.setAlpha(0.8);
        }
        if (canGo) this.pulses.push(this.tweens.add({ targets: icon, scale: 1.15, duration: 500, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' }));
        frames.set(n.id, frame);
        bindPress(frame, {
          onClick: () => canGo && run.status === 'map' && this.go(n),
          onHover: (over) => {
            if (!over) return;
            if (canGo) this.setFocus(options.indexOf(options.find((o) => o.id === n.id)!), options, frames);
            else this.setInfo(this.nodeInfo(n));
          },
        });
      }
    }

    this.drawSide();
    if (run.status === 'map' && options.length) {
      this.setFocus(this.focus, options, frames);
      this.keys.LEFT = () => this.setFocus(this.focus - 1, options, frames);
      this.keys.RIGHT = () => this.setFocus(this.focus + 1, options, frames);
      this.keys.ENTER = this.keys.SPACE = () => this.go(options[this.focus]!);
    }
    this.keys.ESC = () => run.journey ? this.showStart() : this.toTitle();
  }

  /** The act's region and the run's difficulty, for the side panel. */
  private actInfo(): string {
    const run = this.run!;
    const diff = DIFFICULTIES[run.difficulty];
    return `${actLabel(run)}: ${upper(actStory(run.act)?.name ?? 'THE ROAD')}${diff?.text ? `\n${upper(diff.name)}: ${diff.text}` : ''}`;
  }

  private setFocus(i: number, options: MapNode[], frames: Map<string, Phaser.GameObjects.Image>): void {
    if (!options.length) return;
    this.focus = (i + options.length) % options.length;
    options.forEach((o, j) => frames.get(o.id)?.setTexture(panelTexture(this, NODE, NODE, j === this.focus ? 'slotHover' : 'slot')));
    this.setInfo(this.nodeInfo(options[this.focus]!));
  }

  private nodeInfo(n: MapNode): string {
    const run = this.run!;
    const data = runData(run, D);
    const wave = (w: number) => upper(data.units[data.waves[w - 1]?.creep ?? '']?.name ?? '?');
    // Only fights advance the waves: a node's waves are known once it is the next step (the boss always).
    const next = n.kind === 'boss' || reachable(run).some((o) => o.id === n.id);
    const w = next ? nodeWaves(run, n) : null;
    const waves = w ? (w[0] === w[1] ? `WAVE ${w[0]}: ${wave(w[0])}` : `WAVES ${w[0]}-${w[1]}: ${wave(w[0])}, ${wave(w[1])}`) : `NEXT FIGHT FROM WAVE ${run.wave}`;
    const mission = w && missionAt(run, w[0]);
    if (mission) {
      const suffix = n.kind === 'elite' ? ' / ' + upper(AFFIXES[n.affix ?? '']?.name ?? 'ELITE') : '';
      return mission.title + suffix + '\n' + mission.objective + '\n' + waves;
    }
    switch (n.kind) {
      case 'battle':
        return `BATTLE\n${waves}\nREWARD: A FIGHTER`;
      case 'elite': {
        const affix = n.affix && Object.hasOwn(AFFIXES, n.affix) ? AFFIXES[n.affix]! : null;
        return `ELITE: ${upper(affix?.name ?? '?')}\n${affix?.text ?? ''}\n${waves}\nREWARD: A STRONGER FIGHTER AND A RELIC`;
      }
      case 'boss':
        return inFinale(run) ? `THE LAST BATTLE\n${waves}\nNO GUARD STANDS BY THE KING HERE` : `BOSS\n${waves}\nWIN IT TO CLEAR THE ACT`;
      case 'shop':
        return 'SHOP\nSPEND LUMBER ON RELICS, HEALING AND FIGHTERS';
      case 'rest':
        return 'REST\nHEAL THE KING OR TRAIN ONE MORE WISP';
      case 'treasure':
        return 'TREASURE\nPICK ONE OF TWO RELICS';
      case 'event':
        return 'EVENT\nSOMEONE ON THE ROAD, AND A CHOICE TO MAKE';
    }
  }

  /** Side panel text, wrapped to its width. */
  private setInfo(s: string): void {
    const lines = s.split('\n').flatMap(l => wrap(l, 19));
    if (this.info) {
      this.info.setText(lines.join('\n')).setLineSpacing(lines.length > 6 ? 1 : 3).setScale(1);
      const available = SIDE.y + SIDE.h - 6 - this.info.y;
      if (this.info.height > available) this.info.setScale(available / this.info.height);
    }
  }

  private drawSide(): void {
    const run = this.run!;
    const me = run.army.players[0]!;
    const { x, y, w } = SIDE;
    this.window(x, y, w, SIDE.h);
    this.text(x + 8, y + 7, `ROSTER ${me.fighters.length}/${ROSTER_CAP}`, GOLD);
    me.fighters.forEach((id, i) => {
      const face = this.keep(this.add.image(x + 8 + (i % 5) * 32, y + 18 + Math.floor(i / 5) * 32, facesetKey(id)).setOrigin(0, 0).setScale(0.75).setInteractive());
      bindPress(face, { onClick: () => this.setInfo(this.fighterInfo(id)), onHover: (over) => over && this.setInfo(this.fighterInfo(id)) });
    });
    this.text(x + 8, y + 86, `RELICS ${run.relics.length}${run.curses.length ? `  CURSES ${run.curses.length}` : ''}`, GOLD);
    // Relics, then curses, as small icons: a full run carries a few rows of them.
    const carried = [
      ...run.relics.map((id) => ({ icon: 'icon-relic', def: relicDef(id), id })),
      ...run.curses.map((id) => ({ icon: 'icon-curse', def: curseDef(id), id })),
    ];
    carried.forEach(({ icon, def, id }, i) => {
      const img = this.keep(this.add.image(x + 8 + (i % 9) * 17, y + 97 + Math.floor(i / 9) * 17, icon).setOrigin(0, 0).setScale(2 / 3).setInteractive());
      const info = def ? `${upper(def.name)}\n${def.text}` : id;
      bindPress(img, { onClick: () => this.setInfo(info), onHover: (over) => over && this.setInfo(info) });
    });
    const marker = run.journey ? 'PIP R' + (run.journey.rank + 1) : 'WISPS ' + me.workers;
    this.text(x + 8, y + 148, `UNITS ${run.army.units.length}  ${marker}`, DIM);
    this.info = this.text(x + 8, y + 161, '');
    this.setInfo(run.status === 'map' ? (TOUCH ? 'TAP A GLOWING NODE' : 'PICK A GLOWING NODE (ARROWS, ENTER)') : '');
  }

  private fighterInfo(id: string): string {
    return this.fighterLines(id).join('\n');
  }

  /** What a fighter is and can do: stats, reach and every ability by name. */
  private fighterLines(id: string): string[] {
    const u = runData(this.run!, D).units[id]!;
    const from = builderOf(id);
    return [
      upper(u.name),
      `T${fighterTier(D, id)} ${upper(from?.name ?? '')} ${u.goldCost ?? 0} GOLD`,
      `${u.hp} HP  ${u.attack.damage[0]}-${u.attack.damage[1]} DMG`,
      `${ATTACK_INFO[u.attack.type].name} ${reachText(u.attack.range)}`,
      `${ARMOR_INFO[u.armorType].name} ARMOR`,
      ...(u.abilities ?? []).map((a) => `${upper(a.name)}: ${describeAbility(a)}`),
    ];
  }

  private go(node: MapNode): void {
    const next = enterNode(this.run!, D, node.id);
    if (next === this.run) return sfx(this, 'error');
    sfx(this, 'click');
    this.run = next;
    saveRun(next);
    if (next.status !== 'battle') return this.showRun();
    this.beginEncounter();
  }

  private beginEncounter(): void {
    const next = this.run!;
    const node = currentNode(next)!;
    const mission = missionAt(next, nodeWaves(next, node)?.[0]);
    if (mission && this.tellOnce('mission-' + node.id, [mission.speaker], () => this.toBattle())) return;
    // The act's boss has a word first.
    if (next.watch || node.kind !== 'boss' || !this.tellOnce(`boss-${next.act}`, actStory(next.act)?.boss, () => this.toBattle())) this.toBattle();
  }

  private toBattle(): void {
    this.scene.start('battle', { campaign: this.run });
  }

  // ---- overlays ---------------------------------------------------------------

  /** A started battle that was left (reload, closed app): it starts over from the node's beginning. */
  private battleOverlay(): void {
    const node = currentNode(this.run!);
    const depth = OVERLAY_DEPTH;
    this.blocker(depth);
    this.window(120, 90, 240, 76, depth);
    this.text(136, 100, `${node ? NODE_NAME[node.kind] : 'BATTLE'} AHEAD`, GOLD, depth);
    this.text(136, 114, 'THE NODE STARTS OVER\nFROM ITS FIRST WAVE.', DIM, depth);
    this.button(136, 142, 100, 'FIGHT!', () => this.beginEncounter(), depth);
    this.button(244, 142, 100, 'MENU', () => this.toTitle(), depth);
    this.keys.ENTER = this.keys.SPACE = () => this.beginEncounter();
    this.keys.ESC = () => this.toTitle();
  }

  /** Up to four cards in a row; click, number keys or arrows + Enter pick one. */
  private cards(
    y: number,
    w: number,
    h: number,
    count: number,
    draw: (i: number, x: number, y: number) => void,
    pick: (i: number) => void,
    enabled: (i: number) => boolean = () => true,
  ): void {
    const depth = OVERLAY_DEPTH + 1;
    const gap = 8;
    const x0 = Math.round((VIEW_W - (count * w + (count - 1) * gap)) / 2);
    const frames: Phaser.GameObjects.Image[] = [];
    for (let i = 0; i < count; i++) {
      const x = x0 + i * (w + gap);
      const frame = this.keep(this.add.image(x, y, panelTexture(this, w, h, 'slot')).setOrigin(0, 0).setDepth(depth).setInteractive({ useHandCursor: true }));
      if (!enabled(i)) frame.setAlpha(0.5);
      bindPress(frame, { onClick: () => pick(i), onHover: (over) => over && setFocus(i) });
      frames.push(frame);
      draw(i, x, y);
      if (!TOUCH && count > 1) this.text(x + w - 12, y + 4, String(i + 1), DIM, depth + 1);
    }
    const setFocus = (i: number) => {
      this.cardFocus = (i + count) % count;
      frames.forEach((f, j) => f.setTexture(panelTexture(this, w, h, j === this.cardFocus ? 'slotHover' : 'slot')));
    };
    setFocus(Math.min(this.cardFocus, count - 1));
    this.keys.LEFT = () => setFocus(this.cardFocus - 1);
    this.keys.RIGHT = () => setFocus(this.cardFocus + 1);
    this.keys.ENTER = this.keys.SPACE = () => pick(this.cardFocus);
    (['ONE', 'TWO', 'THREE', 'FOUR'] as const).slice(0, count).forEach((k, i) => (this.keys[k] = () => pick(i)));
  }

  private fighterCard(id: string, x: number, y: number, w: number, depth: number): void {
    const u = runData(this.run!, D).units[id]!;
    const own = builderOf(id)?.id === this.run!.builder;
    this.keep(this.add.image(x + Math.round((w - 38) / 2), y + 8, facesetKey(id)).setOrigin(0, 0).setDepth(depth));
    const lines = [
      { s: upper(u.name, 14), c: 0xffffff },
      // Own builder in gold, others in blue.
      { s: `T${fighterTier(D, id)} ${upper(builderOf(id)?.name ?? '', 9)}`, c: own ? GOLD : 0x98c8ff },
      { s: `COST ${u.goldCost ?? 0} GOLD`, c: DIM },
      { s: `${ATTACK_INFO[u.attack.type].name} ATTACK`, c: ATTACK_INFO[u.attack.type].color },
      { s: reachText(u.attack.range), c: 0xffffff },
      { s: `${ARMOR_INFO[u.armorType].name} ARMOR`, c: ARMOR_INFO[u.armorType].color },
      { s: `${u.hp} HP`, c: 0xffffff },
      { s: `${u.attack.damage[0]}-${u.attack.damage[1]} DAMAGE`, c: 0xffffff },
      ...(u.abilities ?? []).slice(0, 2).map((a) => ({ s: describeAbility(a).slice(0, 14), c: 0x80ff90 })),
    ];
    lines.forEach((l, i) => this.text(x + 6, y + 50 + i * 11, l.s, l.c, depth));
  }

  private relicCard(id: string, x: number, y: number, depth: number): void {
    const r = relicDef(id);
    const [rarity, color] = RARITY[r?.rarity ?? 'common']!;
    this.keep(this.add.image(x + 8, y + 8, 'icon-relic').setOrigin(0, 0).setDepth(depth));
    this.text(x + 36, y + 10, rarity, color, depth);
    this.text(x + 6, y + 40, upper(r?.name ?? id, 14), GOLD, depth);
    this.text(x + 6, y + 54, wrap(r?.text ?? '', 14).join('\n'), 0xffffff, depth);
  }

  private rewardOverlay(): void {
    const run = this.run!;
    const reward = run.rewards[0]!;
    const depth = OVERLAY_DEPTH;
    const start = reward.kind === 'draft' && run.army.players[0]!.fighters.length === 0;
    this.blocker(depth);
    const h = reward.kind === 'draft' ? 168 : 130;
    this.window(40, 30, 400, h + 60, depth);
    const title = start ? 'CHOOSE YOUR FIRST FIGHTER' : reward.kind === 'draft' ? 'CHOOSE A FIGHTER' : 'CHOOSE A RELIC';
    this.text(56, 40, title, GOLD, depth);
    const full = reward.kind === 'draft' && run.army.players[0]!.fighters.length >= ROSTER_CAP;
    if (full) this.text(56, 52, 'ROSTER FULL: YOU WILL DROP ONE', BAD, depth);
    else if (run.journey?.report) this.text(56, 52, run.journey.report, 0x96edc1, depth);
    // Three cards fit. Keep the page and focus when inspecting or cancelling.
    const pages = Math.ceil(reward.options.length / 3);
    const offset = Math.min(this.rewardPage, pages - 1) * 3;
    const ids = reward.options.slice(offset, offset + 3);
    const changePage = () => {
      this.rewardPage = (this.rewardPage + 1) % pages;
      this.cardFocus = 0;
      this.showRun();
    };
    this.cards(
      62, 120, h, ids.length,
      (i, x, y) => reward.kind === 'draft' ? this.fighterCard(ids[i]!, x, y, 120, depth + 2) : this.relicCard(ids[i]!, x, y, depth + 2),
      (i) => full ? this.replaceOverlay(offset + i) : this.take(chooseReward(run, D, offset + i)),
    );
    const bottom = 62 + h + 4;
    this.button(50, bottom, 105, TOUCH ? 'ARMY' : 'ARMY (UP)', () => this.inspectArmy(), depth + 2);
    this.keys.UP = () => this.inspectArmy();
    if (pages > 1) {
      this.button(312, bottom, 118, `MORE ${this.rewardPage + 1}/${pages}${TOUCH ? '' : ' (DN)'}`, changePage, depth + 2);
      this.keys.DOWN = changePage;
    }
    if (!start) {
      const label = reward.kind === 'draft' ? `SKIP (+${skipLumber(run)} WOOD)` : 'SKIP';
      this.button(162, bottom, 144, label, () => this.take(chooseReward(run, D, null)), depth + 2);
      this.keys.S = () => this.take(chooseReward(run, D, null));
    }
    // Put the window aside to look at the map and the roster underneath.
    const hide = () => {
      this.rewardHidden = true;
      this.showRun();
    };
    this.button(348, 35, 86, TOUCH ? 'HIDE' : 'HIDE (ESC)', hide, depth + 2);
    this.keys.ESC = hide;
  }

  /** The reward waits while the map and the roster panel are free to look at (hover a face for its stats). */
  private rewardAside(): void {
    const back = () => {
      this.rewardHidden = false;
      this.showRun();
    };
    // Top left of the map, clear of the boss node in the middle.
    this.button(MAP.x + 6, MAP.y + 6, 96, TOUCH ? 'PICK' : 'PICK (ESC)', back, OVERLAY_DEPTH);
    this.setInfo(TOUCH ? 'TAP A FACE FOR ITS STATS' : 'HOVER A FACE FOR ITS STATS');
    this.keys.ESC = this.keys.ENTER = this.keys.SPACE = this.keys.UP = back;
  }

  /** Read-only snapshot. Returning doesn't consume or reroll a reward. */
  private inspectArmy(): void {
    this.clear();
    const run = this.run!;
    const data = runData(run, D);
    const me = run.army.players[0]!;
    const units = run.army.units;
    const back = () => this.showRun();
    this.window(2, 2, 476, 266);
    this.text(12, 12, `FORMATION   ${units.length} DEPLOYED   ${me.gold} GOLD`, GOLD);
    this.button(364, 7, 104, 'BACK', back);
    const grid = this.keep(this.add.graphics());
    for (let row = 0; row < LANE.gridRows; row++) {
      for (let col = 0; col < LANE.gridCols; col++) {
        grid.fillStyle((row + col) % 2 ? 0x262e53 : 0x303f65).fillRect(12 + 21 * col, 32 + 21 * row, 20, 20);
      }
    }
    this.text(236, 32, 'BUILD ROSTER', GOLD);
    const detail = this.text(236, 148, '');
    const cursor = this.keep(this.add.graphics());
    const entries = [
      ...me.fighters.map((id, i) => ({ id, x: 236 + i % 5 * 46, y: 46 + Math.floor(i / 5) * 44, size: 38, pip: false })),
      ...[...units].sort((a, b) => a.row - b.row || a.col - b.col).map(u => ({ id: u.def, x: 12 + u.col * 21, y: 32 + u.row * 21, size: 20, pip: !!u.pip })),
    ];
    let current = 0;
    const focus = (i: number) => {
      if (!entries.length) return;
      current = (i + entries.length) % entries.length;
      const { x, y, size, id, pip } = entries[current]!;
      const u = data.units[id]!;
      cursor.clear().lineStyle(2, GOLD).strokeRect(x - 1, y - 1, size + 2, size + 2);
      const n = units.filter(v => v.def === id).length;
      const rank = pip ? run.journey?.rank ?? 0 : 0;
      detail.setText([
        (pip ? 'PIP / ' : '') + upper(u.name, 20),
        `${n} PLACED   ${u.goldCost ?? 0} GOLD`,
        `${u.hp + PIP_VETERAN.hp * rank} HP   ${u.attack.damage.map(d => d + PIP_VETERAN.damage * rank).join('-')} DMG`,
        ATTACK_INFO[u.attack.type].name + ' / ' + ARMOR_INFO[u.armorType].name + '  ' + reachText(u.attack.range),
        ...(u.abilities ?? []).slice(0, 2).map(a => upper(describeAbility(a), 28)),
      ].join('\n'));
    };
    entries.forEach(({ x, y, size, id, pip }, i) => {
      const face = this.keep(this.add.image(x, y, facesetKey(id)).setOrigin(0, 0).setDisplaySize(size, size).setInteractive());
      if (pip) grid.lineStyle(1, GOLD).strokeRect(x - 1, y - 1, size + 2, size + 2);
      bindPress(face, { onClick: () => focus(i), onHover: over => over && focus(i) });
    });
    focus(0);
    const map = run.returnTo === 'act' ? nextAct({ ...run, status: 'act' }, 0) : { ...run, status: 'map' as const };
    const fights = reachable(map).flatMap(n => nodeWaves(map, n) ?? []);
    const enemies = [...new Set(fights)].map(w => upper(data.units[data.waves[w - 1]!.creep]!.name));
    this.text(12, 230, enemies.length ? 'AHEAD  ' + enemies.join(' / ') : 'NEXT STOP  ' + [...new Set(reachable(map).map(n => NODE_NAME[n.kind]))].join(' / '), DIM);
    this.text(12, 246, TOUCH ? 'TAP A PORTRAIT TO INSPECT' : 'LEFT / RIGHT TO INSPECT    ENTER TO RETURN', GOLD);
    this.keys = { LEFT: () => focus(current - 1), RIGHT: () => focus(current + 1), ENTER: back, SPACE: back, ESC: back, UP: back };
  }

  /**
   * Full roster: which fighter makes room (its built units stay on the grid). The pointed-at fighter's
   * stats stand next to the new one's; picking one asks once more before it is dropped.
   */
  private replaceOverlay(pick: number, selected = 0): void {
    const run = this.run!;
    const me = run.army.players[0]!;
    const fresh = run.rewards[0]!.options[pick]!;
    const depth = OVERLAY_DEPTH + 20;
    this.blocker(depth);
    this.window(20, 22, 440, 230, depth);
    this.text(34, 32, `DROP ONE FOR ${upper(runData(run, D).units[fresh]!.name, 18)}`, GOLD, depth);
    this.text(34, 44, 'BUILT ONES STAY ON THE GRID.', DIM, depth);
    this.button(352, 30, 96, TOUCH ? 'CANCEL' : 'CANCEL (ESC)', () => this.showRun(), depth);
    // Left: the roster, and under it the new fighter. Right: the fighter pointed at.
    const lines = (id: string, width: number) => this.fighterLines(id).flatMap((l) => wrap(l, width)).join('\n');
    this.text(34, 166, 'NEW', 0x80ff90, depth);
    this.text(34, 178, lines(fresh, 27), 0xffffff, depth).setLineSpacing(1);
    this.text(266, 58, 'DROP?', BAD, depth);
    const detail = this.text(266, 70, '', 0xffffff, depth).setLineSpacing(1);
    const outline = this.keep(this.add.graphics().setDepth(depth + 1));
    const select = (i: number) => {
      selected = (i + me.fighters.length) % me.fighters.length;
      outline.clear().lineStyle(2, GOLD).strokeRect(33 + selected % 5 * 44, 57 + Math.floor(selected / 5) * 50, 40, 40);
      detail.setText(lines(me.fighters[selected]!, 23));
    };
    const ask = () => this.confirmDrop(pick, selected);
    select(selected);
    me.fighters.forEach((id, i) => {
      const x = 34 + (i % 5) * 44;
      const y = 58 + Math.floor(i / 5) * 50;
      const face = this.keep(this.add.image(x, y, facesetKey(id)).setOrigin(0, 0).setDepth(depth).setInteractive({ useHandCursor: true }));
      this.text(x, y + 40, upper(D.units[id]!.name, 5), 0xffffff, depth);
      bindPress(face, { onClick: () => { select(i); ask(); }, onHover: over => over && select(i) });
    });
    this.keys = { ESC: () => this.showRun(), LEFT: () => select(selected - 1), RIGHT: () => select(selected + 1), UP: () => select(selected - 5), DOWN: () => select(selected + 5), ENTER: ask, SPACE: ask };
  }

  /** Last word before a fighter leaves the roster; keeping it is the default. */
  private confirmDrop(pick: number, selected: number): void {
    const run = this.run!;
    const data = runData(run, D);
    const old = run.army.players[0]!.fighters[selected]!;
    const fresh = run.rewards[0]!.options[pick]!;
    const depth = OVERLAY_DEPTH + 40;
    const back = () => {
      this.showRun();
      this.replaceOverlay(pick, selected);
    };
    const drop = () => this.take(chooseReward(run, D, pick, old));
    this.blocker(depth);
    this.window(100, 92, 280, 86, depth);
    this.text(114, 102, `DROP ${upper(data.units[old]!.name, 22)}?`, BAD, depth);
    this.text(114, 114, `${upper(data.units[fresh]!.name, 22)} TAKES ITS PLACE.`, 0xffffff, depth);
    this.text(114, 126, 'BUILT ONES STAY ON THE GRID.', DIM, depth);
    const buttons = [this.button(132, 148, 96, 'KEEP', back, depth), this.button(252, 148, 96, 'DROP', drop, depth)];
    let focus = 0;
    const setFocus = (i: number) => {
      focus = (i + buttons.length) % buttons.length;
      buttons.forEach((b, j) => b.setActive(j === focus));
    };
    setFocus(0);
    this.keys = { ESC: back, LEFT: () => setFocus(focus - 1), RIGHT: () => setFocus(focus + 1), ENTER: () => (focus ? drop() : back()), SPACE: () => (focus ? drop() : back()) };
  }

  private take(next: RunState): void {
    if (next === this.run) return sfx(this, 'error');
    sfx(this, 'upgrade');
    this.rewardPage = this.cardFocus = 0;
    this.rewardHidden = false;
    this.commit(next);
  }

  private shopOverlay(): void {
    const run = this.run!;
    const depth = OVERLAY_DEPTH;
    this.blocker(depth);
    this.window(30, 36, 420, 196, depth);
    this.text(46, 46, 'SHOP', GOLD, depth);
    this.keep(this.add.image(100, 45, 'icon-log').setOrigin(0, 0).setDepth(depth));
    this.text(110, 46, `${run.army.players[0]!.lumber} LUMBER`, 0xffffff, depth);
    const w = 96;
    const lumber = run.army.players[0]!.lumber;
    const offerText = (o: ShopOffer): [string, string] =>
      o.kind === 'relic'
        ? [upper(relicDef(o.relic)?.name ?? o.relic), relicDef(o.relic)?.text ?? '']
        : o.kind === 'heal'
          ? ['HEALING', `KING +${Math.round(SHOP_HEAL * 100)}% HP`]
          : ['RECRUIT', 'CHOOSE A FIGHTER'];
    // The offers as cards; lifting a curse (always the last offer) is a button below them.
    const cleanse = run.shop.findIndex((o) => o.kind === 'cleanse');
    this.cards(
      62,
      w,
      134,
      cleanse < 0 ? run.shop.length : cleanse,
      (i, x, y) => {
        const o = run.shop[i]!;
        const [name, text] = offerText(o);
        const d = depth + 2;
        this.keep(this.add.image(x + 6, y + 6, o.kind === 'relic' ? 'icon-relic' : o.kind === 'heal' ? 'btn-hp' : 'node-battle').setOrigin(0, 0).setDepth(d));
        // Long relic names take two lines.
        const nameLines = wrap(name, CARD_TEXT.width);
        this.text(x + 6, y + 36, nameLines.join('\n'), GOLD, d);
        this.text(x + 6, y + 40 + nameLines.length * 11, wrap(text, CARD_TEXT.width).join('\n'), 0xffffff, d);
        if (o.sold) this.text(x + 6, y + 116, 'SOLD', DIM, d);
        else {
          this.keep(this.add.image(x + 6, y + 115, 'icon-log').setOrigin(0, 0).setDepth(d));
          this.text(x + 16, y + 116, `${o.price}`, lumber >= o.price ? 0xffffff : BAD, d);
        }
      },
      (i) => this.take(shopBuy(run, D, i)),
      (i) => !run.shop[i]!.sold && lumber >= run.shop[i]!.price,
    );
    // Leaving is final, so Esc (the reflex for "back") only goes to the menu; the run stays in the shop.
    const offer = run.shop[cleanse];
    if (offer) {
      const curse = curseDef(run.curses[0] ?? '');
      const label = offer.sold ? 'CURSE LIFTED' : `LIFT ${upper(curse?.name ?? 'A CURSE', 14)}: ${offer.price}`;
      this.button(46, 204, 224, label, () => this.take(shopBuy(run, D, cleanse)), depth + 2).setEnabled(!offer.sold && lumber >= offer.price);
    }
    this.button(offer ? 314 : VIEW_W / 2 - 50, 204, 100, TOUCH ? 'LEAVE' : 'LEAVE (S)', () => this.take(leaveShop(run)), depth + 2);
    this.keys.S = () => this.take(leaveShop(run));
    this.keys.ESC = () => this.toTitle();
  }

  private restOverlay(): void {
    const run = this.run!;
    const depth = OVERLAY_DEPTH;
    const me = run.army.players[0]!;
    this.blocker(depth);
    this.window(100, 50, 280, 170, depth);
    this.text(116, 60, 'REST BY THE FIRE', GOLD, depth);
    const max = kingMax(run, D);
    const share = restHeal(run);
    const healTo = Math.round(Math.min(max, run.army.king.hp + Math.round(max * share)));
    const train = me.workers < D.rules.maxWorkers ? 'ONE MORE WISP GATHERS LUMBER' : `WISPS MAXED: +${D.rules.workerCost} GOLD`;
    const options: [string, string, string][] = [
      ['btn-regen', 'HEAL', `KING +${Math.round(share * 100)}% HP (${Math.round(run.army.king.hp)} TO ${healTo})`],
      ['btn-worker', 'TRAIN', train],
    ];
    this.cards(
      78,
      120,
      126,
      2,
      (i, x, y) => {
        const [icon, name, text] = options[i]!;
        this.keep(this.add.image(x + 6, y + 6, icon).setOrigin(0, 0).setDepth(depth + 2));
        this.text(x + 6, y + 38, name, GOLD, depth + 2);
        this.text(x + 6, y + 52, wrap(text, 13).join('\n'), 0xffffff, depth + 2);
      },
      (i) => this.take(rest(run, D, i === 0 ? 'heal' : 'train')),
    );
  }

  /** An event: the scene and its choices, then what came of the one taken. */
  private eventOverlay(): void {
    const run = this.run!;
    const def = eventDef(run.event?.id ?? '');
    const depth = OVERLAY_DEPTH;
    this.blocker(depth);
    this.window(40, 24, 400, 222, depth);
    this.text(56, 34, upper(def?.name ?? 'ON THE ROAD'), GOLD, depth);
    if (def) this.keep(this.add.image(56, 50, facesetKey(def.face)).setOrigin(0, 0).setDepth(depth));
    const result = run.event?.result;
    this.text(104, 50, wrap(result ?? def?.text ?? '', SCENE_TEXT.width).join('\n'), result === undefined ? 0xffffff : 0xadeccf, depth);
    if (!def || result !== undefined) {
      const leave = () => this.take(leaveEvent(run));
      this.button(VIEW_W / 2 - 50, 218, 100, 'CONTINUE', leave, depth + 2);
      this.keys.ENTER = this.keys.SPACE = leave;
      return;
    }
    const w = 120;
    this.cards(
      116,
      w,
      122,
      def.choices.length,
      (i, x, y) => {
        const c = def.choices[i]!;
        this.text(x + 6, y + 8, c.label, GOLD, depth + 2);
        this.text(x + 6, y + 24, wrap(c.text, CHOICE_TEXT.width).join('\n'), 0xffffff, depth + 2);
      },
      (i) => {
        const next = chooseEvent(run, D, i);
        // A choice that starts a fight goes straight into it.
        if (next.status !== 'battle') return this.take(next);
        sfx(this, 'click');
        this.run = next;
        saveRun(next);
        this.beginEncounter();
      },
      (i) => !def.choices[i]!.can || def.choices[i]!.can!(run, D),
    );
  }

  /** An act's boss has fallen and its rewards are taken: a breath before the next map. */
  private actOverlay(): void {
    const run = this.run!;
    if (this.tellOnce(`cleared-${run.act}`, actStory(run.act)?.cleared, () => this.showRun())) return;
    const last = run.act >= pack().acts;
    const depth = OVERLAY_DEPTH;
    this.blocker(depth);
    const fork = pack().story?.fork;
    if (run.journey && fork?.after === run.act) {
      this.window(12, 38, 456, 190, depth);
      this.text(240, 52, fork.title, GOLD, depth).setOrigin(0.5, 0).setScale(2);
      this.text(240, 76, 'ACT CLEARED / PIP +150 HP AND +15 DAMAGE', DIM, depth).setOrigin(0.5, 0);
      this.cards(100, 208, 100, fork.choices.length, (i, x, y) => {
        const c = fork.choices[i]!;
        this.text(x + 10, y + 14, c.label, GOLD, depth + 2);
        this.text(x + 10, y + 36, wrap(c.benefit, 23).join('\n'), 0xffffff, depth + 2);
      }, i => this.take(nextAct(run, i)));
      this.keys.ESC = () => this.toTitle();
      return;
    }
    this.window(100, 70, 280, 120, depth);
    this.keep(this.add.bitmapText(VIEW_W / 2, 92, FONT, `ACT ${run.act} CLEARED!`).setOrigin(0.5).setScale(2).setTint(0xffd060).setDepth(depth));
    const ahead = actStory(run.act + 1)?.name;
    const lines = [`THE KING RESTED: +${Math.round((ACT_HEAL + runMods(run).actHeal) * 100)}% HP`, ...(run.journey ? ['PIP +150 HP AND +15 DAMAGE'] : []), ahead ? `AHEAD: ${upper(ahead)}` : last ? 'ONE BATTLE IS LEFT.' : 'THE ROAD GOES ON.'];
    this.keep(this.add.bitmapText(VIEW_W / 2, 124, FONT, lines.join('\n')).setOrigin(0.5).setCenterAlign().setLineSpacing(3).setTint(DIM).setDepth(depth));
    const go = () => this.take(nextAct(run));
    this.button(VIEW_W / 2 - 60, 156, 120, last ? 'TO THE FINALE' : `TO ACT ${run.act + 1}`, go, depth + 2);
    this.keys.ENTER = this.keys.SPACE = go;
    this.keys.ESC = () => this.toTitle();
  }

  private showEnd(): void {
    this.clear();
    const run = this.run!;
    const won = run.status === 'won';
    const demo = pack().id === 'demo';
    music(this, won ? 'won' : 'lost');
    // The run is over: nothing left to continue.
    clearRun();
    this.keep(this.add.bitmapText(VIEW_W / 2, 50, FONT, won ? (demo ? 'ACT CLEARED!' : 'VICTORY!') : 'THE KING HAS FALLEN').setOrigin(0.5).setScale(2).setTint(won ? 0xffd060 : BAD));
    const me = run.army.players[0]!;
    const node = currentNode(run);
    const hard = run.difficulty ? `, ${upper(DIFFICULTIES[run.difficulty]?.name ?? '')}` : '';
    const lines = [
      `${upper(D.builders[run.builder]?.name ?? '?')}, ${actLabel(run)}${node && !won ? `, ROW ${node.row}` : ''}${hard}`,
      '',
      `WAVES CLEARED  ${run.stats.waves}`,
      `NODES          ${run.stats.nodes}`,
      `ELITES BEATEN  ${run.stats.elites}`,
      `BOSSES BEATEN  ${run.stats.bosses}`,
      `LEAKS          ${run.stats.leaks}`,
      `ROSTER         ${me.fighters.length}`,
      `RELICS         ${run.relics.length}`,
      `RENOWN EARNED  ${lastSettlement()?.renown ?? 0}`,
      '',
      run.journey ? 'VILLAGE SERVICES OPEN  ' + (profile()?.meta.village ?? 0) : won ? (demo ? 'THE ROAD GOES ON IN THE FULL GAME.' : 'THE LONG ROAD ENDS HERE. WELL DONE!') : 'EVERY RUN TEACHES SOMETHING.',
    ];
    this.window(80, 68, 320, lines.length * 11 + 28);
    this.text(96, 79, lines.join('\n'));
    // The demo ends where the road goes on: one more button leads to the full game.
    const more = demo && won;
    if (more) this.button(VIEW_W / 2 - 170, 240, 120, 'THE FULL GAME', () => openLink(STORE_URL)).setActive(true);
    this.button(VIEW_W / 2 - (more ? 40 : 110), 240, 100, 'NEW RUN', () => this.showBuilders(!run.journey));
    const home = () => run.journey ? this.showStart() : this.toTitle();
    this.button(VIEW_W / 2 + (more ? 70 : 10), 240, 100, run.journey ? 'VILLAGE' : 'MENU', home);
    this.keys.ENTER = this.keys.SPACE = () => this.showBuilders(!run.journey);
    this.keys.ESC = home;
    if (!this.endingTold) {
      this.endingTold = true;
      const lines = [...endingStory(won)];
      const pick = run.journey?.decision;
      const ending = pick === undefined ? undefined : pack().story?.fork?.choices[pick]?.ending;
      if (won && ending) lines.splice(-1, 0, ending);
      this.dialog(lines, () => {});
    }
  }
}

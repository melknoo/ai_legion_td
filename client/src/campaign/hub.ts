import type Phaser from 'phaser';
import {
  DIFFICULTIES,
  LEGION_DATA as D,
  TALENT_BRANCHES,
  TALENT_TEXT,
  allAchievements,
  allRelics,
  allTalents,
  buyTalent,
  hasMeta,
  isFinale,
  pack,
  talentCost,
  talentLevel,
  type Profile,
  type TalentDef,
} from '@legion/shared';
import { sfx } from '../audio/sfx.ts';
import { VIEW_W } from '../layout.ts';
import { panelTexture } from '../ui/ff6Window.ts';
import type { TextButton } from '../ui/TextButton.ts';
import { TOUCH, bindPress } from '../ui/touch.ts';
import { profile, updateProfile } from './save.ts';

const GOLD = 0xfff080;
const DIM = 0xc0c8f0;
const BAD = 0xff7070;
const GOOD = 0x96edc1;

/** What the hub screens need from the campaign scene: its drawing helpers and key table. */
export interface HubView {
  /** The scene itself, to add game objects. */
  host: Phaser.Scene;
  clear(): void;
  keep<T extends { destroy(): void }>(o: T): T;
  text(x: number, y: number, s: string, color?: number, depth?: number): Phaser.GameObjects.BitmapText;
  window(x: number, y: number, w: number, h: number, depth?: number): void;
  button(x: number, y: number, w: number, label: string, onClick: () => void, depth?: number): TextButton;
  keys: Partial<Record<'LEFT' | 'RIGHT' | 'UP' | 'DOWN' | 'ENTER' | 'SPACE' | 'ESC', () => void>>;
}

const upper = (s: string, max = 99) => s.toUpperCase().slice(0, max);
/** Seconds as `3H 05M` / `12M`. */
export const playtime = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)}H ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}M` : `${Math.floor(s / 60)}M`);

function header(v: HubView, title: string, p: Profile): void {
  v.window(2, 1, 476, 23);
  v.text(8, 8, title, GOLD);
  v.text(472, 8, `RENOWN ${p.meta.renown}`, 0xffffff).setOrigin(1, 0);
}

/** The talent tree: three branches, bought level by level with renown. */
export function showTalents(v: HubView, back: () => void, focus = { col: 0, row: 0 }): void {
  const p = profile();
  if (!p) return back();
  v.clear();
  header(v, 'TALENTS', p);
  v.keys.ESC = back;
  if (!hasMeta()) {
    v.window(60, 80, 360, 70);
    v.text(VIEW_W / 2, 96, 'TALENTS ARE PART OF THE FULL GAME.', GOLD).setOrigin(0.5, 0);
    v.text(VIEW_W / 2, 112, `YOUR RENOWN (${p.meta.renown}) IS KEPT FOR THEM.`, DIM).setOrigin(0.5, 0);
    v.button(VIEW_W / 2 - 40, 160, 80, 'BACK', back);
    v.keys.ENTER = v.keys.SPACE = back;
    return;
  }
  const columns = TALENT_BRANCHES.map((b) => allTalents().filter((t) => t.branch === b));
  const colW = 156;
  const rowH = 17;
  const frames: Phaser.GameObjects.Image[][] = [];
  const at = (col: number, row: number): TalentDef | undefined => columns[col]?.[row];
  v.window(4, 152, 472, 70);
  const info = { name: v.text(16, 162, '', GOLD), text: v.text(16, 176, ''), level: v.text(16, 190, '', DIM), hint: v.text(16, 204, '', DIM) };

  const setFocus = (col: number, row: number) => {
    const c = (col + columns.length) % columns.length;
    const rows = columns[c]!.length;
    if (!rows) return;
    focus.col = c;
    focus.row = Math.min(rows - 1, (row + rows) % rows);
    frames.forEach((list, i) => list.forEach((f, j) => f.setTexture(panelTexture(v.host, colW - 4, rowH - 1, i === focus.col && j === focus.row ? 'slotHover' : 'slot'))));
    const t = at(focus.col, focus.row)!;
    const now = profile()!;
    const level = talentLevel(now, t.id);
    const cost = talentCost(now, t.id);
    info.name.setText(upper(t.name));
    info.text.setText(`EACH LEVEL: ${t.text}`);
    info.level.setText(`LEVEL ${level}/${t.costs.length}`);
    info.hint
      .setText(cost === null ? 'FULLY LEARNED' : now.meta.renown >= cost ? `NEXT LEVEL: ${cost} RENOWN${TOUCH ? '' : '  (ENTER)'}` : `NEXT LEVEL: ${cost} RENOWN. YOU HAVE ${now.meta.renown}`)
      .setTint(cost === null ? GOOD : now.meta.renown >= cost ? 0xffffff : BAD);
  };
  const buy = () => {
    const t = at(focus.col, focus.row);
    if (!t || !updateProfile((now) => buyTalent(now, t.id))) return sfx(v.host, 'error');
    sfx(v.host, 'upgrade');
    showTalents(v, back, focus);
  };

  columns.forEach((list, col) => {
    const x = 6 + col * colW;
    v.text(x + 4, 30, upper(TALENT_BRANCHES[col]!), GOLD);
    frames.push(
      list.map((t, row) => {
        const y = 42 + row * rowH;
        const frame = v.keep(v.host.add.image(x, y, panelTexture(v.host, colW - 4, rowH - 1, 'slot')).setOrigin(0, 0).setInteractive({ useHandCursor: true }));
        const level = talentLevel(p, t.id);
        const max = level >= t.costs.length;
        v.text(x + 5, y + 4, upper(t.name, TALENT_TEXT.name), level ? 0xffffff : DIM);
        v.text(x + colW - 9, y + 4, `${level}/${t.costs.length}`, max ? GOOD : level ? GOLD : DIM).setOrigin(1, 0);
        bindPress(frame, { onClick: () => (focus.col === col && focus.row === row ? buy() : setFocus(col, row)), onHover: (over) => over && setFocus(col, row) });
        return frame;
      }),
    );
  });
  setFocus(focus.col, focus.row);
  v.button(300, 232, 80, 'LEARN', buy);
  v.button(388, 232, 80, 'BACK', back);
  v.keys.LEFT = () => setFocus(focus.col - 1, focus.row);
  v.keys.RIGHT = () => setFocus(focus.col + 1, focus.row);
  v.keys.UP = () => setFocus(focus.col, focus.row - 1);
  v.keys.DOWN = () => setFocus(focus.col, focus.row + 1);
  v.keys.ENTER = v.keys.SPACE = buy;
}

const PAGES = ['runs', 'relics', 'feats'] as const;
type Page = (typeof PAGES)[number];

/** Totals and the last runs of the open slot; further pages list the relic collection and the achievements. */
export function showRecords(v: HubView, back: () => void, page: Page = 'runs'): void {
  const p = profile();
  if (!p) return back();
  v.clear();
  header(v, page === 'runs' ? 'RECORDS' : page === 'relics' ? 'RECORDS / RELICS' : 'RECORDS / ACHIEVEMENTS', p);
  const relics = allRelics();
  const found = relics.filter((r) => p.meta.seenRelics.includes(r.id)).length;
  const feats = allAchievements();
  const done = feats.filter((a) => p.meta.achievements.includes(a.id)).length;
  const to = (step: number) => showRecords(v, back, PAGES[(PAGES.indexOf(page) + step + PAGES.length) % PAGES.length]);
  const tab = (x: number, target: Page, label: string) => v.button(x, 244, 116, label, () => showRecords(v, back, target)).setActive(page === target);
  tab(8, 'runs', 'TOTALS');
  tab(128, 'relics', `RELICS ${found}/${relics.length}`);
  tab(248, 'feats', `FEATS ${done}/${feats.length}`);
  v.button(388, 244, 80, 'BACK', back);
  v.keys.LEFT = () => to(-1);
  v.keys.RIGHT = () => to(1);
  v.keys.ESC = v.keys.ENTER = v.keys.SPACE = back;
  if (page === 'feats') {
    v.window(4, 28, 472, 210);
    // One line each: the name, then how it is earned.
    feats.slice(0, 22).forEach((a, i) => {
      const got = p.meta.achievements.includes(a.id);
      const y = 35 + i * 9;
      v.text(12, y, upper(a.name, 18), got ? GOLD : 0x7078a8);
      v.text(164, y, a.text.slice(0, 38), got ? 0xffffff : 0x7078a8);
    });
    return;
  }
  if (page === 'relics') {
    // Relics a finished run carried show their name, the rest stay hidden.
    v.window(4, 28, 472, 210);
    v.text(14, 36, `RELICS FOUND ${found}/${relics.length}`, GOLD);
    const perRow = 4;
    relics.slice(0, perRow * 16).forEach((r, i) => {
      const seen = p.meta.seenRelics.includes(r.id);
      const name = seen ? upper(r.name, 13) : '?'.repeat(Math.min(13, r.name.length));
      v.text(14 + (i % perRow) * 116, 50 + Math.floor(i / perRow) * 11, name, !seen ? 0x7078a8 : r.rarity === 'boss' ? 0xffb040 : r.rarity === 'rare' ? 0xd078ff : 0xffffff);
    });
    return;
  }
  const s = p.meta.stats;
  const best = !s.bestAct ? '-' : isFinale(s.bestAct) ? 'FINALE' : `ACT ${Math.min(s.bestAct, pack().acts)}`;
  v.window(4, 28, 180, 210);
  v.text(14, 36, 'TOTALS', GOLD);
  v.text(
    14,
    50,
    [
      `RUNS       ${s.runs}`,
      `WINS       ${s.wins}`,
      `WAVES      ${s.waves}`,
      `ELITES     ${s.elites}`,
      `BOSSES     ${s.bosses}`,
      `BEST       ${best}`,
      `PLAYED     ${playtime(p.playtime)}`,
      `PROLOGUE   ${p.meta.watch.cleared ? 'CLEARED' : '-'}`,
    ].join('\n'),
  ).setLineSpacing(4);
  v.window(188, 28, 288, 210);
  v.text(198, 36, 'LAST RUNS', GOLD);
  if (!p.meta.history.length) v.text(198, 50, 'NO FINISHED RUN YET.', DIM);
  p.meta.history.forEach((r, i) => {
    const y = 50 + i * 13;
    const where = isFinale(r.act) ? 'FINALE' : `ACT ${r.act}`;
    const hard = r.difficulty ? ` ${upper(DIFFICULTIES[r.difficulty]?.name ?? '', 4)}` : '';
    v.text(198, y, r.won ? 'WON' : 'LOST', r.won ? GOOD : BAD);
    v.text(236, y, `${upper(D.builders[r.builder]?.name ?? r.builder, 10).padEnd(10)} ${where}${hard}`);
    v.text(466, y, `+${r.renown}`, GOLD).setOrigin(1, 0);
  });
}

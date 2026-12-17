import Phaser from 'phaser';
import { FONT } from '../scenes/BootScene.ts';
import { ff6Window } from './ff6Window.ts';
import { bindPress } from './touch.ts';

export interface DamageRow {
  /** Unit id, for lighting the fighter up on the field. */
  id: number;
  name: string;
  amount: number;
}

const ROW_H = 12;
const NAME_CHARS = 12;
const NUM_CHARS = 5;
/** Text (8 px a character) plus the window's padding. */
const WIDTH = (NAME_CHARS + 1 + NUM_CHARS) * 8 + 14;
const FADE_AFTER_HOVER_MS = 2500;

const short = (n: number) => (n >= 10_000 ? `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}K` : String(Math.round(n)));

/** Height of a report with `rows` fighters (header and a "+N MORE" line included). */
export function damageReportHeight(rows: number, more: boolean): number {
  return 9 + 10 + rows * ROW_H + (more ? 10 : 0);
}

export const DAMAGE_REPORT_W = WIDTH;

/**
 * What each of your fighters dealt in the wave just won, the most first, each with a bar. Pointing at a
 * row lights that fighter up on the field and holds the window open; it fades `holdMs` after it appears
 * (0 = stays until destroyed). One shared bar layer of tinted white images, no Graphics in between.
 */
export function damageReport(
  scene: Phaser.Scene,
  x: number,
  y: number,
  all: DamageRow[],
  maxRows: number,
  highlight: (id: number | null) => void,
  holdMs: number,
  onGone: () => void,
): Phaser.GameObjects.Container {
  const sorted = all.filter((r) => r.amount >= 1).sort((a, b) => b.amount - a.amount);
  const rows = sorted.slice(0, Math.max(1, maxRows));
  const more = sorted.length - rows.length;
  const total = sorted.reduce((s, r) => s + r.amount, 0);
  const top = rows[0]?.amount ?? 1;
  const h = damageReportHeight(rows.length, more > 0);
  const parts: Phaser.GameObjects.GameObject[] = [ff6Window(scene, 0, 0, WIDTH, h)];
  parts.push(scene.add.bitmapText(7, 5, FONT, `DAMAGE ${short(total)}`.padEnd(NAME_CHARS + 1 + NUM_CHARS)).setTint(0xfff080));
  const barW = WIDTH - 14;
  const marks: Phaser.GameObjects.Image[] = [];
  rows.forEach((r, i) => {
    const ry = 15 + i * ROW_H;
    const mark = scene.add.image(3, ry - 1, '__WHITE').setOrigin(0, 0).setDisplaySize(WIDTH - 6, ROW_H).setTint(0xfff080).setAlpha(0);
    marks.push(mark);
    const share = Math.round((100 * r.amount) / Math.max(1, total));
    const label = r.name.toUpperCase().slice(0, NAME_CHARS).padEnd(NAME_CHARS + 1) + short(r.amount).padStart(NUM_CHARS);
    const text = scene.add.bitmapText(7, ry, FONT, label).setTint(i === 0 ? 0xfff080 : 0xffffff);
    const back = scene.add.image(7, ry + 8, '__WHITE').setOrigin(0, 0).setDisplaySize(barW, 2).setTint(0x202848);
    const bar = scene.add.image(7, ry + 8, '__WHITE').setOrigin(0, 0).setDisplaySize(Math.max(1, Math.round((barW * r.amount) / top)), 2).setTint(i === 0 ? 0xffc040 : 0x70a8ff);
    const zone = scene.add.zone(3, ry - 1, WIDTH - 6, ROW_H).setOrigin(0, 0).setInteractive();
    let over = false;
    const point = (on: boolean) => {
      marks.forEach((m) => m.setAlpha(0));
      mark.setAlpha(on ? 0.18 : 0);
      text.setText(on ? label.slice(0, NAME_CHARS + 1) + `${share}%`.padStart(NUM_CHARS) : label);
      highlight(on ? r.id : null);
      hold(on);
    };
    bindPress(zone, {
      onHover: (on) => {
        over = on;
        point(on);
      },
      // A tap (touch has no hover) lights the fighter up too; the window then fades as usual.
      onClick: () => {
        point(true);
        if (!over) hold(false);
      },
    });
    parts.push(mark, back, bar, text, zone);
  });
  if (more > 0) parts.push(scene.add.bitmapText(7, 15 + rows.length * ROW_H, FONT, `+${more} MORE`).setTint(0xc0c8f0));
  const c = scene.add.container(x, y, parts).setDepth(19500).setAlpha(0);
  let gone = false;
  const fade = (delay: number) => {
    if (!holdMs) return;
    scene.tweens.add({
      targets: c,
      alpha: 0,
      delay,
      duration: 400,
      onComplete: () => {
        if (gone) return;
        gone = true;
        highlight(null);
        c.destroy();
        onGone();
      },
    });
  };
  // Pointing at a row keeps the window; leaving it lets the window fade a little later.
  const hold = (on: boolean) => {
    if (gone) return;
    scene.tweens.killTweensOf(c);
    c.setAlpha(1);
    if (!on) fade(FADE_AFTER_HOVER_MS);
  };
  scene.tweens.add({ targets: c, alpha: 1, duration: 150 });
  fade(holdMs);
  c.once('destroy', () => {
    if (gone) return;
    gone = true;
    highlight(null);
  });
  return c;
}

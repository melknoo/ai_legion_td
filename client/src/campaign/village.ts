import type Phaser from 'phaser';
import type { RunState } from '@legion/shared';
import { DIR, spriteKey, UNIT_SPRITES } from '../assets/manifest.ts';

/** What the diorama shows of a run (a RunState fits; the hub hands in the village after the prologue). */
export type VillageView = { buildings?: number } & Pick<RunState, 'status' | 'watch' | 'wave'> & { stats: { waves: number }; army: { units: { pip?: true; def: string }[] } };

/** The village at dawn with whoever the prologue saved: the hub's backdrop. */
export function villageAfter(rescue: 'forge' | 'post' | undefined, buildings = 0, veteran = 'cogling'): VillageView {
  return { buildings, status: 'won', wave: 6, stats: { waves: 0 }, army: { units: [{ pip: true, def: veteran }] }, watch: { barricades: 3, ...(rescue ? { rescue } : {}) } };
}

/** A small village diorama above the dialogue. The west forge and east post mirror the choice cards. */
export function village(scene: Phaser.Scene, run?: VillageView): Phaser.GameObjects.Container {
  const view = scene.add.container(0, 0);
  const g = scene.add.graphics();
  view.add(g);
  const dawn = run?.status === 'won';
  const fires = run?.status === 'rescue';
  const saved = run?.watch?.rescue;
  const rect = (x: number, y: number, w: number, h: number, color: number) => g.fillStyle(color).fillRect(x, y, w, h);
  const sky = dawn ? [0x423e83, 0x85538c, 0xd78088, 0xfba776] : [0x101139, 0x20215c, 0x37327a, 0x614981];
  sky.forEach((color, i) => rect(0, 26 + i * 18, 480, 18, color));
  for (let i = 0; i < 65; i++) rect((i * 193) % 480, 28 + (i * i * 13) % 43, 1, 1, i % 4 ? 0xafaee3 : 0xffe6bc);
  const moonX = 162 + (run?.stats.waves ?? 0) * 20;
  for (let y = -11; y <= 11; y++) {
    const w = Math.round(Math.sqrt(130 - y * y));
    rect(moonX - w, 51 + y, w * 2, 1, dawn ? 0xffe2aa : 0xfff2d2);
  }
  for (let x = 0; x < 480; x += 2) {
    const y = Math.floor(71 + Math.sin(x / 33) * 8 + Math.cos(x / 14) * 4);
    rect(x, y, 2, 99 - y, 0x292654);
  }
  for (let x = 0; x < 490; x += 7) {
    const h = 6 + (x * 19) % 18;
    for (let y = 0; y < h; y += 3) {
      const w = Math.floor(y / 3);
      rect(x - w, 94 - h + y, 2 * w + 2, 4, 0x151b40);
    }
  }
  rect(0, 93, 480, 31, 0x1c3450);
  rect(0, 96, 480, 3, 0x345164);
  rect(0, 104, 480, 13, 0x5c4960);
  rect(0, 117, 480, 2, 0x382c47);
  for (let i = 0; i < 144; i++) rect((i * 173) % 480, 100 + (i * 17) % 23, 1 + (i % 5), 1, i % 3 ? 0x352e4b : 0x877087);
  const house = (x: number, y: number, roof: number, lit: boolean) => {
    rect(x, y, 42, 26, 0x211936);
    rect(x + 2, y + 1, 38, 22, 0x815166);
    rect(x + 5, y + 3, 32, 19, 0x563c54);
    rect(x + 31, y - 17, 6, 14, 0x352741);
    for (let j = 0; j < 8; j++) {
      rect(x + 11 - 2 * j, y - 14 + j * 2, 20 + 4 * j, 3, j === 7 ? 0x211936 : roof);
      rect(x + 11 - 2 * j, y - 14 + j * 2, 3, 2, 0xd98972);
    }
    for (const dx of [5, 29]) {
      rect(x + dx, y + 6, 8, 9, 0x201837);
      if (lit) for (const offset of [1, 5]) rect(x + dx + offset, y + 7, 2, 6, 0xffce73);
    }
    rect(x + 16, y + 8, 10, 16, 0x2a1e36);
    rect(x + 22, y + 16, 2, 2, 0xd48b63);
  };
  house(26, 70, 0x593452, true);
  house(103, 75, 0x99414e, dawn || saved !== 'post');
  house(403, 71, 0x613959, true);
  // Watchtower and its bell.
  rect(339, 54, 35, 44, 0x211936);
  rect(342, 56, 29, 39, 0x694e63);
  rect(346, 55, 21, 21, 0x241d37);
  rect(335, 76, 43, 4, 0x352741);
  for (let i = 0; i < 10; i++) rect(353 - i * 2, 36 + i * 2, 7 + i * 4, 2, i % 3 ? 0x964051 : 0xb35956);
  if (saved !== 'forge' || dawn) {
    rect(355, 55, 3, 6, 0x966242);
    rect(352, 61, 9, 8, 0xf4af47);
    rect(350, 68, 13, 2, 0xffdd85);
    rect(355, 70, 3, 2, 0xf4af47);
  }
  if (fires || (saved && !dawn)) {
    for (const [x, y, burning] of [[120, 59, fires || saved === 'post'], [354, 36, fires || saved === 'forge']] as const) {
      if (!burning) continue;
      for (let i = 0; i < 6; i++) {
        const h = 5 + (i * 7) % 9;
        rect(x + i * 3, y - h + 4, 3, h, fires ? 0xeb5341 : 0x302339);
        if (fires) rect(x + i * 3, y - h + 8, 2, h - 3, 0xffca57);
      }
    }
  }
  if (dawn) {
    // At sunrise the bell is back in use, or a new one has been cast at the forge.
    rect(356, 72, 1, 23, 0xffc777);
    for (const x of [342, 367]) {
      rect(x, 62, 4, 1, 0xffe6bc);
      rect(x + 1, 65, 2, 1, 0xffe6bc);
    }
  }
  const built = run?.buildings ?? 0;
  if (dawn && saved === 'forge') {
    // Open furnace and a stack of glowing billets.
    rect(114, 86, 20, 12, 0x211936);
    rect(117, 89, 14, 7, 0xd84029);
    rect(120, 92, 8, 4, 0xffcf57);
    for (let i = 0; i < 5; i++) rect(135 + i % 2 * 4, 51 - i * 4, 5, 5, 0x98718a);
  } else if (dawn && saved === 'post') {
    for (const x of [342, 365]) {
      rect(x, 76, 8, 19, 0x325bb6);
      rect(x + 3, 78, 2, 14, 0xffcd6b);
      rect(x + 1, 83, 6, 2, 0xffcd6b);
    }
  }
  if (built >= 1) {
    // A timber yard, stacked logs and a saw.
    for (let i = 0; i < 6; i++) {
      const x = 8 + (i % 3) * 7;
      const y = 93 + Math.floor(i / 3) * 6;
      rect(x, y, 7, 6, 0x593449);
      rect(x + 1, y + 1, 5, 4, 0xd8975c);
    }
    rect(11, 86, 17, 4, 0xb5b7d4);
    rect(25, 85, 6, 5, 0x583e51);
  }
  if (built >= 2) {
    // Striped market canopy.
    rect(151, 77, 42, 23, 0x4c3045);
    rect(154, 80, 36, 12, 0x211936);
    for (let i = 0; i < 7; i++) rect(151 + i * 6, 74, 6, 9 + i % 2 * 2, i % 2 ? 0xf0c080 : 0xaa394e);
    for (let i = 0; i < 8; i++) rect(156 + i * 4, 90 - i % 2 * 2, 3, 4, i % 3 ? 0xda5140 : 0x85bb6f);
    rect(149, 94, 46, 3, 0xb37b55);
  }
  if (built >= 3) {
    house(274, 66, 0x72416d, true);
    rect(314, 70, 13, 2, 0x381e37);
    rect(318, 72, 8, 11, 0xe9a64c);
    rect(317, 72, 10, 3, 0xffe6bc);
  }
  if (built >= 4) {
    rect(439, 48, 2, 46, 0xffcd6b);
    rect(441, 49, 17, 9, 0x414fba);
    rect(445, 52, 7, 3, 0xfce697);
    for (let i = 0; i < 11; i++) {
      rect(436 - 2 * i, 64 + 3 * i, 7 + 4 * i, 3, 0x36539a);
      rect(438 - i, 64 + 3 * i, 3 + 2 * i, 3, i < 5 ? 0xf0c080 : 0x211936);
    }
  }
  if (built >= 5) {
    rect(64, 81, 38, 13, 0x53334c);
    rect(76, 80, 14, 14, 0x211936);
    house(62, 58, 0x4c7197, true);
    rect(76, 55, 14, 6, 0xffdf96);
    rect(82, 55, 2, 7, 0x664059);
  }
  for (let i = 0; i < 3; i++) {
    const x = 168 + i * 56;
    const broken = i >= (run?.watch?.barricades ?? 3);
    for (let j = 0; j < 5; j++) {
      const h = broken ? 4 + j % 3 : 13;
      rect(x + 7 * j, 99 - h, 5, h, 0x402438);
      rect(x + 7 * j, 99 - h, 3, h - 2, 0x986047);
    }
    if (!broken) rect(x - 1, 92, 35, 2, 0xc0845e);
  }
  const pip = run?.army.units.find((u) => u.pip)?.def ?? 'cogling';
  const cast = [saved === 'forge' ? 'hearthsmith' : 'runesage', pip, saved === 'post' ? 'brass-captain' : 'rifler'];
  cast.forEach((id, i) => {
    if (i === 2 && (run?.wave ?? 1) === 1) return;
    const x = 240 + (i - 1) * 42;
    rect(x - 13, 110, 26, 3, 0x30213c);
    const key = spriteKey(UNIT_SPRITES[id]!);
    view.add(scene.add.image(x, 112, key + '-Idle', [DIR.right, DIR.down, DIR.left][i]).setOrigin(0.5, 1).setScale(2));
  });
  return view;
}

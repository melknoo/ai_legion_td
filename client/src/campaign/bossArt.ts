import type Phaser from 'phaser';
import { pack } from '@legion/shared';

/** One cached texture per pose, reused for the dialogue portrait and the HUD. */
export function bossTexture(scene: Phaser.Scene, phase = 0, attack = false): string | undefined {
  const art = pack().finale?.boss?.art;
  const index = phase * 2 + Number(attack);
  const pixels = art?.frames[index];
  if (!art || !pixels) return;
  const key = 'encounter-' + index + '-Face';
  if (!scene.textures.exists(key)) {
    const tex = scene.textures.createCanvas(key, 38, 38)!;
    const ctx = tex.getContext();
    pixels.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const color = art.colors[row[x]!];
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 1, 1);
      }
    });
    tex.refresh();
  }
  return key;
}

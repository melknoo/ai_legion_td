// Helpers that fighters summon mid-fight (the 'summon' ability). They belong to no builder, so
// nobody can build them and Prophet/Chimera rolls never pick them; they have no cost or food.
// Numbers are first-pass balance: roughly the damage the old multishot stand-ins added, plus bodies.
import type { UnitDef } from '../sim/types.ts';

const helper = (u: Omit<UnitDef, 'radius'> & { radius?: number }): UnitDef => ({ radius: 18, ...u });

export const SUMMON_UNITS: Record<string, UnitDef> = {
  // Abyss: Dusk Envoy's two shades and Nullshade's brood.
  'dusk-shade': helper({
    id: 'dusk-shade', name: 'Dusk Shade', hp: 260, armor: 0, armorType: 'light', moveSpeed: 300,
    attack: { damage: [26, 30], cooldownMs: 900, range: 90, type: 'chaos' },
  }),
  'void-spawn': helper({
    id: 'void-spawn', name: 'Void Spawn', hp: 380, armor: 1, armorType: 'light', moveSpeed: 300,
    attack: { damage: [38, 44], cooldownMs: 900, range: 90, type: 'chaos' },
  }),
  // Corsair: the crew that jumps out when Inkspitter first meets the enemy.
  'ink-deckhand': helper({
    id: 'ink-deckhand', name: 'Ink Deckhand', hp: 300, armor: 2, armorType: 'medium', moveSpeed: 270,
    attack: { damage: [22, 26], cooldownMs: 1000, range: 90, type: 'normal' },
  }),
  // Forge: Bolt Tinker's field turret (rebuilt while it lasts) and Hearthsmith's gatling nest.
  'field-turret': helper({
    id: 'field-turret', name: 'Field Turret', hp: 350, armor: 3, armorType: 'fortified', moveSpeed: 0, radius: 20,
    attack: { damage: [30, 36], cooldownMs: 800, range: 400, type: 'pierce' },
  }),
  'gatling-nest': helper({
    id: 'gatling-nest', name: 'Gatling Nest', hp: 450, armor: 3, armorType: 'fortified', moveSpeed: 0, radius: 20,
    attack: { damage: [14, 16], cooldownMs: 300, range: 450, type: 'pierce' },
  }),
  // Sylvan: Twinfeint's mirror image, half as strong.
  'twin-phantom': helper({
    id: 'twin-phantom', name: 'Twin Phantom', hp: 460, armor: 0, armorType: 'medium', moveSpeed: 270,
    attack: { damage: [48, 50], cooldownMs: 1000, range: 300, type: 'chaos' },
  }),
  // Warclan: Ashstorm Khan's burning spawn from the magma rift.
  'magma-spawn': helper({
    id: 'magma-spawn', name: 'Magma Spawn', hp: 900, armor: 2, armorType: 'heavy', moveSpeed: 250, radius: 22,
    attack: { damage: [60, 70], cooldownMs: 1000, range: 90, type: 'chaos' },
    abilities: [{ name: 'Molten Splash', kind: 'splash', radius: 100, ratio: 0.4 }],
  }),
};

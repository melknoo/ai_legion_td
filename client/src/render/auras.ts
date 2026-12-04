import { AURA_STATS, sumAuras, type AbilityDef, type AuraStat, type AuraTotals, type GameView, type UnitState } from '@legion/shared';

/** Aura colours: carrier rings, the buff pips over units and the bonus list in the info panel. */
export const AURA_GLOW: Record<AuraStat, number> = { damage: 0xff6040, armor: 0x60a0ff, attackSpeed: 0xffe060, regen: 0x60ff90, thorns: 0xc0f0ff };
/** Enemy debuff auras (and what they take away) show in purple. */
export const DEBUFF_GLOW = 0xb050ff;

/** A unit's own abilities plus what it was granted (king abilities, campaign affixes). */
export function unitAbilities(game: GameView, u: UnitState): readonly AbilityDef[] {
  const own = game.def(u).abilities ?? [];
  return u.granted.length ? [...own, ...u.granted] : own;
}

/** The first aura a unit carries (it decides the colour of the ring at its feet). */
export function carriedAura(game: GameView, u: UnitState): Extract<AbilityDef, { kind: 'aura' }> | undefined {
  for (const a of unitAbilities(game, u)) if (a.kind === 'aura') return a;
  return undefined;
}

/** Aura totals on each of `units` from the auras among them, with the sim's rule. */
export function auraTotals(game: GameView, units: readonly UnitState[], out?: Map<number, AuraTotals>): Map<number, AuraTotals> {
  return sumAuras(units, units, (u) => unitAbilities(game, u), out);
}

/** Aura totals on one unit (the selected one), from every unit in its area. */
export function auraOn(game: GameView, unit: UnitState): AuraTotals | undefined {
  const around: UnitState[] = [];
  for (const u of game.units.values()) if (u.area === unit.area) around.push(u);
  return sumAuras(around, [unit], (u) => unitAbilities(game, u)).get(unit.id);
}

/** The stats an aura total changes, in display order, each with its colour (purple when negative). */
export function activeAuras(t: AuraTotals | undefined): { stat: AuraStat; amount: number; color: number }[] {
  if (!t) return [];
  const out: { stat: AuraStat; amount: number; color: number }[] = [];
  for (const stat of AURA_STATS) {
    const amount = t[stat];
    if (Math.abs(amount) > 1e-6) out.push({ stat, amount, color: amount > 0 ? AURA_GLOW[stat] : DEBUFF_GLOW });
  }
  return out;
}

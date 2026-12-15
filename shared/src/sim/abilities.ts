/** Stats an aura can change for every unit around its carrier. */
export type AuraStat = 'damage' | 'armor' | 'attackSpeed' | 'regen' | 'thorns';
export const AURA_STATS: readonly AuraStat[] = ['damage', 'armor', 'attackSpeed', 'regen', 'thorns'];

/** What all auras around a unit add up to, per stat (negative: an enemy debuff aura). */
export type AuraTotals = Record<AuraStat, number>;
export const NO_AURA: Readonly<AuraTotals> = Object.freeze({ damage: 0, armor: 0, attackSpeed: 0, regen: 0, thorns: 0 });

/** The parts of a unit the aura rule looks at (the sim's units and the client's mirror both fit). */
export interface AuraUnit {
  readonly id: number;
  readonly dead: boolean;
  readonly area: number;
  readonly team: number;
  readonly x: number;
  readonly y: number;
}

/**
 * Sums every aura of `carriers` onto the `targets` around them: allies in reach, or enemies for
 * debuff auras, in the same area. Everything stacks additively. The sim runs this every fight
 * tick; the client runs the same rule to mark buffed units and list their bonuses.
 */
export function sumAuras<U extends AuraUnit>(
  carriers: readonly U[],
  targets: readonly U[],
  abilitiesOf: (u: U) => readonly AbilityDef[],
  out = new Map<number, AuraTotals>(),
): Map<number, AuraTotals> {
  out.clear();
  for (const c of carriers) {
    if (c.dead) continue;
    for (const a of abilitiesOf(c)) {
      if (a.kind !== 'aura') continue;
      for (const o of targets) {
        if (o.dead || o.area !== c.area || (a.enemies ? o.team === c.team : o.team !== c.team)) continue;
        if (Math.hypot(o.x - c.x, o.y - c.y) > a.radius) continue;
        const m = out.get(o.id) ?? { ...NO_AURA };
        m[a.stat] += a.enemies ? -a.amount : a.amount;
        out.set(o.id, m);
      }
    }
  }
  return out;
}

/**
 * Data-driven ability building blocks. Units list one or more; the simulation applies
 * them on attack, on hit, every tick (auras) or on a cooldown (heal, nova).
 */
export type AbilityEffect =
  /**
   * `amount`: fraction for damage/attackSpeed/thorns, flat for armor/regen; `enemies` makes it a
   * debuff. A thorns aura makes allies return that share of melee damage, on top of their own.
   */
  | { kind: 'aura'; stat: AuraStat; amount: number; radius: number; enemies?: boolean }
  /** Enemies near the target take `ratio` of the hit. */
  | { kind: 'splash'; radius: number; ratio: number }
  /** Each attack also strikes up to `targets` more enemies in range for `ratio` damage. */
  | { kind: 'multishot'; targets: number; ratio: number }
  | { kind: 'crit'; chance: number; multiplier: number }
  /** Heals the attacker by `ratio` of damage dealt. */
  | { kind: 'lifesteal'; ratio: number }
  /** Melee attackers take back `ratio` of the damage they deal. */
  | { kind: 'thorns'; ratio: number }
  | { kind: 'poison'; dps: number; durationMs: number }
  /** Cuts the target's move and attack speed by `amount` (fraction). */
  | { kind: 'slow'; amount: number; durationMs: number }
  | { kind: 'stun'; chance: number; durationMs: number }
  | { kind: 'armorBreak'; amount: number; durationMs: number }
  /** Heals the most hurt ally in `radius` by up to `amount` every `cooldownMs`. */
  | { kind: 'heal'; amount: number; radius: number; cooldownMs: number }
  /** Damages every enemy in `radius` every `cooldownMs` while enemies are near. */
  | { kind: 'nova'; damage: number; radius: number; cooldownMs: number }
  /**
   * Calls `count` helpers (`unit`: a def outside every builder) next to the caster once an enemy
   * comes within `radius`: once per wave, or every `cooldownMs`. They fight for the caster's owner
   * and are gone after `durationMs` (if set), when they die and when the wave ends. `max` caps how
   * many of this caster's helpers stand at once. `label` names them in the HUD.
   */
  | { kind: 'summon'; unit: string; count: number; radius: number; label: string; cooldownMs?: number; durationMs?: number; max?: number };

export type AbilityDef = AbilityEffect & { name: string };

/** Timed debuffs abilities leave on a unit. */
export type BuffKind = 'poison' | 'slow' | 'stun' | 'armorBreak';

export interface Buff {
  kind: BuffKind;
  amount: number;
  untilMs: number;
  sourceId: number;
  /** Poison: when it deals damage next. */
  tickAtMs?: number;
}

/** Bit flags summarising a unit's debuffs, synced to clients for tinting. */
export const STATUS = { stunned: 1, slowed: 2, poisoned: 4, armorBroken: 8 } as const;

/** Visual events for ability procs. */
export type EffectKind = 'crit' | 'heal' | 'nova' | 'stun' | 'splash' | 'summon';
export const EFFECT_KINDS: readonly EffectKind[] = ['crit', 'heal', 'nova', 'stun', 'splash', 'summon'];

const pct = (v: number) => `${Math.round(v * 100)}%`;
const AURA_LABEL: Record<AuraStat, string> = { damage: 'DMG', armor: 'ARMOR', attackSpeed: 'ATK SPD', regen: 'REGEN', thorns: 'THORNS' };
/** Aura stats given as a share (percent) rather than a flat amount. */
export const AURA_SHARE: Readonly<Record<AuraStat, boolean>> = { damage: true, armor: false, attackSpeed: true, regen: false, thorns: true };

/** Short HUD description (fits the 8 px info panel). */
export function describeAbility(a: AbilityDef): string {
  switch (a.kind) {
    case 'aura': {
      const sign = a.enemies ? '-' : '+';
      const value = AURA_SHARE[a.stat] ? pct(a.amount) : String(a.amount);
      return `AURA ${sign}${value} ${AURA_LABEL[a.stat]}`;
    }
    case 'splash':
      return `SPLASH ${pct(a.ratio)}`;
    case 'multishot':
      return `MULTISHOT +${a.targets}`;
    case 'crit':
      return `CRIT ${pct(a.chance)} X${a.multiplier}`;
    case 'lifesteal':
      return `LIFESTEAL ${pct(a.ratio)}`;
    case 'thorns':
      return `THORNS ${pct(a.ratio)}`;
    case 'poison':
      return `POISON ${a.dps}/S`;
    case 'slow':
      return `SLOW ${pct(a.amount)}`;
    case 'stun':
      return `STUN ${pct(a.chance)}`;
    case 'armorBreak':
      return `ARMOR -${a.amount}`;
    case 'heal':
      return `HEAL ${a.amount}/${a.cooldownMs / 1000}S`;
    case 'nova':
      return `NOVA ${a.damage}/${a.cooldownMs / 1000}S`;
    case 'summon':
      return `SUMMON ${a.count > 1 ? `${a.count} ` : ''}${a.label}${a.cooldownMs ? `/${a.cooldownMs / 1000}S` : ''}`;
  }
}

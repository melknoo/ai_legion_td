import { Rng } from '../sim/rng.ts';
import type { GameData } from '../sim/types.ts';
import { fighterTier } from './draft.ts';
import { curseDef, randomCurse } from './curses.ts';
import { addCurse, gainRelic, heal, hurtKing } from './ops.ts';
import { pack } from './pack.ts';
import { relicDef, relicOptions } from './relics.ts';
import type { RunState } from './run.ts';

/**
 * Events: short scenes on the map with two or three choices. A choice changes the run it is given
 * (a copy) and returns the line that tells what happened. The full game's pack adds more.
 */
export interface EventCtx {
  base: GameData;
  rng: Rng;
}

export interface EventChoice {
  /** Button, upper case. */
  label: string;
  /** What it costs and gives, upper case. */
  text: string;
  /** Missing = always possible. */
  can?: (run: RunState, base: GameData) => boolean;
  apply: (run: RunState, ctx: EventCtx) => string;
}

export interface EventDef {
  id: string;
  name: string;
  /** Unit id whose portrait speaks. */
  face: string;
  text: string;
  /** First and last act it can show up in (missing = any). */
  acts?: [number, number];
  choices: EventChoice[];
}

const me = (run: RunState) => run.army.players[0]!;
const name = (base: GameData, id: string) => (base.units[id]?.name ?? id).toUpperCase();

/** Base fighters one tier above `id`, from any builder, that the roster lacks. */
function nextTier(base: GameData, id: string, roster: readonly string[]): string[] {
  const tier = fighterTier(base, id) + 1;
  return Object.values(base.builders)
    .filter((b) => !b.random)
    .flatMap((b) => b.fighters)
    .filter((f) => fighterTier(base, f) === tier && !base.units[f]!.morph && !roster.includes(f));
}

const MERCHANT_RELIC = 60;
const GOBLIN_TOLL = 30;
const GOBLIN_LOOT = 90;
const BANQUET_HEAL = 0.3;
const BANQUET_GOLD = 60;
const TRAINING_COST = 0.1;

const EVENT_LIST: EventDef[] = [
  {
    id: 'wandering-merchant',
    name: 'The Wandering Merchant',
    face: 'brass-captain',
    text: 'A CART BLOCKS THE ROAD. ITS OWNER SWEARS EVERYTHING ON IT IS GENUINE, AND THAT HE KNOWS A FIGHTER LOOKING FOR WORK.',
    choices: [
      {
        label: 'TRADE',
        text: 'SWAP A RANDOM ROSTER FIGHTER FOR ONE A TIER HIGHER',
        can: (run, base) => me(run).fighters.some((id) => nextTier(base, id, me(run).fighters).length > 0),
        apply: (run, { base, rng }) => {
          const roster = me(run).fighters;
          const old = rng.pick(roster.filter((id) => nextTier(base, id, roster).length > 0))!;
          const fresh = rng.pick(nextTier(base, old, roster))!;
          roster[roster.indexOf(old)] = fresh;
          return `${name(base, old)} LEAVES WITH THE CART. ${name(base, fresh)} JOINS YOU.`;
        },
      },
      {
        label: 'BUY',
        text: `A RELIC FROM THE PILE FOR ${MERCHANT_RELIC} LUMBER`,
        can: (run) => me(run).lumber >= MERCHANT_RELIC && relicOptions(new Rng(1), run.relics, 1).length > 0,
        apply: (run, { base, rng }) => {
          const id = relicOptions(rng, run.relics, 1)[0]!;
          me(run).lumber -= MERCHANT_RELIC;
          gainRelic(run, base, id);
          return `HE DIGS OUT: ${relicDef(id)!.name.toUpperCase()}.`;
        },
      },
      { label: 'WALK ON', text: 'NOTHING HAPPENS', apply: () => 'YOU SQUEEZE PAST THE CART.' },
    ],
  },
  {
    id: 'goblin-directions',
    name: 'A Goblin Asks for Directions',
    face: 'cogling',
    text: 'A SMALL GOBLIN WITH A VERY LARGE MAP. HE HOLDS IT UPSIDE DOWN AND ASKS WHERE THE WAR IS.',
    choices: [
      {
        label: 'HELP HIM',
        text: `PAY ${GOBLIN_TOLL} GOLD FOR A GUIDE. HE MAY REPAY YOU`,
        can: (run) => me(run).gold >= GOBLIN_TOLL,
        apply: (run, { base, rng }) => {
          me(run).gold -= GOBLIN_TOLL;
          const id = rng.next() < 0.5 ? relicOptions(rng, run.relics, 1)[0] : undefined;
          if (!id) return 'HE THANKS YOU AND MARCHES OFF. THE WRONG WAY.';
          gainRelic(run, base, id);
          return `HE PRESSES SOMETHING INTO YOUR HAND: ${relicDef(id)!.name.toUpperCase()}.`;
        },
      },
      {
        label: 'ROB HIM',
        text: `+${GOBLIN_LOOT} GOLD. GOBLINS HOLD GRUDGES`,
        can: (run) => randomCurse(new Rng(1), run.curses) !== undefined,
        apply: (run, { base, rng }) => {
          const curse = randomCurse(rng, run.curses)!;
          me(run).gold += GOBLIN_LOOT;
          addCurse(run, base, curse);
          return `HIS PURSE IS YOURS. SO IS HIS CURSE: ${curseDef(curse)!.name.toUpperCase()}.`;
        },
      },
      { label: 'SEND HIM OFF', text: 'NOTHING HAPPENS', apply: () => 'HE FOLDS THE MAP INTO A HAT AND LEAVES.' },
    ],
  },
  {
    id: 'training-grounds',
    name: 'Training Grounds',
    face: 'gearknight',
    text: 'AN OLD DRILL YARD, STILL STANDING. THE KING INSISTS ON SHOWING THE TROOPS HOW IT IS DONE.',
    choices: [
      {
        label: 'DRILL',
        text: `ONE BUILT FIGHTER IS UPGRADED FOR FREE. THE KING LOSES ${Math.round(TRAINING_COST * 100)}% HP`,
        can: (run, base) => run.army.units.some((u) => (base.units[u.def]?.upgradesTo?.length ?? 0) > 0),
        apply: (run, { base, rng }) => {
          const unit = rng.pick(run.army.units.filter((u) => (base.units[u.def]?.upgradesTo?.length ?? 0) > 0))!;
          const from = unit.def;
          unit.def = rng.pick(base.units[from]!.upgradesTo!)!;
          hurtKing(run, base, TRAINING_COST);
          return `${name(base, from)} BECOMES ${name(base, unit.def)}. THE KING PULLED SOMETHING.`;
        },
      },
      { label: 'MOVE ON', text: 'NOTHING HAPPENS', apply: () => 'THE YARD STAYS QUIET.' },
    ],
  },
  {
    id: 'royal-banquet',
    name: 'Royal Banquet',
    face: 'hearthsmith',
    text: 'A VILLAGE YOU SAVED LAYS A TABLE FOR THE KING. THERE IS ROAST, AND THERE IS THE GOOD SILVER.',
    choices: [
      {
        label: 'FEAST',
        text: `THE KING HEALS ${Math.round(BANQUET_HEAL * 100)}% HP`,
        apply: (run, { base }) => {
          heal(run, base, BANQUET_HEAL);
          return 'THE KING EATS FOR THREE AND FEELS LIKE TWO.';
        },
      },
      {
        label: 'TAKE SILVER',
        text: `+${BANQUET_GOLD} GOLD`,
        apply: (run) => {
          me(run).gold += BANQUET_GOLD;
          return 'THEY INSIST. YOU DO NOT ARGUE FOR LONG.';
        },
      },
    ],
  },
];

const EVENTS: Record<string, EventDef> = Object.fromEntries(EVENT_LIST.map((e) => [e.id, e]));

export function allEvents(): EventDef[] {
  return [...EVENT_LIST, ...(pack().events ?? [])];
}

export function eventDef(id: string): EventDef | undefined {
  return Object.hasOwn(EVENTS, id) ? EVENTS[id] : pack().events?.find((e) => e.id === id);
}

/** An event for the act the run has not seen yet; a seen one once they are used up. */
export function pickEvent(rng: Rng, act: number, seen: readonly string[]): string | undefined {
  const here = allEvents().filter((e) => !e.acts || (act >= e.acts[0] && act <= e.acts[1]));
  const fresh = here.filter((e) => !seen.includes(e.id));
  return rng.pick(fresh.length ? fresh : here)?.id;
}

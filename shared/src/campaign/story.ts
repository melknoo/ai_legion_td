import type { RunMods } from './rules.ts';
import { isFinale } from './map.ts';
import { pack } from './pack.ts';

/**
 * The run's story: short scenes at an act's start, before its boss and after it, and at the end.
 * Act 1 and the endings every build needs are here; the full game's pack tells the rest.
 * Texts are upper case (the bitmap font) and fit the dialogue box (STORY_TEXT).
 */
export interface StoryLine {
  /** Unit id whose portrait speaks. */
  face: string;
  name: string;
  text: string;
  /** Only said when the prologue ended with this rescue. */
  rescue?: 'forge' | 'post';
}

export interface ActStory {
  /** The region, shown with the act number. */
  name: string;
  intro: StoryLine[];
  /** Before the act's boss. */
  boss: StoryLine[];
  cleared: StoryLine[];
}

export interface PackStory {
  /** By act number; act 1 comes from the base game. */
  acts: Record<number, ActStory>;
  finale?: ActStory;
  won: StoryLine[];
  /** A story decision between two acts, with a consequence on the road and at home. */
  fork?: {
    after: number;
    title: string;
    choices: { label: string; benefit: string; mods: Partial<RunMods>; response: StoryLine; ending: StoryLine }[];
  };
}

/** The dialogue box: lines of this many characters. */
export const STORY_TEXT = { width: 48, lines: 4 } as const;

const BRAM = { face: 'runesage', name: 'BRAM / GATE WARDEN' };
const PIP = { face: 'cogling', name: 'PIP' };

const ACT_1: ActStory = {
  name: 'The Borderlands',
  intro: [
    { ...BRAM, text: "THE KING HAS ARRIVED. NO ARMY. ONE CROWN, TWO TRUNKS, AND A PLAN HE CALLS 'GOING HOME'." },
    { ...BRAM, text: 'THE ROAD TO THE CAPITAL RUNS THROUGH THE OLD BORDER FORT. WARLORD IGNIS SITS IN IT. SO WE WALK, AND WE KEEP HIS MAJESTY BEHIND US.' },
    { ...PIP, text: 'TICK. PIP CARRIES THE LAMP. PIP WAS NOT ASKED. PIP IS VERY PROUD.' },
  ],
  boss: [
    { face: 'warlord-ignis', name: 'WARLORD IGNIS', text: 'A KING WITHOUT AN ARMY. I HAVE AN ARMY WITHOUT A KING. THIS SEEMS EASY TO FIX.' },
    { ...BRAM, text: 'THERE ARE THREE OF HIM AND NO GUARD CAN STOP THEM. KEEP THEM OFF HIS MAJESTY. HE BRUISES.' },
  ],
  cleared: [
    { ...BRAM, text: 'THE FORT IS OURS. THE KING HAS NAMED IT AFTER HIMSELF. AGAIN.' },
    { face: 'hearthsmith', name: 'ORIN / SMITH', rescue: 'forge', text: 'THERE IS A FORGE IN THE CELLAR, STILL WARM. GIVE ME A NIGHT AND THE COAST ROAD WILL NOT KNOW WHAT HIT IT.' },
    { face: 'brass-captain', name: 'VALE / BRASS CAPTAIN', rescue: 'post', text: 'THE GARRISON LEFT ITS MAPS. THE COAST ROAD IS THE SHORT WAY. IT IS ALSO UNDER WATER.' },
  ],
};

const DEMO_WON: StoryLine[] = [
  { ...BRAM, text: 'ONE FORT DOWN. THE COAST, THE PEAKS AND WHATEVER ATE THE ARMY ARE STILL AHEAD. THAT ROAD IS WALKED IN THE FULL GAME.' },
];

const LOST: StoryLine[] = [
  { ...BRAM, text: 'WE CARRIED HIS MAJESTY BACK DOWN THE ROAD. HE CALLS IT A TACTICAL NAP. WE GO AGAIN.' },
];

/** The story of an act (the finale is the "act" after the last one). */
export function actStory(act: number): ActStory | undefined {
  if (isFinale(act)) return pack().story?.finale;
  return act === 1 ? ACT_1 : pack().story?.acts[act];
}

export function endingStory(won: boolean): StoryLine[] {
  return won ? (pack().story?.won ?? DEMO_WON) : LOST;
}

/** The lines said after this rescue (lines without one are always said). */
export function storyFor(lines: readonly StoryLine[], rescue: 'forge' | 'post' | undefined): StoryLine[] {
  return lines.filter((l) => !l.rescue || l.rescue === rescue);
}

/** Every scene of this build, for checks. */
export function allStory(): StoryLine[] {
  const acts = [ACT_1, ...Object.values(pack().story?.acts ?? {}), ...(pack().story?.finale ? [pack().story!.finale!] : [])];
  return [...acts.flatMap((a) => [...a.intro, ...a.boss, ...a.cleared]), ...endingStory(true), ...(pack().story?.fork?.choices.flatMap(c => [c.response, c.ending]) ?? []), ...LOST];
}

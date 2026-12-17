import type { GameData } from '../sim/types.ts';
import { pack } from './pack.ts';
import type { RunState } from './run.ts';
import type { StoryLine } from './story.ts';
import type { Rescue } from './journey.ts';

export interface Mission {
  wave: number;
  rescue?: Rescue;
  title: string;
  objective: string;
  speaker: StoryLine;
  /** A siege allows spending only before wave one. An ambush allows upgrades and movement. */
  rule?: 'siege' | 'ambush' | 'night';
  /** Each leak costs a cart and its cargo. Mission completion never depends on a perfect defence. */
  carts?: { count: number; gold: number };
  reward?: { gold?: number; lumber?: number; rank?: number; recruit?: string };
}

const villageMissions: Mission[] = [
  {
    wave: 1, title: 'THE EVACUATION', objective: '3 CARTS. LOSE ONE PER LEAK. EACH SAVES 15 GOLD.',
    speaker: { face: 'rifler', name: 'NEL / THE LAST CART', text: 'THE CHILDREN ARE UNDER THE CANVAS. KEEP THE ROAD CLEAR. WE WILL MEET YOU AT THE LUMBER CAMP.' },
    carts: { count: 3, gold: 15 },
  },
  {
    wave: 3, rescue: 'forge', title: 'THE LAST INGOT', objective: 'SPEND BEFORE WAVE 3. HOLD TWO WAVES FOR A PIP RANK.',
    speaker: { face: 'hearthsmith', name: 'ORIN / THE BRIDGE', text: 'I CAN REFIT PIP HERE. ONCE THE BRIDGE GOES UP, THE SUPPLY WAGON CANNOT REACH US. SPEND NOW. WAVE FOUR IS FORMATION ONLY.' },
    rule: 'siege', reward: { rank: 1 },
  },
  {
    wave: 3, rescue: 'post', title: 'THE LOST PATROL', objective: 'SAVE THE SCOUTS. 20 GOLD EACH. RECRUIT A CAPTAIN.',
    speaker: { face: 'brass-captain', name: 'VALE / THE FAR BANK', text: 'THREE SCOUTS ARE STILL OUT THERE. EVERY ENEMY THAT SLIPS BY CUTS ONE OFF. HOLD THE BRIDGE AND MY CAPTAINS WILL JOIN YOUR ROSTER.' },
    carts: { count: 3, gold: 20 }, reward: { recruit: 'brass-captain' },
  },
];

export const missions = (): Mission[] => [...villageMissions, ...(pack().missions ?? [])];

export function missionAt(run: RunState, wave = run.wave): Mission | undefined {
  if (!run.journey) return;
  return missions().find(m => m.wave === wave && (!m.rescue || m.rescue === run.journey!.rescue));
}

/** Mutates only the post-battle clone. The report persists through a reload on the reward screen. */
export function completeMission(run: RunState, base: GameData, mission: Mission, leaks: number): void {
  const j = run.journey!;
  const me = run.army.players[0]!;
  const reward = mission.reward;
  const report: string[] = [];
  if (mission.wave === 1) {
    // Nel leads the villagers through. The escort now has a ranged option, even for melee builders.
    if (!me.fighters.includes('rifler')) me.fighters.push('rifler');
    report.push('CAMP OPEN');
  }
  if (mission.carts) {
    const saved = Math.max(0, mission.carts.count - leaks);
    const gold = saved * mission.carts.gold;
    me.gold += gold;
    report.push(`${saved}/${mission.carts.count} SAFE +${gold}G`);
  }
  if (reward?.lumber) {
    me.lumber += reward.lumber;
    report.push('+' + reward.lumber + ' WOOD');
  }
  if (reward?.gold) {
    me.gold += reward.gold;
    report.push('+' + reward.gold + 'G');
  }
  if (reward?.rank) {
    j.rank += reward.rank;
    report.push('PIP +150 HP +15 DMG');
  }
  if (reward?.recruit) {
    if (!me.fighters.includes(reward.recruit)) {
      me.fighters.push(reward.recruit);
      report.push(base.units[reward.recruit]!.name.toUpperCase() + ' JOINS');
    } else {
      me.gold += 80;
      report.push('REINFORCEMENTS +80G');
    }
  }
  j.report = report.join(' / ');
}

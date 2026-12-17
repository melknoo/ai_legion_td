import type { GameData } from '../sim/types.ts';
import { allAchievements } from './achievements.ts';
import { allCurses } from './curses.ts';
import { allEvents, eventDef } from './events.ts';
import { findNode } from './map.ts';
import { missions } from './missions.ts';
import { pack } from './pack.ts';
import { newProfile } from './profile.ts';
import { allRelics } from './relics.ts';
import { ACT_WAVES } from './rules.ts';
import { chooseEvent, leaveEvent, newRun, type RunState } from './run.ts';
import { STORY_TEXT, allStory } from './story.ts';
import { campaignBuilders } from './draft.ts';
import { TALENT_BRANCHES, allTalents } from './talents.ts';
import { CARD_TEXT, CHOICE_TEXT, SCENE_TEXT, TALENT_TEXT, wrapLines } from './text.ts';

/**
 * Checks the content of the build in use (base plus pack) against what the screens and the run
 * rules expect. Tests of the base game and of the full game's pack both run it, so new content
 * can't overflow a card, clash with an id or break a run. Returns what is wrong (empty = fine).
 */
export function contentProblems(base: GameData): string[] {
  const problems: string[] = [];
  const bad = (what: string) => problems.push(what);
  const fits = (text: string, box: { width: number; lines: number }) => {
    const lines = wrapLines(text, box.width);
    return lines.length <= box.lines && lines.every((l) => l.length <= box.width);
  };
  const unique = (kind: string, ids: string[]) => {
    for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i))) bad(`${kind} ${id}: id used twice`);
  };
  const loud = (what: string, text: string) => {
    if (text !== text.toUpperCase()) bad(`${what}: not upper case`);
  };

  const p = pack();
  if (p.acts * ACT_WAVES > base.waves.length) bad(`pack: ${p.acts} acts need ${p.acts * ACT_WAVES} waves`);
  if (p.finale && !base.waves[p.finale.wave - 1]) bad(`pack: no finale wave ${p.finale.wave}`);

  const fork = p.story?.fork;
  if (fork) {
    if (fork.choices.length !== 2 || fork.after < 1 || fork.after >= p.acts) bad('story fork needs two options between acts');
    if (fork.title.length > 26) bad('story fork title too long');
    for (const c of fork.choices) {
      if (c.label.length > 22 || !fits(c.benefit, { width: 23, lines: 5 })) bad('story choice does not fit: ' + c.label);
    }
  }
  if (p.finale?.boss) {
    const { stages, art } = p.finale.boss;
    if (art) {
      if (art.frames.length !== stages.length * 2) bad('boss needs two poses per phase');
      for (const pose of art.frames) {
        if (pose.length !== 38 || pose.some(row => row.length !== 38 || [...row].some(c => c !== '.' && !art.colors[c]))) bad('invalid boss sprite');
      }
    }
    if (p.finale.count !== 1 || stages[0]?.at !== 1) bad('finale needs one boss and an opening stage');
    for (const [i, stage] of stages.entries()) {
      if (!(stage.at > 0 && stage.at < (stages[i - 1]?.at ?? 2))) bad('boss stage thresholds must descend');
      if (stage.escort && !base.units[stage.escort.unit]) bad('unknown boss escort');
      if (stage.title.length > 32) bad('boss stage title too long');
    }
  }

  unique('relic', allRelics().map((r) => r.id));
  for (const r of allRelics()) {
    loud(`relic ${r.id}`, r.text);
    if (!fits(r.text, CARD_TEXT)) bad(`relic ${r.id}: text does not fit its card`);
    if (wrapLines(r.name.toUpperCase(), CARD_TEXT.width).length > 2) bad(`relic ${r.id}: name longer than two lines`);
    if (!r.data && !r.run && r.id !== 'piggy-bank') bad(`relic ${r.id}: does nothing`);
    try {
      if (r.data && r.data(base) === base) bad(`relic ${r.id}: data unchanged`);
    } catch (e) {
      bad(`relic ${r.id}: ${String(e)}`);
    }
  }
  if (p.acts > 1 && allRelics().filter((r) => r.rarity === 'boss').length < 3) bad('pack: fewer than 3 boss relics for an act boss to offer');

  unique('curse', allCurses().map((c) => c.id));
  for (const c of allCurses()) {
    loud(`curse ${c.id}`, c.text);
    if (c.text.length > 44) bad(`curse ${c.id}: text longer than 44 characters`);
    if (c.name.length > 14) bad(`curse ${c.id}: name longer than 14 characters`);
    if (!c.data && !c.run) bad(`curse ${c.id}: does nothing`);
    try {
      c.data?.(base);
    } catch (e) {
      bad(`curse ${c.id}: ${String(e)}`);
    }
  }

  unique('event', allEvents().map((e) => e.id));
  for (const e of allEvents()) {
    loud(`event ${e.id}`, e.text);
    if (!base.units[e.face]) bad(`event ${e.id}: unknown portrait ${e.face}`);
    if (!fits(e.text, SCENE_TEXT)) bad(`event ${e.id}: text does not fit`);
    if (e.choices.length < 2 || e.choices.length > 3) bad(`event ${e.id}: needs 2 or 3 choices`);
    // The last choice is the way out: every run can take it.
    if (e.choices.at(-1)?.can) bad(`event ${e.id}: its last choice has a condition`);
    e.choices.forEach((c, i) => {
      const what = `event ${e.id}/${c.label}`;
      loud(what, c.label + c.text);
      if (c.label.length > 12) bad(`${what}: label longer than 12 characters`);
      if (!fits(c.text, CHOICE_TEXT)) bad(`${what}: text does not fit its card`);
      const run = eventRun(base, e.id, e.acts?.[0] ?? 1);
      const before = JSON.stringify(run);
      if (c.can && !c.can(run, base)) return bad(`${what}: the check run can't take it`);
      try {
        const after = chooseEvent(run, base, i);
        if (JSON.stringify(run) !== before) bad(`${what}: changed the run it was given`);
        if (JSON.stringify(after) !== JSON.stringify(chooseEvent(run, base, i))) bad(`${what}: differs between two tries`);
        if (after.status === 'battle') return;
        const result = after.event?.result;
        if (!result?.trim()) return bad(`${what}: no outcome text`);
        loud(`${what} outcome`, result);
        if (!fits(result, SCENE_TEXT)) bad(`${what}: outcome "${result}" does not fit`);
        const left = leaveEvent(after);
        if (left.event || (left.status !== 'map' && left.status !== 'reward')) bad(`${what}: the run is stuck after it`);
      } catch (err) {
        bad(`${what}: ${String(err)}`);
      }
    });
  }

  unique('talent', allTalents().map((t) => t.id));
  for (const t of allTalents()) {
    loud(`talent ${t.id}`, t.text);
    if (!TALENT_BRANCHES.includes(t.branch)) bad(`talent ${t.id}: unknown branch`);
    if (t.name.length > TALENT_TEXT.name) bad(`talent ${t.id}: name longer than ${TALENT_TEXT.name} characters`);
    if (t.text.length > TALENT_TEXT.text) bad(`talent ${t.id}: text longer than ${TALENT_TEXT.text} characters`);
    if (!t.costs.length || t.costs.some((c) => !(c > 0))) bad(`talent ${t.id}: needs a price for every level`);
    if (!t.run && !t.data && !t.start) bad(`talent ${t.id}: does nothing`);
    try {
      const run = newRun(base, 1, campaignBuilders(base)[0]!, { talents: { [t.id]: t.costs.length } });
      if (run.status !== 'map' && run.status !== 'reward') bad(`talent ${t.id}: the run starts in status ${run.status}`);
    } catch (e) {
      bad(`talent ${t.id}: ${String(e)}`);
    }
  }
  unique('achievement', allAchievements().map((a) => a.id));
  const fresh = newProfile('', 0);
  for (const a of allAchievements()) {
    loud(`achievement ${a.id}`, a.text);
    if (a.name.length > 18) bad(`achievement ${a.id}: name longer than 18 characters`);
    if (a.text.length > 38) bad(`achievement ${a.id}: text longer than 38 characters`);
    try {
      if (a.check(fresh) || a.check(fresh, newRun(base, 1, campaignBuilders(base)[0]!))) bad(`achievement ${a.id}: earned by a fresh slot`);
    } catch (e) {
      bad(`achievement ${a.id}: ${String(e)}`);
    }
  }
  const meta = p.meta;
  if (meta) {
    const builders = campaignBuilders(base);
    for (const b of [...meta.starters, ...Object.keys(meta.builderCosts)]) if (!builders.includes(b)) bad(`meta: unknown builder ${b}`);
    for (const b of builders) {
      const starter = meta.starters.includes(b);
      const cost = Object.hasOwn(meta.builderCosts, b) ? meta.builderCosts[b]! : 0;
      if (starter === cost > 0) bad(`meta: builder ${b} must be a starter or have a price, not ${starter ? 'both' : 'neither'}`);
    }
  }

  for (const m of missions()) {
    if (!base.waves[m.wave - 1] || !fits(m.objective, { width: 19, lines: 4 })) bad('mission: ' + m.title);
    if (m.reward?.recruit && !base.units[m.reward.recruit]) bad('mission recruit: ' + m.title);
  }
  for (const l of [...allStory(), ...missions().map(m => m.speaker)]) {
    loud(`story "${l.text.slice(0, 24)}"`, l.name + l.text);
    if (!base.units[l.face]) bad(`story: unknown portrait ${l.face}`);
    if (l.name.length > 30) bad(`story: name "${l.name}" longer than 30 characters`);
    if (!fits(l.text, STORY_TEXT)) bad(`story: "${l.text}" does not fit the box`);
  }
  return problems;
}

/** A run standing in an event, with what its choices may need: gold, lumber, a built fighter, a relic. */
export function eventRun(base: GameData, id: string, act = 1): RunState {
  if (!eventDef(id)) throw new Error(`unknown event ${id}`);
  const run = newRun(base, 4, 'clockwork');
  const node = findNode(run.map, run.map.rows[1]![0]!.id)!;
  node.kind = 'event';
  const me = run.army.players[0]!;
  me.gold = 500;
  me.lumber = 500;
  run.army.units = [{ owner: 0, def: me.fighters[0]!, col: 0, row: 0, invested: 10 }];
  return { ...run, act, relics: ['whetstone'], at: node.id, status: 'event', event: { id } };
}

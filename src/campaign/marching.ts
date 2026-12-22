// Marching: what an army can reach, the way it takes, walking it, and meeting an enemy at the end of it.
// What a step costs and where a turn ends come from src/shared/march.ts. Nothing here prices a step.
import { MARCH_UNIT, seasonOf, type CampaignArmy, type CampaignEvent, type CampaignState, type PlannedMarch } from '../shared/campaign';
import { findPath, neighbours, reach as reachable, snowbound, stepCost, turnStops, type March, type MarchMap, type Path } from '../shared/march';
import { armyById, enemies, enemyHexes, menOf, withArmy } from './armies';
import { passName, type Land } from './land';
import { roll } from './rng';

export interface Step { readonly state: CampaignState; readonly events: readonly CampaignEvent[] }

export const whoMarches = (s: CampaignState, a: CampaignArmy): March => ({ season: seasonOf(s.turn), faction: a.faction });
/** What the army has left, on the scale of the costs. */
const budget = (l: Land, a: CampaignArmy): number => (a.left >= l.full ? l.map.rules.allowance : a.left / MARCH_UNIT);
/** The cost is rounded up to a whole hundredth, so walking a way in pieces never gains anything. */
const pay = (left: number, cost: number): number => Math.max(0, left - Math.ceil(cost * MARCH_UNIT - 1e-6));

/** The marching map without the hexes enemies hold, except the one the army wants. */
function around(map: MarchMap, held: ReadonlySet<string>, goal?: string): MarchMap {
  if (!held.size) return map;
  const parts = new Map(map.parts);
  for (const h of held) if (h !== goal) parts.delete(h);
  return { ...map, parts };
}

/** The cheapest way round every enemy army. When there is none, the cheapest way up to the first enemy on it. */
function way(l: Land, s: CampaignState, a: CampaignArmy, to: string): Path | null {
  if (to === a.hex) return null;
  const held = enemyHexes(s, a.faction), who = whoMarches(s, a), clear = findPath(around(l.map, held, to), a.hex, to, who);
  if (clear || !held.size) return clear;
  const through = findPath(l.map, a.hex, to, who);
  if (!through) return null;
  const n = through.hexes.findIndex(h => held.has(h)) + 1;
  return { hexes: through.hexes.slice(0, n), costs: through.costs.slice(0, n), total: through.costs[n - 1]! };
}

export function plan(l: Land, s: CampaignState, id: number, to: string): PlannedMarch | null {
  const a = armyById(s, id), p = a && way(l, s, a, to);
  return p ? { hexes: p.hexes, stops: turnStops(p, budget(l, a), l.map.rules.allowance) } : null;
}

export function reach(l: Land, s: CampaignState, id: number): Map<string, number> {
  const a = armyById(s, id);
  if (!a) return new Map();
  const held = enemyHexes(s, a.faction), who = whoMarches(s, a), have = budget(l, a), out = reachable(around(l.map, held), a.hex, have, who);
  // An enemy's hex can be marched into but not through.
  const walked = [...out];
  for (const h of [...held].sort()) {
    let best = Infinity;
    for (const n of neighbours(h)) { const c = out.get(n); if (c !== undefined && !held.has(n)) best = Math.min(best, c + stepCost(l.map, n, h, who)); }
    if (best <= have + 1e-9) walked.push([h, best]);
  }
  const all = new Map(walked);
  // A step dearer than a whole turn is still taken by a rested army.
  if (a.left >= l.full) for (const n of neighbours(a.hex)) {
    const c = stepCost(l.map, a.hex, n, who);
    if (!all.has(n) && Number.isFinite(c) && way(l, s, a, n)?.hexes.length === 2) all.set(n, c);
  }
  return all;
}

/** Why there is no way to a hex an army could otherwise stand in. */
export function noWay(l: Land, s: CampaignState, a: CampaignArmy, to: string): string {
  const who = whoMarches(s, a), shut = snowbound(l.map, to, who.season);
  if (shut) return `Snow closes ${passName(shut)} in winter. It opens in spring.`;
  const free = who.season === 'winter' ? findPath({ ...l.map, snow: new Map() }, a.hex, to, who) : null;
  const pass = free?.hexes.map(h => l.map.snow.get(h)).find(p => p && p !== l.map.snow.get(a.hex));
  return pass ? `Snow closes ${passName(pass)} in winter, and there is no other way. It opens in spring.` : 'There is no way there by land.';
}

/**
 * Walk toward a hex as far as the army's allowance goes, and keep the goal when it is farther. An enemy in
 * the hex ends the march in the hex before it, with a battle to settle. Null when there is no way.
 */
export function walk(l: Land, s: CampaignState, a: CampaignArmy, to: string): Step | null {
  const p = way(l, s, a, to);
  if (!p) return null;
  const end = turnStops(p, budget(l, a), l.map.rules.allowance)[0]!, last = end === p.hexes.length - 1, target = p.hexes[end]!;
  if (!end) return {
    state: withArmy(s, a.id, { goal: to }),
    events: [{ kind: 'marched', text: `The ${a.name} has too little of its march left for the next step. It sets out for ${l.place(to)} next turn.`, hex: a.hex, army: a.id }],
  };
  const foes = s.armies.filter(x => x.hex === target && enemies(x.faction, a.faction)), stand = foes.length ? end - 1 : end, hex = p.hexes[stand]!;
  const events: CampaignEvent[] = [];
  if (stand) events.push({
    kind: 'marched', hex, army: a.id, path: p.hexes.slice(0, stand + 1),
    text: last && !foes.length ? `The ${a.name} arrives ${l.at(hex)}.` : l.place(hex) === l.place(to) ? `The ${a.name} is on the march ${l.at(hex)}.` : `The ${a.name} marches toward ${l.place(to)} and stops ${l.at(hex)}.`,
  });
  if (!foes.length) return { state: withArmy(s, a.id, { hex, left: pay(a.left, p.costs[end]!), goal: last ? null : to }), events };

  // Several enemies in one hex: the largest army comes out to fight, the oldest of equals.
  const foe = foes.reduce((x, y) => (menOf(y) > menOf(x) ? y : x)), r = roll(s.rng);
  events.push({ kind: 'met', hex: target, army: a.id, text: `The ${a.name} meets the ${foe.name} ${l.at(target)}.` });
  return { state: { ...withArmy(s, a.id, { hex, left: 0, goal: null }), rng: r.rng, battle: { attacker: a.id, defender: foe.id, hex: target, seed: r.value } }, events };
}

/**
 * Every army with a goal that has not marched yet this turn goes on, in the order of their ids, until one
 * meets an enemy. An army that has marched has less than a full allowance, so calling this again after the
 * battle picks up exactly the armies that were still waiting.
 */
export function walkOn(l: Land, start: Step, tellWaiting: boolean): Step {
  let state = start.state;
  const events = [...start.events];
  for (const { id } of start.state.armies) {
    if (state.battle) break;
    const a = armyById(state, id);
    if (!a?.goal || a.left < l.full) continue;
    const step = walk(l, state, a, a.goal);
    if (step) { state = step.state; events.push(...step.events); }
    else if (tellWaiting) events.push({ kind: 'marched', hex: a.hex, army: id, text: `The ${a.name} cannot go on to ${l.place(a.goal)} and waits. ${noWay(l, state, a, a.goal)}` });
  }
  return { state, events };
}

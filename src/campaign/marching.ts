// Marching: what an army can reach, the way it takes, walking it, and meeting an enemy at the end of it.
// What a step costs and where a turn ends come from src/shared/march.ts. Nothing here prices a step.
import { MARCH_UNIT, type CampaignArmy, type CampaignState, type PlannedMarch } from '../shared/campaign';
import { findPath, neighbours, reach as reachable, snowbound, stepCost, turnStops, type MarchMap, type Path } from '../shared/march';
import { armyById, enemies, farBigger, men, menOf, strongest, whoMarches, withArmy } from './armies';
import { apart, passName, type Land } from './land';
import type { News } from './news';
import { roll } from './rng';
import { HALT_NEAR, SIGHT_ARMY } from './rules';
import { eyes, knownFoes } from './sight';
import { slip } from './slip';

/** Why the player's army may not attack one it can see. Numbers only when he can count them. */
export const outnumbered = (l: Land, s: CampaignState, a: CampaignArmy, foe: CampaignArmy): string => (eyes(l, s)(foe.hex) === 'full'
  ? `The ${foe.name} has ${men(menOf(foe))}. The ${a.name} has ${menOf(a)}, far too few to attack it.`
  : `The ${a.name} is far too small to attack a host the size of the ${foe.name}.`);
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

/** The hexes of the enemies its side knows of, and those of them held by one far too big to attack. */
function foeHexes(l: Land, s: CampaignState, a: CampaignArmy): { held: Set<string>; barred: Map<string, CampaignArmy> } {
  const foes = knownFoes(l, s, a), held = new Set(foes.map(x => x.hex)), barred = new Map<string, CampaignArmy>();
  for (const hex of held) { const foe = strongest(foes.filter(x => x.hex === hex))!; if (farBigger(foe, a)) barred.set(hex, foe); }
  return { held, barred };
}

/**
 * The cheapest way round every enemy army its side knows of. When there is none, the cheapest way up to the
 * first enemy on it. An enemy far too big to attack is never on the way.
 */
function way(l: Land, s: CampaignState, a: CampaignArmy, to: string): Path | null {
  if (to === a.hex) return null;
  const { held, barred } = foeHexes(l, s, a), who = whoMarches(s, a), clear = findPath(around(l.map, held, barred.has(to) ? undefined : to), a.hex, to, who);
  if (clear || held.size === barred.size) return clear;
  const through = findPath(around(l.map, new Set(barred.keys())), a.hex, to, who);
  if (!through) return null;
  const n = through.hexes.findIndex(h => held.has(h)) + 1;
  return { hexes: through.hexes.slice(0, n), costs: through.costs.slice(0, n), total: through.costs[n - 1]! };
}
/** The army far too big to attack that bars the way there, when there would be one without it. */
function barredBy(l: Land, s: CampaignState, a: CampaignArmy, to: string): CampaignArmy | undefined {
  const { barred } = foeHexes(l, s, a);
  return barred.size ? findPath(l.map, a.hex, to, whoMarches(s, a))?.hexes.map(h => barred.get(h)).find(x => x) : undefined;
}

/** Like `reach`, only for the player's own armies: what another faction's army can do is not his to know. */
export function plan(l: Land, s: CampaignState, id: number, to: string): PlannedMarch | null {
  const a = armyById(s, id), p = a?.faction === s.player ? way(l, s, a, to) : null;
  return a && p ? { hexes: p.hexes, stops: turnStops(p, budget(l, a), l.map.rules.allowance) } : null;
}

export function reach(l: Land, s: CampaignState, id: number): Map<string, number> {
  const a = armyById(s, id);
  if (a?.faction !== s.player) return new Map();
  const { held, barred } = foeHexes(l, s, a), who = whoMarches(s, a), have = budget(l, a), out = reachable(around(l.map, held), a.hex, have, who);
  // An enemy's hex can be marched into but not through, unless he is far too big.
  const walked = [...out];
  for (const h of [...held].filter(x => !barred.has(x)).sort()) {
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

/** Why there is no way to a hex an army could otherwise stand in. It speaks only of enemies in sight. */
export function noWay(l: Land, s: CampaignState, a: CampaignArmy, to: string): string {
  const who = whoMarches(s, a), shut = snowbound(l.map, to, who.season);
  if (shut) return `Snow closes ${passName(shut)} in winter. It opens in spring.`;
  const bar = barredBy(l, s, a, to);
  if (bar) return bar.hex === to ? outnumbered(l, s, a, bar) : `The ${bar.name} is in the way ${l.at(bar.hex)}. ${outnumbered(l, s, a, bar)}`;
  const free = who.season === 'winter' ? findPath({ ...l.map, snow: new Map() }, a.hex, to, who) : null;
  const pass = free?.hexes.map(h => l.map.snow.get(h)).find(p => p && p !== l.map.snow.get(a.hex));
  return pass ? `Snow closes ${passName(pass)} in winter, and there is no other way. It opens in spring.` : 'There is no way there by land.';
}

/**
 * The player's army looks about it in every hex on its way, up to the one numbered `end`. An army he could
 * not see when he gave the order halts it, when it stands near the way still ahead. `seen` is everybody new
 * who came into sight, halt or not.
 */
function lookout(l: Land, s: CampaignState, a: CampaignArmy, hexes: readonly string[], end: number, news: News): { stop: number; halted: boolean; seen: ReadonlySet<CampaignArmy> } {
  const others = eyes(l, { ...s, armies: s.armies.filter(x => x.id !== a.id) }), fresh = s.armies.filter(x => enemies(x.faction, a.faction) && !news.known.has(x.id));
  const seen = new Set<CampaignArmy>();
  for (let i = 0; i <= end && fresh.length; i++) {
    const now = fresh.filter(x => apart(hexes[i]!, x.hex) <= SIGHT_ARMY || others(x.hex));
    now.forEach(x => seen.add(x));
    if (i < hexes.length - 1 && now.some(x => hexes.slice(i).some(h => apart(h, x.hex) <= HALT_NEAR))) return { stop: i, halted: true, seen };
  }
  return { stop: end, halted: false, seen };
}

/**
 * Walk toward a hex as far as the army's allowance goes, and keep the goal when it is farther. An enemy in
 * the hex ends the march in the hex before it, with a battle to settle, unless he is far smaller: then he
 * slips away. Null when there is no way.
 */
export function walk(l: Land, s: CampaignState, a: CampaignArmy, to: string, news: News): CampaignState | null {
  const p = way(l, s, a, to);
  if (!p) return null;
  const mine = a.faction === s.player, end = turnStops(p, budget(l, a), l.map.rules.allowance)[0]!, target = p.hexes[end]!;
  const foes = end ? s.armies.filter(x => x.hex === target && enemies(x.faction, a.faction)) : [];
  const look = mine ? lookout(l, s, a, p.hexes, foes.length ? end - 1 : end, news) : null;

  const words = (hex: string): string => (!mine ? `The ${a.name} is on the march ${l.at(hex)}.`
    : hex === to ? `The ${a.name} arrives ${l.at(hex)}.`
    : l.place(hex) === l.place(to) ? `The ${a.name} is on the march ${l.at(hex)}.` : `The ${a.name} marches toward ${l.place(to)} and stops ${l.at(hex)}.`);
  /** The army stands in the hex numbered `n` on its way and has paid for getting there. */
  const stand = (now: CampaignState, n: number, goal: string | null, text?: string): CampaignState => {
    const hex = p.hexes[n]!, next = withArmy(now, a.id, { hex, left: pay(a.left, p.costs[n]!), goal });
    if (n || text) news.walked(s, a, p.hexes.slice(0, n + 1), text ?? words(hex));
    look?.seen.forEach(x => news.spot(x));
    news.look(next);
    return next;
  };

  if (look?.halted) return stand(s, look.stop, null, `The ${a.name} halts ${l.at(p.hexes[look.stop]!)}. Another army is near its way.`);
  if (!end) {
    if (mine) news.walked(s, a, [a.hex], `The ${a.name} has too little of its march left for the next step. It sets out for ${l.place(to)} next turn.`);
    return withArmy(s, a.id, { goal: to });
  }
  if (!foes.length) return stand(s, end, target === to ? null : to);

  const foe = strongest(foes)!;
  if (farBigger(a, foe)) {
    let now = withArmy(s, a.id, { hex: p.hexes[end - 1]! });
    news.look(now);
    for (const d of foes) now = slip(l, now, d, p.hexes[end - 1]!, a, news) ?? now;
    const shut = now.armies.find(x => x.hex === target && x.id !== a.id && enemies(x.faction, a.faction));
    return shut ? stand(now, end - 1, null, mine ? `The ${a.name} halts ${l.at(p.hexes[end - 1]!)}. The ${shut.name} will not give battle and has no way out.` : undefined) : stand(now, end, target === to ? null : to);
  }
  const met = stand(s, end - 1, null);
  // Battles are the player's until there is a way to settle one without him. Others only stand and watch each other.
  if (farBigger(foe, a) || (!mine && foe.faction !== s.player)) return met;
  const r = roll(s.rng);
  news.add({ kind: 'met', hex: target, army: a.id, text: `The ${a.name} meets the ${foe.name} ${l.at(target)}.` });
  return { ...withArmy(met, a.id, { left: 0 }), rng: r.rng, battle: { attacker: a.id, defender: foe.id, hex: target, seed: r.value } };
}

/**
 * Every army with a goal that has not marched yet this turn goes on, in the order of their ids, until one
 * meets an enemy. An army that has marched has less than a full allowance, so calling this again after the
 * battle picks up exactly the armies that were still waiting.
 */
export function walkOn(l: Land, start: CampaignState, news: News, tellWaiting: boolean): CampaignState {
  let state = start;
  for (const { id } of start.armies) {
    if (state.battle) break;
    const a = armyById(state, id);
    if (!a?.goal || a.left < l.full) continue;
    const next = walk(l, state, a, a.goal, news), bar = next || a.faction !== state.player ? undefined : barredBy(l, state, a, a.goal);
    if (next) state = next;
    // An enemy he cannot attack ends the march. Snow only delays it.
    else if (bar) {
      news.add({ kind: 'spotted', hex: bar.hex, army: bar.id, text: `The ${a.name} stops on its way to ${l.place(a.goal)}. ${noWay(l, state, a, a.goal)}` });
      state = withArmy(state, id, { goal: null });
    } else if (tellWaiting && a.faction === state.player) news.walked(state, a, [a.hex], `The ${a.name} cannot go on to ${l.place(a.goal)} and waits. ${noWay(l, state, a, a.goal)}`);
  }
  return state;
}

// Marching: what an army can reach, the way it takes, walking it, and meeting an enemy at the end of it.
// What a step costs and where a turn ends come from src/shared/march.ts. Nothing here prices a step.
import { MARCH_UNIT, type CampaignArmy, type CampaignState, type PlannedMarch } from '../shared/campaign';
import { findPath, neighbours, reach as reachable, snowbound, stepCost, turnStops, type MarchMap, type Path } from '../shared/march';
import { armyById, enemies, farBigger, men, menOf, strongest, whoMarches, withArmy } from './armies';
import { passName, type Land } from './land';
import type { News } from './news';
import { roll } from './rng';
import { eyes, knownFoes, posts } from './sight';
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

/** The hexes of the enemies `foes`, and those of them held by one far too big to attack. */
function foeHexes(a: CampaignArmy, foes: readonly CampaignArmy[]): { held: Set<string>; barred: Map<string, CampaignArmy> } {
  const held = new Set(foes.map(x => x.hex)), barred = new Map<string, CampaignArmy>();
  for (const hex of held) { const foe = strongest(foes.filter(x => x.hex === hex))!; if (farBigger(foe, a)) barred.set(hex, foe); }
  return { held, barred };
}

/**
 * The cheapest way round every enemy army its side knows of. When there is none, the cheapest way up to the
 * first enemy on it. An enemy far too big to attack is never on the way.
 */
function way(l: Land, s: CampaignState, a: CampaignArmy, to: string, foes: readonly CampaignArmy[] = knownFoes(l, s, a)): Path | null {
  if (to === a.hex) return null;
  const { held, barred } = foeHexes(a, foes), who = whoMarches(s, a), clear = findPath(around(l.map, held, barred.has(to) ? undefined : to), a.hex, to, who);
  if (clear || held.size === barred.size) return clear;
  const through = findPath(around(l.map, new Set(barred.keys())), a.hex, to, who);
  if (!through) return null;
  return first(through, through.hexes.findIndex(h => held.has(h)) + 1);
}
/** The first `n` hexes of a way. */
const first = (p: Path, n: number): Path => ({ hexes: p.hexes.slice(0, n), costs: p.costs.slice(0, n), total: p.costs[n - 1]! });
/** The army far too big to attack that bars the way there, when there would be one without it. */
function barredBy(l: Land, s: CampaignState, a: CampaignArmy, to: string, foes: readonly CampaignArmy[] = knownFoes(l, s, a)): CampaignArmy | undefined {
  const { barred } = foeHexes(a, foes);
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
  const { held, barred } = foeHexes(a, knownFoes(l, s, a)), who = whoMarches(s, a), have = budget(l, a), out = reachable(around(l.map, held), a.hex, have, who);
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

/** A way the player's army takes. When `bar` is there, the way ends in the hex before that army, with no attack. */
interface Course { readonly path: Path; readonly bar?: CampaignArmy }

/** The hex of the enemy he sent the army at, or knew to be in its way with no way round, when he gave the order. */
function aimOf(l: Land, s: CampaignState, a: CampaignArmy, to: string, foes: readonly CampaignArmy[], news: News): string | undefined {
  const then = foes.filter(x => news.stood.has(x.hex)), end = then.length ? way(l, s, a, to, then)?.hexes.at(-1) ?? barredBy(l, s, a, to, then)?.hex : undefined;
  return then.some(x => x.hex === end) ? end : undefined;
}
/**
 * The way round every enemy in `foes`. When one of them holds the goal, or there is no way round, it ends in
 * the hex before him, unless he is the one the order was aimed at. Null when there is no way at all.
 */
function course(l: Land, s: CampaignState, a: CampaignArmy, to: string, foes: readonly CampaignArmy[], aim: string | undefined): Course | null {
  const clear = way(l, s, a, to, foes), end = clear?.hexes.at(-1), shut = clear ? undefined : barredBy(l, s, a, to, foes)?.hex;
  if ((end ?? shut) === aim || (clear && !foes.some(x => x.hex === end))) return clear && { path: clear };
  const path = clear ?? (shut ? findPath(l.map, a.hex, to, whoMarches(s, a)) : null);
  if (!path) return null;
  const n = path.hexes.findIndex(h => foes.some(x => x.hex === h));
  return { path: first(path, n), bar: strongest(foes.filter(x => x.hex === path.hexes[n]))! };
}

/** Where a march is going: the way, and the number on it of the hex where it ends this turn. */
interface Leg extends Course { readonly end: number }
/** Somebody new came into sight in the hex numbered `at`. */
interface Seen { readonly at: number; readonly who: readonly CampaignArmy[] }

/**
 * The player's army looks about it in every hex on its way. A sighting does not end the march: when somebody
 * new holds a hex still ahead, the army picks its way again from where it is, with what it has left.
 */
function lookout(l: Land, s: CampaignState, a: CampaignArmy, to: string, news: News): (Leg & { seen: Seen[]; aim: string | undefined }) | null {
  const rest = l.map.rules.allowance, have = budget(l, a), all = s.armies.filter(x => enemies(x.faction, a.faction)), seen: Seen[] = [];
  let foes = knownFoes(l, s, a);
  const aim = aimOf(l, s, a, to, foes, news), start = course(l, s, a, to, foes, aim);
  if (!start) return null;
  let leg: Leg = { ...start, end: turnStops(start.path, have, rest)[0]! };
  // Into the hex of an enemy it only goes after the battle, or after he has slipped away.
  for (let i = 0; i <= (leg.path.hexes[leg.end] === aim ? leg.end - 1 : leg.end) && foes.length < all.length; i++) {
    const { hexes, costs } = leg.path, see = eyes(l, s, posts(s, { army: a.id, hex: hexes[i]! })), now = all.filter(x => !foes.includes(x) && see(x.hex)), who = now.filter(x => !news.heard(x));
    if (who.length) seen.push({ at: i, who });
    foes = [...foes, ...now];
    if (!now.some(x => hexes.includes(x.hex, i + 1))) continue;
    const next = course(l, s, { ...a, hex: hexes[i]! }, to, foes, aim), on = next?.path ?? first({ ...leg.path, hexes: [hexes[i]!], costs: [0] }, 1);
    leg = {
      ...(next?.bar && { bar: next.bar }), end: i + turnStops(on, Math.max(0, have - costs[i]!), rest)[0]!,
      path: { hexes: [...hexes.slice(0, i), ...on.hexes], costs: [...costs.slice(0, i), ...on.costs.map(c => costs[i]! + c)], total: costs[i]! + on.total },
    };
  }
  return { ...leg, seen, aim };
}

/**
 * Walk toward a hex as far as the army's allowance goes, and keep the goal when it is farther. An enemy in
 * the hex ends the march in the hex before it, with a battle to settle, unless he is far smaller: then he
 * slips away. The player's army never attacks one he had not seen there when he gave the order: it goes round
 * him, or stops before him. Null when there is no way.
 */
export function walk(l: Land, s: CampaignState, a: CampaignArmy, to: string, news: News): CampaignState | null {
  const mine = a.faction === s.player, theirs = mine ? null : way(l, s, a, to);
  const leg: (Leg & { seen?: Seen[]; aim?: string | undefined }) | null = mine ? lookout(l, s, a, to, news) : theirs && { path: theirs, end: turnStops(theirs, budget(l, a), l.map.rules.allowance)[0]! };
  if (!leg) return null;
  const { path: p, end, bar } = leg, target = p.hexes[end]!, short = bar && end === p.hexes.length - 1;
  const foes = end && (!mine || target === leg.aim) ? s.armies.filter(x => x.hex === target && enemies(x.faction, a.faction)) : [];

  const words = (hex: string): string => (!mine ? `The ${a.name} is on the march ${l.at(hex)}.`
    : hex === to ? `The ${a.name} arrives ${l.at(hex)}.`
    : l.place(hex) === l.place(to) ? `The ${a.name} is on the march ${l.at(hex)}.` : `The ${a.name} marches toward ${l.place(to)} and stops ${l.at(hex)}.`);
  // The march is told in pieces, cut in every hex where somebody new came into sight. Only the last one has words.
  let from = 0;
  const cuts = [...(leg.seen ?? [])];
  const tell = (n: number): void => {
    while (cuts.length && (cuts[0]!.at < n || !cuts[0]!.at)) {
      const { at, who } = cuts.shift()!;
      if (at > from) news.walked(s, a, p.hexes.slice(from, at + 1), '');
      who.forEach(x => news.spot(x));
      from = at;
    }
  };
  /** The army stands in the hex numbered `n` on its way and has paid for getting there. */
  const stand = (now: CampaignState, n: number, goal: string | null, text?: string): CampaignState => {
    const hex = p.hexes[n]!, next = withArmy(now, a.id, { hex, left: pay(a.left, p.costs[n]!), goal });
    tell(n);
    if (n || text) news.walked(s, a, p.hexes.slice(from, n + 1), text ?? words(hex));
    cuts.forEach(c => c.who.forEach(x => news.spot(x)));
    news.look(next);
    return next;
  };

  if (short) return stand(s, end, null, `The ${a.name} stops ${l.at(target)}. The ${bar.name} is in its way.`);
  if (!end) {
    tell(0);
    if (mine) news.walked(s, a, [a.hex], `The ${a.name} has too little of its march left for the next step. It sets out for ${l.place(to)} next turn.`);
    return withArmy(s, a.id, { goal: to });
  }
  if (!foes.length) return stand(s, end, target === to ? null : to);

  const foe = strongest(foes)!;
  if (farBigger(a, foe)) {
    let now = withArmy(s, a.id, { hex: p.hexes[end - 1]! });
    tell(end);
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
 * At the end of an order: a far goal that now leads to an enemy who was not seen there when the order was given
 * is moved to the hex before him. Otherwise the army would attack him next turn, and nobody told it to.
 */
export function shorten(l: Land, s: CampaignState, news: News): CampaignState {
  let state = s;
  for (const a of s.armies) {
    const foes = a.faction === s.player && a.goal ? knownFoes(l, s, a) : [];
    if (foes.every(x => news.stood.has(x.hex))) continue;
    const c = course(l, s, a, a.goal!, foes, aimOf(l, s, a, a.goal!, foes, news));
    if (!c?.bar) continue;
    const end = c.path.hexes.at(-1)!;
    news.add({ kind: 'spotted', hex: c.bar.hex, army: c.bar.id, text: `The ${c.bar.name} is in the way of the ${a.name}, which ${end === a.hex ? 'goes no farther' : 'will stop before it'}.` });
    state = withArmy(state, a.id, { goal: end === a.hex ? null : end });
  }
  return state;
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

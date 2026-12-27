// Marching: what an army can reach, the way it takes, walking it, ground that enemies hold, and meeting one.
// What a step costs and where a turn ends come from src/shared/march.ts. Nothing here prices a step.
import { FACTION_NAMES, MARCH_UNIT, seasonOf, type CampaignArmy, type CampaignState, type PlannedMarch } from '../shared/campaign';
import { findPath, neighbours, reach as reachable, snowbound, stepCost, turnStops, type MarchMap, type Path } from '../shared/march';
import { armyById, enemies, farBigger, farMore, men, menOf, strongest, whoMarches, withArmy } from './armies';
import { allBlocks, heldBy, hostAt, knownBlocks, tooBig, type Block } from './blocks';
import { run } from './flight';
import { passName, type Land } from './land';
import type { News } from './news';
import { closedBy, openMap, trespasses } from './peace';
import { asArmy, asOne, cityOf, friends, garrisoned, garrisonOf, holderOf, holdsOut, mayTake, sideOf, take } from './places';
import { roll } from './rng';
import { ROUND_PERCENT } from './rules';
import { siegeOf } from './sieges';
import { eyes, posts } from './sight';
import { trample } from './towns';

/** Why the player's army may not attack a side he can see: an army, a garrison, or all who are in a city together. Numbers only when he can count them. */
export const outnumbered = (l: Land, s: CampaignState, a: CampaignArmy, side: readonly CampaignArmy[], foe = asOne(side)): string => (eyes(l, s)(foe.hex) === 'full'
  ? `The ${foe.name} ${side.length > 1 ? 'have' : 'has'} ${men(menOf(foe))}. The ${a.name} has ${menOf(a)}, far too few to attack it${farMore(menOf(foe), menOf(a)) ? '' : ', with the arms and armor of both'}.`
  : `The ${a.name} is far too small to attack a host the size of the ${foe.name}.`);
/** What the army has left, on the scale of the costs. */
const budget = (l: Land, a: CampaignArmy): number => (a.left >= l.full ? l.map.rules.allowance : a.left / MARCH_UNIT);
/** The cost is rounded up to a whole hundredth, so walking a way in pieces never gains anything. */
const pay = (left: number, cost: number): number => Math.max(0, left - Math.ceil(cost * MARCH_UNIT - 1e-6));

/** The marching map without some of its hexes. `but` stays. */
export function without(map: MarchMap, hexes: Iterable<string>, ...but: readonly string[]): MarchMap {
  const parts = new Map(map.parts);
  for (const h of hexes) if (!but.includes(h)) parts.delete(h);
  return { ...map, parts };
}

/** The first `n` hexes of a way. */
const first = (p: Path, n: number): Path => ({ hexes: p.hexes.slice(0, n), costs: p.costs.slice(0, n), total: p.costs[n - 1]! });
const onward = (p: Path, hex: string, cost: number): Path => ({ hexes: [...p.hexes, hex], costs: [...p.costs, p.total + cost], total: p.total + cost });

/** The ground held against an army, as it knows it. */
interface Held { readonly blocks: readonly Block[]; readonly by: ReadonlyMap<string, Block>; readonly camps: ReadonlySet<string> }
const heldFrom = (blocks: readonly Block[]): Held => ({ blocks, by: heldBy(blocks), camps: new Set(blocks.map(b => b.hex)) });

/** The cheapest way to an enemy's hex that enters no held ground on its way but his own, and that only for the attack. Null when it costs more than `most`. */
function approach(l: Land, s: CampaignState, a: CampaignArmy, foe: Block, held: Held, most: number): Path | null {
  const map = openMap(l, s, a), who = whoMarches(s, a), beside = foe.ground.has(a.hex) ? stepCost(map, a.hex, foe.hex, who) : Infinity;
  if (Number.isFinite(beside)) return { hexes: [a.hex, foe.hex], costs: [0, beside], total: beside };
  const open = without(map, held.by.keys(), a.hex), cost = reachable(open, a.hex, most, who);
  let best: { from: string; total: number } | undefined;
  for (const n of neighbours(foe.hex)) {
    const last = stepCost(map, n, foe.hex, who), mine = foe.ground.has(n) && !held.camps.has(n);
    let c = cost.get(n) ?? Infinity;
    if (c === Infinity && mine) for (const m of neighbours(n)) c = Math.min(c, (cost.get(m) ?? Infinity) + stepCost(map, m, n, who));
    if (c + last < (best?.total ?? Infinity)) best = { from: n, total: c + last };
  }
  if (!best) return null;
  return onward(findPath(without(map, held.by.keys(), a.hex, best.from), a.hex, best.from, who)!, foe.hex, stepCost(map, best.from, foe.hex, who));
}

/** The way an army takes. When `bar` is there, he holds the ground where it ends, short of the goal. One hex long: he does not let it go at all. */
interface Course { readonly path: Path; readonly bar?: Block; /** The way ends in an attack on whoever stands in the goal. */ readonly attack?: true }

/**
 * The way to a hex past the enemies in `held`. It goes round the ground they hold when that costs at most half a
 * turn more than the straight way, or still gets there this turn. Otherwise it leads straight up to that ground
 * and ends in the first hex of it. An enemy in the goal itself is attacked when `aimed`; otherwise the way ends in
 * the hex before him. From its camp before that very city an army goes straight at it, whatever the step costs: that
 * is where its engine stands (#373). Null when there is no way at all.
 */
function course(l: Land, s: CampaignState, a: CampaignArmy, to: string, held: Held, meant: boolean, have = budget(l, a)): Course | null {
  if (closedBy(l, s, a.faction, to)) return null;
  const map = openMap(l, s, a), who = whoMarches(s, a), camped = !!a.camp && l.placeAt.get(to)?.id === a.camp.place, straight = to === a.hex ? null : findPath(camped ? { ...map, parts: new Map([a.hex, to].map(h => [h, map.parts.get(h)!])) } : map, a.hex, to, who), foe = hostAt(held.blocks, to);
  // Nobody attacks a friend, whatever he was told.
  const aimed = meant && !(foe && friends(l, s, a.faction, foe.army.faction));
  if (!straight) return null;
  if (foe && aimed && tooBig(foe, a)) return { path: first(straight, 1), bar: foe };
  const last = straight.hexes.length - 1, met = straight.hexes.findIndex((h, k) => k > 0 && held.by.has(h)), most = Math.max(straight.total + (l.map.rules.allowance * ROUND_PERCENT) / 100, have) + 1e-9;
  // The straight way will do when it meets nobody's ground before the goal, or only that of the enemy it is sent at, right before him.
  const open = met < 0 || met === last || (!!foe && met === last - 1 && foe.ground.has(straight.hexes[met]!) && !held.camps.has(straight.hexes[met]!));
  const clear = open ? straight : foe ? approach(l, s, a, foe, held, most) : findPath(without(map, held.by.keys(), a.hex, to), a.hex, to, who);
  if (clear && clear.total <= most) {
    return !foe ? { path: clear } : aimed ? { path: clear, attack: true } : { path: first(clear, clear.hexes.length - 1), bar: foe };
  }
  const hex = straight.hexes[met]!;
  // Into the hex of an army or a garrison it goes only to attack. From held ground straight into held ground it goes only when it is sent there.
  const stop = held.camps.has(hex) || (met === 1 && held.by.has(a.hex)) ? met - 1 : met;
  return { path: first(straight, stop + 1), bar: held.by.get(hex)! };
}

/** Like `reach`, only for the player's own armies: what another faction's army can do is not his to know. */
export function plan(l: Land, s: CampaignState, id: number, to: string): PlannedMarch | null {
  const a = armyById(s, id), c = a?.faction === s.player ? course(l, s, a, to, heldFrom(knownBlocks(l, s, a)), true) : null;
  if (!a || !c || c.path.hexes.length < 2) return null;
  return { hexes: c.path.hexes, stops: turnStops(c.path, budget(l, a), l.map.rules.allowance), ...(c.bar && (c.bar.place ? { blockedAt: c.bar.place.id } : { blockedBy: c.bar.army.id })) };
}

/** Held ground is reached and not passed. Hexes in the order march.ts finds them, then held ones by name. */
export function reach(l: Land, s: CampaignState, id: number): Map<string, number> {
  const a = armyById(s, id);
  if (a?.faction !== s.player) return new Map();
  const map = openMap(l, s, a), held = heldFrom(knownBlocks(l, s, a)), who = whoMarches(s, a), have = budget(l, a), free = reachable(without(map, held.by.keys(), a.hex), a.hex, have, who), all = new Map(free);
  const from = (h: string, near: (n: string) => number): void => {
    let best = Infinity;
    for (const n of neighbours(h)) best = Math.min(best, near(n) + stepCost(map, n, h, who));
    if (best <= have + 1e-9) all.set(h, best);
  };
  const edge = [...held.by.keys()].filter(h => h !== a.hex && !held.camps.has(h)).sort();
  for (const h of edge) from(h, n => free.get(n) ?? Infinity);
  const upTo = new Map(all);
  for (const h of [...held.camps].sort()) {
    const foe = hostAt(held.blocks, h)!;
    // From beside him the attack is one step.
    if (!tooBig(foe, a) && !friends(l, s, a.faction, foe.army.faction)) from(h, foe.ground.has(a.hex) ? n => (n === a.hex ? 0 : Infinity) : n => (free.has(n) || foe.ground.has(n) ? upTo.get(n) ?? Infinity : Infinity));
  }
  // A step dearer than a whole turn is still taken by a rested army.
  if (a.left >= l.full) for (const n of neighbours(a.hex)) {
    const c = stepCost(map, a.hex, n, who);
    if (!all.has(n) && Number.isFinite(c) && !tooBigIn(held, n, a)) { const way = course(l, s, a, n, held, true); if (way && !way.bar && way.path.hexes.length === 2) all.set(n, c); }
  }
  // Out of land that is closed to it, it may only leave.
  if (trespasses(l, s, a)) for (const h of [...all.keys()]) if (h !== a.hex && closedBy(l, s, a.faction, h)) all.delete(h);
  return all;
}
const tooBigIn = (held: Held, hex: string, a: CampaignArmy): boolean => { const b = hostAt(held.blocks, hex); return !!b && tooBig(b, a); };

/** The ground that armies in sight hold against one of the player's, and who holds it. */
export function holds(l: Land, s: CampaignState, id: number): Map<string, number> {
  const a = armyById(s, id);
  return new Map(a?.faction === s.player ? [...heldBy(knownBlocks(l, s, a).filter(b => !b.place))].map(([h, b]) => [h, b.army.id]) : []);
}

/** Whoever does not let the player's army set out for a hex, if somebody does. */
export function barredBy(l: Land, s: CampaignState, a: CampaignArmy, to: string): Block | undefined {
  const c = course(l, s, a, to, heldFrom(knownBlocks(l, s, a)), true);
  return c && c.path.hexes.length < 2 ? c.bar : undefined;
}
/** Why an army cannot set out for a hex it could otherwise stand in. It speaks only of enemies in sight. */
export function noWay(l: Land, s: CampaignState, a: CampaignArmy, to: string, news: News): string {
  const who = whoMarches(s, a), shut = snowbound(l.map, to, who.season), border = closedBy(l, s, a.faction, to);
  if (border) return `You are at peace with ${FACTION_NAMES[border]}. Your armies may not enter its land.`;
  if (shut && shut !== l.map.snow.get(a.hex)) return `Snow closes ${passName(shut)} in winter. It opens in spring.`;
  const bar = barredBy(l, s, a, to);
  if (bar) {
    if (friends(l, s, a.faction, bar.army.faction)) return `The ${bar.army.name} stands ${news.at(bar.hex)}, and you are at peace with ${FACTION_NAMES[bar.army.faction]}. March another way.`;
    if (bar.hex === to && tooBig(bar, a)) return outnumbered(l, s, a, bar.side);
    return `The ${bar.army.name} bars the way ${news.at(bar.hex)}. ${tooBig(bar, a) ? outnumbered(l, s, a, bar.side) : 'Attack it, or march another way.'}`;
  }
  if (findPath(l.map, a.hex, to, who) && !findPath(openMap(l, s, a), a.hex, to, who)) return 'The only way there leads through the land of a faction you are at peace with. Your armies may not enter it.';
  const free = who.season === 'winter' ? findPath({ ...l.map, snow: new Map() }, a.hex, to, who) : null;
  const pass = free?.hexes.map(h => l.map.snow.get(h)).find(p => p && p !== l.map.snow.get(a.hex));
  return pass ? `Snow closes ${passName(pass)} in winter, and there is no other way. It opens in spring.` : 'There is no way there by land.';
}

/** Where a march is going: the way, and the number on it of the hex where it ends this turn. */
interface Leg extends Course { readonly end: number }
/** Somebody new came into sight in the hex numbered `at`. */
interface Seen { readonly at: number; readonly who: readonly CampaignArmy[] }

/**
 * Whether a march to this hex was meant as an attack on whoever stands there. On an army only when he had seen
 * one there when he gave the order; on a garrison when he knew that there is a place.
 */
const meant = (to: string, blocks: readonly Block[], news: News): boolean => blocks.every(b => b.hex !== to || (b.place ? news.knew(to) : news.stood.has(to)));

/**
 * The player's army looks about it in every hex on its way. A sighting does not end the march: when somebody
 * new holds ground still ahead, the army picks its way again from where it is, with what it has left.
 */
function lookout(l: Land, s: CampaignState, a: CampaignArmy, to: string, news: News): (Leg & { seen: Seen[] }) | null {
  const rest = l.map.rules.allowance, have = budget(l, a), all = allBlocks(l, s, a), see0 = eyes(l, s), seen: Seen[] = [], keys = new Set(all.filter(b => see0(b.hex)).map(b => b.key));
  const known = (): Block[] => all.filter(b => keys.has(b.key));
  const start = course(l, s, a, to, heldFrom(known()), meant(to, known(), news));
  if (!start || (start.path.hexes.length < 2 && (meant(to, known(), news) || start.bar!.hex !== to))) return null;
  let leg: Leg = { ...start, end: turnStops(start.path, have, rest)[0]! };
  // Into the hex of an enemy it only goes after the battle, or after he has run.
  for (let i = 0; i <= (leg.attack && leg.end === leg.path.hexes.length - 1 ? leg.end - 1 : leg.end) && keys.size < all.length; i++) {
    const { hexes, costs } = leg.path, see = eyes(l, s, posts(s, { army: a.id, hex: hexes[i]! })), now = all.filter(b => !keys.has(b.key) && see(b.hex)), who = now.filter(b => !b.place && !news.heard(b.army)).map(b => b.army);
    if (who.length) seen.push({ at: i, who });
    now.forEach(b => keys.add(b.key));
    if (!now.some(b => hexes.some((h, k) => (k > i || (k === i && i > 0)) && b.ground.has(h)))) continue;
    const held = heldFrom(known()), here = i > 0 ? held.by.get(hexes[i]!) : undefined, foe = hostAt(held.blocks, to);
    // He finds himself on held ground, or goes on by what he knows now.
    const next = here ? undefined : course(l, s, { ...a, hex: hexes[i]! }, to, held, meant(to, held.blocks, news) && !(foe && tooBig(foe, a)), Math.max(0, have - costs[i]!));
    const on = next?.path ?? first({ ...leg.path, hexes: [hexes[i]!], costs: [0] }, 1), bar = here ?? next?.bar;
    leg = {
      ...(bar && { bar }), ...(next?.attack && { attack: true as const }), end: i + turnStops(on, Math.max(0, have - costs[i]!), rest)[0]!,
      path: { hexes: [...hexes.slice(0, i), ...on.hexes], costs: [...costs.slice(0, i), ...on.costs.map(c => costs[i]! + c)], total: costs[i]! + on.total },
    };
  }
  return { ...leg, seen };
}

/** The way of an army a steward runs. He knows where everybody is, keeps off the passes before winter, and does not lead a small army up to a big one. */
function sent(l: Land, s: CampaignState, a: CampaignArmy, to: string, dares: (foe: Block) => boolean): Leg | null {
  const held = heldFrom(allBlocks(l, s, a)), c = course(l, s, a, to, held, held.blocks.every(b => b.hex !== to || !friends(l, s, a.faction, b.army.faction)));
  if (!c || c.path.hexes.length < 2 || (c.bar && !dares(c.bar))) return null;
  const { hexes } = c.path, snow = (k: number): boolean => seasonOf(s.turn + 1) === 'winter' && l.map.snow.has(hexes[k]!);
  let end = turnStops(c.path, budget(l, a), l.map.rules.allowance)[0]!;
  const fights = (): boolean => !!c.attack && end === hexes.length - 1;
  if (!snow(0)) while (end > 0 && (snow(end) || (fights() && snow(end - 1)))) end--;
  return end || !snow(0) ? { ...c, end } : null;
}

/**
 * Walk toward a hex as far as the army's allowance goes, and keep the goal when it is farther. The march ends in
 * the first hex of ground that an enemy holds, and the goal with it. An enemy in the goal itself is attacked from
 * the hex before it: there is a battle to settle, unless he is far smaller. Then he runs, if he is not in a city of
 * his own and was not ordered to make a stand. The player's army never
 * attacks an army he had not seen there when he gave the order. Null when it cannot set out.
 */
export function walk(l: Land, s: CampaignState, a: CampaignArmy, to: string, news: News, dares: (foe: Block) => boolean = () => true): CampaignState | null {
  const mine = a.faction === s.player, leg: (Leg & { seen?: Seen[] }) | null = mine ? lookout(l, s, a, to, news) : sent(l, s, a, to, dares);
  if (!leg) return null;
  const { path: p, end, bar } = leg, last = p.hexes.length - 1, target = p.hexes[end]!, before = heldBy(knownBlocks(l, s, a));
  // From held ground straight into held ground: that takes the whole turn, or nobody could hold a road.
  const creeps = end === 1 && !leg.attack && before.has(a.hex) && before.has(target);

  const words = (hex: string): string => (!mine ? `The ${a.name} is on the march ${news.at(hex)}.`
    : hex === to ? `The ${a.name} arrives ${news.at(hex)}.`
    : news.place(hex) === news.place(to) ? `The ${a.name} is on the march ${news.at(hex)}.` : `The ${a.name} marches toward ${news.place(to)} and stops ${news.at(hex)}.`);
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
    const hex = p.hexes[n]!;
    let next = withArmy(now, a.id, { hex, left: creeps ? 0 : pay(a.left, p.costs[n]!), goal });
    tell(n);
    if (mine) p.hexes.slice(0, n + 1).forEach(h => news.trod.add(h));
    if (n || text) news.walked(s, a, p.hexes.slice(from, n + 1), text ?? words(hex));
    cuts.forEach(c => c.who.forEach(x => news.spot(x)));
    news.look(next);
    next = trample(l, next, a, p.hexes.slice(1, n + 1), news);
    // Whoever walks into a place of the enemy with nobody inside has taken it.
    for (const h of p.hexes.slice(1, n + 1)) { const x = l.placeAt.get(h); if (x && mayTake(l, next, a.faction, x, to) && !garrisonOf(next, x.id).length) next = take(l, next, x, a, news); }
    return next;
  };

  if (!end) {
    tell(0);
    // He stands there already and cannot go on, because somebody he had not seen when he gave the order is in the way.
    if (bar && !last) return stand(s, 0, null, `The ${a.name} stops ${news.at(target)}. The ${bar.army.name} is in its way.`);
    if (mine) news.walked(s, a, [a.hex], `The ${a.name} has too little of its march left for the next step. It sets out for ${news.place(to)} next turn.`);
    return withArmy(s, a.id, { goal: to });
  }
  if (bar && end === last) { if (mine) p.hexes.forEach(h => news.trod.add(h)); return stand(s, end, null, mine ? `The ${a.name} stops ${news.at(target)}. The ${bar.army.name} is in its way.` : undefined); }
  if (!leg.attack || end < last) return stand(s, end, target === to ? null : to);

  // An attack on whoever is in the goal.
  const all = (now: CampaignState): CampaignArmy[] => now.armies.filter(x => x.hex === target && enemies(x.faction, a.faction));
  let now = s;
  const host = strongest(all(s)), runs = host && farBigger(a, host) ? all(s).filter(x => !holdsOut(l, s, x)) : [];
  if (runs.length) {
    now = withArmy(now, a.id, { hex: p.hexes[end - 1]! });
    tell(end);
    news.look(now);
    for (const d of runs) now = run(l, now, d, p.hexes[end - 1]!, a, false, news) ?? now;
  }
  // Whoever has no way out fights, however few they are. So does a garrison, and an army in its own city or on a stand.
  const pl = l.placeAt.get(target), inside = pl && enemies(a.faction, holderOf(now, pl)) && garrisonOf(now, pl.id).length ? pl : undefined, foe = strongest(all(now)) ?? (inside && asArmy(now, inside));
  if (!foe) return stand(now, end, null);
  const side = sideOf(l, now, foe), one = asOne(side), city = foe.id ? cityOf(l, now, foe) : inside;
  if (farBigger(one, a)) return stand(now, end - 1, null, mine ? `The ${a.name} halts ${news.at(p.hexes[end - 1]!)}. ${outnumbered(l, now, a, side)}` : undefined);
  const met = stand(now, end - 1, null);
  const r = roll(s.rng);
  // A battle between two others is settled at once (season.ts), and he hears of it when it is.
  if (mine || foe.faction === s.player) news.add({ kind: 'met', hex: target, army: a.id, ...(city && { place: city.id }), text: garrisoned(side) ? `The ${a.name} attacks the ${one.name}.` : `The ${a.name} meets the ${one.name} ${news.at(target)}.` });
  // Whoever attacks holds no ground any more, also when he did not have to take a step for it.
  return { ...withArmy(met, a.id, { left: 0, stand: false }), rng: r.rng, battle: { attacker: a.id, defender: foe.id, ...(city && { place: city.id }), hex: target, seed: r.value, ...siegeOf(met, armyById(met, a.id)!, city) } };
}

/**
 * At the end of an order: a far goal where an enemy army stands now that was not seen there when the order was given
 * is moved to the hex before it. Otherwise the player's army would attack it next turn, and nobody told it to.
 */
export function shorten(l: Land, s: CampaignState, news: News): CampaignState {
  let state = s;
  for (const a of s.armies) {
    if (a.faction !== s.player || !a.goal || news.stood.has(a.goal)) continue;
    const blocks = knownBlocks(l, s, a), foe = hostAt(blocks, a.goal);
    if (!foe || foe.place) continue;
    const c = course(l, s, a, a.goal, heldFrom(blocks), false), end = c?.path.hexes.at(-1) ?? a.hex;
    news.add({ kind: 'spotted', faction: a.faction, hex: foe.hex, army: foe.army.id, text: `The ${foe.army.name} is in the way of the ${a.name}, which ${end === a.hex ? 'goes no farther' : 'will stop before it'}.` });
    state = withArmy(state, a.id, { goal: end === a.hex ? null : end });
  }
  return state;
}

/** The hex from which a steward's army would attack a place, or null when it has no way there. */
export function beside(l: Land, s: CampaignState, a: CampaignArmy, to: string, dares: (foe: Block) => boolean): string | null {
  const c = course(l, s, a, to, heldFrom(allBlocks(l, s, a)), true);
  return c && c.path.hexes.at(-1) === to && (!c.bar || dares(c.bar)) ? c.path.hexes.at(-2) ?? null : null;
}

/** One of the player's armies goes on toward its goal. */
export function goOn(l: Land, s: CampaignState, a: CampaignArmy, goal: string, news: News, tellWaiting: boolean): CampaignState {
  const next = walk(l, s, a, goal, news);
  if (next) return next;
  // An enemy who does not let it go ends the march. Snow only delays it.
  const bar = barredBy(l, s, a, goal), why = noWay(l, s, a, goal, news);
  if (bar) {
    news.add({ kind: 'spotted', faction: a.faction, hex: bar.hex, ...(!bar.place && { army: bar.army.id }), ...(bar.place && { place: bar.place.id }), text: `The ${a.name} stops on its way to ${news.place(goal)}. ${why}` });
    return withArmy(s, a.id, { goal: null });
  }
  if (tellWaiting) news.walked(s, a, [a.hex], `The ${a.name} cannot go on to ${news.place(goal)} and waits. ${why}`);
  return s;
}

/** An army in land that is closed to it goes out by the shortest way (#378). When it cannot, it waits. */
export function leave(l: Land, s: CampaignState, a: CampaignArmy, news: News): CampaignState {
  const map = openMap(l, s, a), taken = new Set(s.armies.map(x => x.hex)), cost = reachable(map, a.hex, Infinity, whoMarches(s, a));
  const out = [...cost].filter(([h]) => !taken.has(h) && !closedBy(l, s, a.faction, h) && !l.placeAt.has(h)).sort((x, y) => x[1] - y[1] || (x[0] < y[0] ? -1 : 1)).slice(0, 6);
  for (const [hex] of out) { const next = walk(l, s, a, hex, news, () => false); if (next) return next; }
  return withArmy(s, a.id, { goal: null });
}

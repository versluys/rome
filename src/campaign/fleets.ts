// Fleets (#316): building ships, splitting a fleet (#319), going aboard and ashore, what the player sees of other fleets, and what happens to
// ships at the start of a turn. Sailing is in sailing.ts, sea battles in seabattle.ts, the stewards' ships in admirals.ts.
import { FACTION_NAMES, MARCH_UNIT, type CampaignArmy, type CampaignFleet, type CampaignState, type CampaignUnit, type HarborView, type SeaApi, type SeaOrder, type Ship, type ShipBuild, type ShipView, type Sighting, type SideId, peopleOf } from '../shared/campaign';
import { neighbours, stepCost } from '../shared/march';
import { armyById, enemies, farBigger, inOrder, isGeneral, men, menOf, strongest, withArmy, withoutArmy } from './armies';
import { yardSlots } from './built';
import { draw, pay } from './economy';
import { apart, type Land, type Place } from './land';
import { noWay, outnumbered, walk } from './marching';
import { misled, unled } from './elites';
import { arm, bronzeAt, drawsOn, storeOf } from './metal';
import type { News } from './news';
import { closedBy, atPeace } from './peace';
import { asArmy, asOne, cityOf, fights, garrisoned, garrisonOf, holderOf, mayTake, sideOf, take } from './places';
import { newArmy, pick, tooMany } from './ranks';
import { roll } from './rng';
import { FLEET_SIZES, REFIT } from './rules';
import { crewEats, roomOf, SHIP_LIST, SHIPS, shipType } from './ships';
import { siegeOf } from './sieges';
import { eyes } from './sight';
import { trample } from './towns';
import { holds, mayEnter, type Port } from './water';
import { portStartedWith, purseOf } from './sides';

type Of<K extends SeaOrder['kind']> = Extract<SeaOrder, { kind: K }>;

// ---- The state ----

export const fleetsOf = (s: CampaignState, f: SideId): CampaignFleet[] => (s.fleets ?? []).filter(x => x.faction === f);
export const fleetById = (s: CampaignState, id: number): CampaignFleet | undefined => s.fleets?.find(f => f.id === id);
/** The state with these fleets, by id. With none there is no list, so a campaign without ships stays as it always was. */
export function withFleets(s: CampaignState, fleets: readonly CampaignFleet[]): CampaignState {
  const { fleets: _, ...rest } = s, all = fleets.filter(f => f.ships.length).sort((a, b) => a.id - b.id);
  return all.length ? { ...rest, fleets: all } : rest;
}
const withYards = (s: CampaignState, yards: readonly ShipBuild[]): CampaignState => { const { shipyards: _, ...rest } = s; return yards.length ? { ...rest, shipyards: yards } : rest; };
export type FleetChange = { [K in keyof CampaignFleet]?: K extends 'goal' ? string | null : K extends 'army' ? CampaignArmy | null : CampaignFleet[K] };
/** One fleet changed. A null goal or army takes it out. A fleet with no ships is gone. */
export function withFleet(s: CampaignState, id: number, c: FleetChange): CampaignState {
  return withFleets(s, (s.fleets ?? []).map(f => {
    if (f.id !== id) return f;
    const { goal: g, army: a, ...rest } = c, { goal: was, army: had, ...base } = f, goal = g === undefined ? was : g, army = a === undefined ? had : a;
    return { ...base, ...rest, ...(goal && { goal }), ...(army && { army }) };
  }));
}

const ORDINALS = ['', 'Second ', 'Third ', 'Fourth ', 'Fifth ', 'Sixth ', 'Seventh ', 'Eighth ', 'Ninth ', 'Tenth '];
function fleetName(s: CampaignState, f: SideId): string {
  const used = new Set((s.fleets ?? []).map(x => x.name)), name = (i: number): string => (i < ORDINALS.length ? `${ORDINALS[i]!}${FACTION_NAMES[f]} fleet` : `${FACTION_NAMES[f]} fleet no. ${i + 1}`);
  let i = 0;
  while (used.has(name(i))) i++;
  return name(i);
}

/** With no land near. */
export const FAR = 'on the open sea';
/** "off the Willapa region", or what the hex is called on land and on rivers. */
export function atSea(l: Land, news: News, hex: string): string {
  if (l.map.parts.has(hex)) return news.at(hex);
  const seen = new Set([hex]);
  let edge = [hex];
  for (let ring = 0; ring < 4; ring++) {
    edge = edge.flatMap(neighbours).filter(h => !seen.has(h) && !!seen.add(h));
    const land = edge.find(h => l.map.parts.has(h) && l.regionOf.has(h));
    if (land) return `off the ${l.placeById.get(`capital:${l.regionOf.get(land)!}`)!.name} region`;
  }
  return FAR;
}

/** The water a fleet keeps others out of: its own hex and those beside it that it could sail into. */
export const guarded = (l: Land, s: CampaignState, f: CampaignFleet): string[] => [f.hex, ...(l.water.steps.get(f.hex) ?? []).map(x => x.to).filter(h => mayEnter(l.water, s, f.faction, h))];
/** Fleets that fight those of a faction, by id. Like armies: until Phase 5 only the player and another. */
export const foesOf = (s: CampaignState, f: SideId): CampaignFleet[] => (s.fleets ?? []).filter(x => fights(s, x.faction, f));

// ---- Building ----

/** What can be built in a harbor: the ships of the people who live there, whoever holds it (Eric, Dec 27). */
export const buildable = (p: Port): readonly string[] => SHIP_LIST[p.home];
const onStocks = (s: CampaignState, p: Port): ShipBuild[] => (s.shipyards ?? []).filter(b => b.harbor === p.id);
/** An enemy army in or beside the harbor, or an enemy fleet that guards its water. Both are always in sight. */
export function shutIn(l: Land, s: CampaignState, p: Port): boolean {
  const f = holds(s, p), near = new Set([p.hex, ...neighbours(p.hex)]);
  return s.armies.some(a => enemies(a.faction, f) && !atPeace(s, a.faction, f) && near.has(a.hex)) || foesOf(s, f).some(x => guarded(l, s, x).includes(p.hex));
}
/** Whether the holder of a harbor can lay down this ship now, or why not. */
export function canBuild(l: Land, s: CampaignState, p: Port, t: string): true | string {
  const f = holds(s, p), all = buildable(p);
  if (!all.length) return `${p.name} has no shipwrights. In a harbor taken from others the people there would build for you.`;
  if (!all.includes(t)) return 'Nobody there knows how to build those ships.';
  const type = shipType(t), { coin } = purseOf(s, f), ready = s.economy!.men[p.region] ?? 0;
  if (s.regions[p.region] !== f) return 'The men of the region serve whoever holds its capital.';
  if (shutIn(l, s, p)) return 'An enemy lies before the harbor.';
  if (onStocks(s, p).length >= yardSlots(l, s, p)) return `${p.name} can build no more at a time.`;
  if (coin < type.coin) return `It costs ${type.coin} coin, and you have ${coin}.`;
  const from = helpers(l, s, p), hands = from.reduce((n, x) => n + (s.economy!.men[x.region] ?? 0), ready);
  if (hands < type.men) return `It takes ${type.men} men, and ${from.length ? 'this region and those of your other harbors have' : 'the region has'} ${hands}.`;
  // Men first: no bronze would help an island that has not the men.
  const yard = yardOf(l, p), has = !type.bronze ? 0 : from.length ? [...new Set([p, ...from].flatMap(x => drawsOn(l, s, yardOf(l, x))))].reduce((n, x) => n + (storeOf(s, x.id).bronze ?? 0), 0) : bronzeAt(l, s, yard);
  return has >= (type.bronze ?? 0) || `It takes ${type.bronze} bronze, and ${from.length ? `${yard.name} and your other harbors` : yard.name} can draw on ${has}.`;
}
/** The capital of a harbor's region. Its stores, and those it can draw on, arm the ships. */
const yardOf = (l: Land, p: Port): Place => l.places.find(x => x.kind === 'capital' && x.region === p.region)!;
/**
 * In a harbor taken from others the people there build the ship, and what they lack of a crew and of bronze comes over the water from his
 * other harbors, the nearest first: one harbor of each region he holds, and none that an enemy shuts in. An island would never have either
 * (Eric, Dec 27: "if Morivik captures Avalon, they can build the ramming boats"). A harbor that was his from the start has to do with its own.
 */
function helpers(l: Land, s: CampaignState, p: Port): Port[] {
  const f = holds(s, p), regions = new Set([p.region]);
  if (portStartedWith(s, p) === f) return [];
  return l.water.ports.filter(x => x !== p && holds(s, x) === f && s.regions[x.region] === f && !shutIn(l, s, x)).sort((a, b) => apart(a.hex, p.hex) - apart(b.hex, p.hex) || (a.id < b.id ? -1 : 1)).filter(x => !regions.has(x.region) && !!regions.add(x.region));
}
/** Coin, men and bronze are paid, and the ship is laid down. Ask `canBuild` first. */
export function layKeel(l: Land, s: CampaignState, p: Port, t: string): CampaignState {
  const f = holds(s, p), type = shipType(t), used = new Set([...(s.fleets ?? []).flatMap(x => x.ships), ...(s.shipyards ?? [])].map(x => x.name)), base = `${p.name} ${type.label}`;
  let name = base;
  for (let i = 2; used.has(name); i++) name = `${base} ${i}`;
  let paid = pay(s, f, -type.coin), crew = type.men, bronze = type.bronze ?? 0;
  for (const x of [p, ...helpers(l, s, p)]) {
    const some = Math.min(crew, paid.economy!.men[x.region] ?? 0), metal = bronze && Math.min(bronze, bronzeAt(l, paid, yardOf(l, x)));
    if (some) paid = draw(l, paid, x.region, some, f);
    if (metal) paid = arm(l, paid, yardOf(l, x), metal);
    crew -= some; bronze -= metal;
  }
  return withYards({ ...paid, nextId: s.nextId + 1 }, [...(s.shipyards ?? []), { id: s.nextId, faction: f, harbor: p.id, t, name, ready: s.turn + type.turns }]);
}

/** The start of a turn: fleets are rested, those in a harbor of their own are mended, and new ships join the fleet that lies there. */
export function putToSea(l: Land, start: CampaignState, news: News): CampaignState {
  let s = start;
  const own = (hex: string, f: SideId): boolean => { const p = l.water.portAt.get(hex); return !!p && holds(s, p) === f; };
  if (s.fleets) s = withFleets(s, s.fleets.map(f => ({ ...f, left: l.full, ships: own(f.hex, f.faction) ? f.ships.map(x => ({ ...x, hull: Math.min(100, x.hull + REFIT) })) : f.ships, ...(f.army && { army: { ...f.army, left: l.full } }) })));
  for (const b of start.shipyards ?? []) {
    const p = l.water.ports.find(x => x.id === b.harbor), mine = b.faction === s.player;
    if (!p || holds(s, p) !== b.faction) {
      s = withYards(s, s.shipyards!.filter(x => x.id !== b.id));
      if (mine && p) news.add({ kind: 'ships', hex: p.hex, text: `The ${b.name} are lost with their harbor.` });
      continue;
    }
    if (b.ready > s.turn) continue;
    s = withYards(s, s.shipyards!.filter(x => x.id !== b.id));
    const ship: Ship = { id: b.id, t: b.t, name: b.name, hull: 100 }, lie = fleetsOf(s, b.faction).filter(f => f.hex === p.hex), there = lie.find(f => !f.goal) ?? lie[0]; // of several, the oldest that is not about to sail
    s = there ? withFleet(s, there.id, { ships: [...there.ships, ship] }) : { ...withFleets(s, [...(s.fleets ?? []), { id: s.nextId, faction: b.faction, name: fleetName(s, b.faction), hex: p.hex, left: l.full, ships: [ship] }]), nextId: s.nextId + 1 };
    if (mine) news.add({ kind: 'ships', hex: p.hex, text: `The ${b.name} are afloat ${news.at(p.hex)}.` });
  }
  return s;
}

// ---- Splitting ----

/** These squadrons become a fleet of their own in the same hex, with the season the old one has left. What it was told to do stays with the old one, and so does the army aboard. */
function detach(s: CampaignState, f: CampaignFleet, ids: readonly number[], news: News): CampaignState | string {
  if (!ids.length) return 'Pick at least one squadron.';
  if (new Set(ids).size !== ids.length || ids.some(id => !f.ships.some(x => x.id === id))) return `Not all of those squadrons are in the ${f.name}.`;
  const out = f.ships.filter(x => ids.includes(x.id)), stay = f.ships.filter(x => !ids.includes(x.id)), room = roomOf({ ships: stay });
  if (!stay.length) return `At least one squadron has to stay with the ${f.name}.`;
  if (f.army && menOf(f.army) > room) return `The ${f.army.name} aboard has ${men(menOf(f.army))}, and the squadrons that stay have room for ${room}.`;
  const made: CampaignFleet = { id: s.nextId, faction: f.faction, name: fleetName(s, f.faction), hex: f.hex, left: f.left, ships: out }, next = withFleet(s, f.id, { ships: stay });
  news.add({ kind: 'sailed', hex: f.hex, fleet: made.id, text: `${out.length === 1 ? '1 squadron leaves' : `${out.length} squadrons leave`} the ${f.name}. The ${made.name} lies beside it.` });
  return { ...withFleets(next, [...next.fleets!, made]), nextId: s.nextId + 1 };
}

// ---- Aboard and ashore ----

/** What it takes to go aboard or ashore in a hex, in hundredths (`board` in the movement file). */
export const boarding = (l: Land, s: CampaignState, f: SideId, hex: string): number => { const p = l.water.portAt.get(hex); return Math.round(l.water.rules.board[p && holds(s, p) === f ? 'harbor' : 'shore'] * MARCH_UNIT); };

/** Why these men do not all find room on the fleet, beside those who are aboard already. */
function noRoom(f: CampaignFleet, who: string, units: readonly CampaignUnit[]): string | undefined {
  const room = roomOf(f), on = f.army ? menOf(f.army) : 0, come = menOf({ units });
  if (on + come > room) return `The ${f.name} has room for ${men(room)}${on ? `, and ${on} are aboard already` : ''}. ${who} ${come}.`;
  return tooMany(units.length + (f.army?.units.length ?? 0)) ?? (f.army && misled([...f.army.units, ...units]));
}
/** An army beside the fleet goes aboard, and becomes one with the army that is there already. With too little of the season left it waits for the next. */
function goAboard(l: Land, s: CampaignState, a: CampaignArmy, f: CampaignFleet, news: News): CampaignState {
  const left = Math.min(a.left, f.left) - boarding(l, s, a.faction, a.hex);
  if (left < 0) {
    if (a.boards !== f.id || a.goal) news.add({ kind: 'ranks', hex: a.hex, army: a.id, text: `The ${a.name} waits beside the ${f.name} and goes aboard next turn.` });
    return withArmy(s, a.id, { goal: null, joins: null, boards: f.id });
  }
  const { goal: _, joins: __, stand: ___, boards: ____, camp: _____, ...army } = a, on = f.army, general = (x: CampaignArmy): boolean => x.units.some(isGeneral);
  // As when two armies join: the one with the general keeps its name, or else the one that was aboard first.
  const into = on && !(general(army) && !general(on)) ? on : army, units = on ? inOrder([...on.units, ...army.units]) : army.units;
  news.add({ kind: 'sailed', hex: f.hex, fleet: f.id, army: a.id, text: `The ${a.name} goes aboard the ${f.name} ${news.at(f.hex)}${on ? ` and joins the ${on.name}` : ''}.` });
  return withFleet(withoutArmy(s, a.id), f.id, { left, army: { ...into, units, left } });
}
function embark(l: Land, s: CampaignState, a: CampaignArmy, f: CampaignFleet, ids: readonly number[] | undefined, news: News): CampaignState | string {
  const got = ids ? pick(a.units, ids, `in the ${a.name}`) : { out: a.units, stay: [] };
  if (typeof got === 'string') return got;
  const was = unled(a.units), full = noRoom(f, got.stay.length ? 'The units you picked have' : `The ${a.name} has`, got.out) ?? misled(got.stay, was) ?? misled(got.out, was);
  if (full) return full;
  if (f.hex !== a.hex && l.noGround(f.hex)) return `The ${f.name} lies at sea, where no army can walk. Bring it to a harbor or a coast first.`;
  const parted = got.stay.length ? newArmy(withArmy(s, a.id, { units: got.stay }), a.faction, a.hex, a.left, got.out) : { state: s, army: a };
  if (f.hex === a.hex) return goAboard(l, parted.state, parted.army, f, news);
  const next = walk(l, parted.state, parted.army, f.hex, news);
  return next ? withArmy(next, parted.army.id, { joins: null, boards: f.id }) : noWay(l, s, a, f.hex, news);
}
/**
 * Armies on their way aboard a fleet (Eric, Dec 25), looked at after every order, like those on their way to another army
 * (ranks.ts). One that has reached it goes aboard, and one that stands beside it goes as soon as it has the movement. One that
 * was stopped, or whose fleet has sailed where no army can walk, stands on its own again.
 */
export function takeOn(l: Land, start: CampaignState, news: News): CampaignState {
  let s = start;
  for (const { id } of start.armies) {
    const a = armyById(s, id), f = a && a.boards !== undefined ? fleetById(s, a.boards) : undefined, alone = (why?: string): void => {
      s = withArmy(s, id, { boards: null, ...(f && a!.goal === f.hex && { goal: null }) });
      if (why) news.add({ kind: 'ranks', hex: a!.hex, army: id, text: why });
    };
    if (s.battle || !a || a.boards === undefined) continue;
    if (!f || f.faction !== a.faction) alone(`The ships the ${a.name} was to board are gone.`);
    else if (f.hex === a.hex) { const full = noRoom(f, `The ${a.name} has`, a.units); if (full) alone(`The ${a.name} cannot go aboard. ${full}`); else s = goAboard(l, s, a, f, news); }
    else if (!a.goal) alone();
    else if (a.goal !== f.hex) { if (l.noGround(f.hex)) alone(`The ${f.name} has sailed without the ${a.name}.`); else s = withArmy(s, id, { goal: f.hex }); }
  }
  return s;
}

/** No army can walk into this hex from anywhere, whatever the season. Only ships get there. */
const onlyByShip = (l: Land, hex: string): boolean => !neighbours(hex).some(n => Number.isFinite(stepCost(l.map, n, hex, { season: 'summer' })));
/**
 * The army aboard storms a hex that somebody holds, straight from its ships (#316). Only where nobody can walk there: at every
 * other place it goes ashore beside it and attacks by land. Until the battle is settled it is an army like any other, in the
 * hex of its fleet, or on the water beside it when the fleet lies in that very harbor: enemies never share a hex. battles.ts puts it ashore when it wins, and back aboard when it does not.
 */
function storm(l: Land, s: CampaignState, f: CampaignFleet, a: CampaignArmy, foe: CampaignArmy, cost: number, news: News): CampaignState | string {
  if (atPeace(s, a.faction, foe.faction)) return `You are at peace with ${FACTION_NAMES[foe.faction]}. Declare war first.`;
  const side = sideOf(l, s, foe), one = asOne(side), city = foe.id ? cityOf(l, s, foe) : l.placeAt.get(foe.hex);
  if (farBigger(one, a)) return outnumbered(l, s, a, side);
  const from = f.hex === foe.hex ? (l.water.steps.get(f.hex) ?? []).find(x => l.noGround(x.to))?.to ?? f.hex : f.hex;
  const off: CampaignArmy = { ...a, hex: from, left: 0 }, next = withFleet(s, f.id, { left: Math.max(0, f.left - cost), army: null }), r = roll(s.rng);
  const state = { ...next, armies: [...next.armies, off].sort((x, y) => x.id - y.id) };
  news.add({ kind: 'met', hex: foe.hex, army: a.id, ...(city && { place: city.id }), text: `The ${a.name} attacks the ${one.name}${garrisoned(side) ? '' : ` ${news.at(foe.hex)}`} from its ships.` });
  return { ...state, rng: r.rng, battle: { attacker: a.id, defender: foe.id, ...(city && { place: city.id }), hex: foe.hex, seed: r.value, ...siegeOf(state, off, city), fleet: f.id } };
}
/** After a battle for a hex it did not win, the army is aboard its fleet again. Null when that is no more. */
export function backAboard(s: CampaignState, id: number, fleet: number, news: News): CampaignState | null {
  const a = armyById(s, id), f = fleetById(s, fleet);
  if (!a || !f || f.army || f.faction !== a.faction) return null;
  const { goal: _, joins: __, stand: ___, boards: ____, camp: _____, ...army } = a;
  if (a.faction === s.player) news.add({ kind: 'sailed', hex: f.hex, fleet: f.id, army: a.id, text: `The ${a.name} goes back aboard the ${f.name}.` });
  return withFleet(withoutArmy(s, id), fleet, { army: { ...army, hex: f.hex, left: 0 } });
}

function land(l: Land, s: CampaignState, f: CampaignFleet, to: string, news: News): CampaignState | string {
  const a = f.army;
  if (!a) return `The ${f.name} carries no army.`;
  if (to !== f.hex && !(l.water.steps.get(f.hex) ?? []).some(x => x.to === to)) return `The ${a.name} can go ashore only where the ${f.name} lies, or right beside it.`;
  const wrong = l.noGround(to), there = strongest(s.armies.filter(x => x.hex === to && enemies(x.faction, a.faction))), p = l.placeAt.get(to), theirs = p && holderOf(s, p) !== a.faction ? p : undefined;
  if (wrong) return wrong;
  const shut = closedBy(l, s, a.faction, to);
  if (shut) return `You are at peace with ${FACTION_NAMES[shut]}. Your armies may not enter its land.`;
  const foe = there ?? (theirs && garrisonOf(s, theirs.id).length ? asArmy(s, theirs) : undefined), cost = boarding(l, s, a.faction, to), left = a.left - cost, late = 'Too little of the season is left to go ashore. They can do it next turn.';
  if (foe && onlyByShip(l, to)) return left < 0 ? late : storm(l, s, f, a, foe, cost, news);
  if (there) return `The ${there.name} stands there. Go ashore beside it.`;
  if (foe) return `${theirs!.name} is defended. Go ashore beside it, and attack from there.`;
  if (theirs && !mayTake(l, s, a.faction, theirs)) return `${theirs.name} is not yours.`;
  if (left < 0) return late;
  const ashore: CampaignArmy = { ...a, hex: to, left }, next = withFleet(s, f.id, { left: Math.max(0, f.left - cost), army: null });
  const state = { ...next, armies: [...next.armies, ashore].sort((x, y) => x.id - y.id) };
  news.trod.add(to);
  news.add({ kind: 'sailed', hex: to, fleet: f.id, army: a.id, text: `The ${a.name} goes ashore ${news.at(to)}.` });
  news.look(state);
  return theirs ? take(l, state, theirs, ashore, news) : trample(l, state, ashore, [to], news);
}

/** The orders to ships that are not voyages, for the player. Words when refused. */
export function shipwork(l: Land, s: CampaignState, o: Of<'build' | 'embark' | 'land' | 'detach'>, ownArmy: (id: number) => CampaignArmy | string, news: News): CampaignState | string {
  if (o.kind === 'build') {
    const p = l.water.ports.find(x => x.id === o.harbor);
    if (!p || !news.knew(p.hex)) return 'There is no such harbor.';
    if (holds(s, p) !== s.player) return `${p.name} is not yours.`;
    const ok = canBuild(l, s, p, o.t);
    return ok === true ? layKeel(l, s, p, o.t) : ok;
  }
  const f = ownFleet(l, s, o.fleet);
  if (typeof f === 'string') return f;
  if (o.kind === 'land') return land(l, s, f, o.to, news);
  if (o.kind === 'detach') return detach(s, f, o.ships, news);
  const a = ownArmy(o.army);
  return typeof a === 'string' ? a : embark(l, s, a, f, o.units, news);
}

// ---- What the player sees ----

/** The other factions' fleets in sight, by the rules for armies (sight.ts), and his own. */
export function fleetSight(l: Land, s: CampaignState): Map<number, Sighting> {
  const out = new Map<number, Sighting>();
  if (!s.fleets) return out;
  const see = eyes(l, s);
  for (const f of s.fleets) { const detail = f.faction === s.player ? 'full' : see(f.hex); if (detail) out.set(f.id, { detail, size: FLEET_SIZES.find(([under]) => f.ships.length < under)![1] }); }
  return out;
}
/** The player's fleet with this id, or why he cannot command it. */
export function ownFleet(l: Land, s: CampaignState, id: number): CampaignFleet | string {
  const f = fleetById(s, id);
  if (!f || (f.faction !== s.player && !fleetSight(l, s).has(id))) return 'That fleet is no more.';
  return f.faction === s.player ? f : `The ${f.name} is not yours to command. You lead ${FACTION_NAMES[s.player]}.`;
}
/** At the end of an order: fleets that were not in sight when he gave it. */
export function sighted(l: Land, before: CampaignState, s: CampaignState, news: News): void {
  if (!s.fleets) return;
  const old = fleetSight(l, before);
  for (const [id, { size }] of fleetSight(l, s)) { const f = fleetById(s, id)!; if (f.faction !== s.player && !old.has(id) && !news.met.has(id)) news.add({ kind: 'ships', hex: f.hex, fleet: id, text: `The ${f.name} comes into sight ${atSea(l, news, f.hex)}: ${size}.` }); }
}

const view = (t: string): ShipView => { const { men: crew, ...type } = shipType(t); return { t, ...type, men: crew, grain: crewEats(t) }; };
export function fleets(l: Land, s: CampaignState): ReturnType<SeaApi['fleets']> {
  return new Map([...fleetSight(l, s)].map(([id, seen]) => {
    const f = fleetById(s, id)!, { army, goal: _, left: __, ...fleet } = f;
    return [id, { ...seen, name: f.name, faction: f.faction, hex: f.hex, ...(seen.detail === 'full' && { fleet, carries: !!army }) }];
  }));
}
export function harbors(l: Land, s: CampaignState, known: ReadonlySet<string>): HarborView[] {
  return l.water.ports.filter(p => known.has(p.hex)).map(p => {
    const faction = holds(s, p);
    return { id: p.id, name: p.name, hex: p.hex, faction, slots: faction === s.player ? yardSlots(l, s, p) : p.slots, ...(faction === s.player && { ...(p.home !== peopleOf(faction) && { from: p.home }), offers: buildable(p).map(t => ({ ...view(t), ok: canBuild(l, s, p, t) })), building: onStocks(s, p) }) };
  });
}
export const allShips = (): ShipView[] => Object.keys(SHIPS).map(view);

// War aims (#342): what a faction nobody plays is at war for. One place at a time, chosen by worth, strength and distance, kept
// over several turns and saved with the campaign. Looked at when a turn begins, before anybody marches:
//   1. Without an aim he now and then chooses one.
//   2. The armies it takes meet in a capital on the way and become one. One stays to guard the seat.
//   3. That one sets out when it expects to win, by the rule that settles battles, and goes on while it still does. It asks again before each march.
//   4. The aim ends with the place taken, and is dropped when it is hopeless, takes too long, or the seat is in danger.
// treasurer.ts raises the men, stewards.ts moves the armies. Nothing here is ever told to the player.
import { NARROW_PASSES } from '../shared/hexmap';
import { FACTION_NAMES, peopleOf, sidesOf, seasonOf, type CampaignArmy, type CampaignState, type CampaignUnit, type WarAim, type SideId } from '../shared/campaign';
import { findPath, reach } from '../shared/march';
import { inOrder, isGeneral, strongest, whoMarches, withArmy, withoutArmy } from './armies';
import { sells } from './caravans';
import { incomeOf } from './economy';
import { apart, type Land, type Place } from './land';
import type { News } from './news';
import { trades } from './partners';
import { atPeace, bound, declare, openMap, relationOf, stanceOf, truce, under, withRelation } from './peace';
import { allies, asOne, cityOf, friends, garrisonOf, holderOf, sideOf, withGarrison } from './places';
import { roll } from './rng';
import { isElite, ledOnly } from './elites';
import { AIM_AWAY, AIM_CLOSE, AIM_GUARD, AIM_HOPE, AIM_TURNS, AIM_WORTH, ARMY_UNITS, SCOUTS_NAME, STEWARD_EVEN, STEWARD_SPARES, STEWARD_WAR, STEWARD_WATCH, THRONE, TREATY, WIN } from './rules';
import { chances, strength, type Circumstance } from './settle';
import { gateOf, starved } from './sieges';
import { garrisonSize } from './start';
import { mayCall } from './throne';
import { holds, type Port } from './water';
import { portStartedWith, seatOf, startedWith, staysHome, regionStartedWith } from './sides';
import { COUNCIL, holdsBack, isHeir } from './story';

type Units = readonly CampaignUnit[];
/** Of a hundred battles so many are won by the attackers, by the rule that settles them. Nobody there is no battle. */
export const odds = (a: Units, foe: Units, how: Circumstance): number => (foe.length ? chances(a, foe, how).chance / 100 : 100);
/** How a battle with an army is fought: at the gate of its city, against a stand it was ordered to make, or in the open. */
export const howWith = (l: Land, s: CampaignState, x: CampaignArmy): Circumstance => { const p = cityOf(l, s, x); return p ? gateOf(s, p) : x.hex in NARROW_PASSES ? 'narrows' : x.stand ? 'stand' : 'open'; };
/** The scouts of a campaign saved before Dec 24, 2026 wait where they are to be chased. */
export const scouts = (a: CampaignArmy): boolean => a.name.endsWith(SCOUTS_NAME);
/** The armies of a faction that take orders, by id. */
export const armiesOf = (s: CampaignState, f: SideId): CampaignArmy[] => s.armies.filter(a => a.faction === f && !scouts(a));
/** Those that can go for an aim: all but one that holds on to the faction's goal. */
const freeOf = (l: Land, s: CampaignState, f: SideId): CampaignArmy[] => armiesOf(s, f).filter(a => { const p = l.placeAt.get(a.hex); return !p || !isGoal(l, s, f, p) || !holdsOn(l, s, a); });
/** Land of a faction: every region it holds, and those that were its own from the start. */
export const homeOf = (l: Land, s: CampaignState, f: SideId, hex: string): boolean => { const r = l.regionOf.get(hex); return !!r && (s.regions[r] === f || regionStartedWith(l, s, r) === f); };
/** Armies he has to reckon with near a hex: the player's, and those of others that have come into his land. Two neighbors at their posts do not keep each other there for ever. */
export const threats = (l: Land, s: CampaignState, f: SideId, hex: string): CampaignArmy[] => s.armies.filter(x => x.faction !== f && !friends(l, s, f, x.faction) && apart(x.hex, hex) <= STEWARD_WATCH && (x.faction === s.player || homeOf(l, s, f, x.hex)));

/** The war aim an army is out for. The player's faction has none, whatever a save says. */
export const aimOf = (s: CampaignState, a: CampaignArmy): WarAim | undefined => { const aim = a.faction === s.player ? undefined : s.aims?.[a.faction]; return aim?.armies.includes(a.id) ? aim : undefined; };
/** The state with another aim of a faction, or with none. */
export function withAim(s: CampaignState, f: SideId, aim: WarAim | undefined): CampaignState {
  const { aims, ...rest } = s, { [f]: _, ...others } = aims ?? {}, next = aim ? { ...others, [f]: aim } : others;
  return Object.keys(next).length ? { ...rest, aims: next } : rest;
}

// ---- What he may want, and what it is worth ----

/** They have metal from each other. With the player only as long as both still sell: he can end it, and so does a place he has taken. */
const deals = (l: Land, s: CampaignState, f: SideId, g: SideId): boolean => trades(l, s, f, g) && (g !== s.player || (sells(l, s, f, g) && sells(l, s, g, f)));
/** Whether a steward may want a place: not his partner's, nor what a third has taken from the partner, or Tallas would come by tin mines that way. Not of a faction that has lost much or that another is after. What was his own he may always want. */
function mayWant(l: Land, s: CampaignState, f: SideId, p: Place): boolean {
  const g = holderOf(s, p), asked = s.called?.[f];
  if (asked?.place === p.id) return mayCall(l, s, f, asked.by, p) === true; // an ally goes where it is asked to (#427)
  if (g === f || [g, startedWith(s, p)].some(x => allies(l, s, f, x) || deals(l, s, f, x)) || bound(s, f, g)) return false;
  if (startedWith(s, p) === f || s.out?.[g] !== undefined) return true; // what stands alone (#344) anybody may take
  if (holdsBack(s, f, g, p.id)) return false;
  const began = l.places.filter(x => x.kind === 'capital' && startedWith(s, x) === g).length, now = Object.values(s.regions).filter(x => x === g).length;
  if (now * 100 < began * STEWARD_SPARES) return false;
  return !sidesOf(s).some(x => { const other = x !== f && x !== s.player ? s.aims?.[x] : undefined, q = other && l.placeById.get(other.place); return !!q && startedWith(s, q) !== x && holderOf(s, q) === g; });
}
/** A faction's own goal: the harbor in a mouth that decides who passes, when its own land lies on the water behind it and the mouth was another's from the start. Eric set it for Tallas, and on this map it is true of nobody else. An heir of Aquilar has none, though a brother may hold the mouth of his bay: they fight for Gabriel (#419). */
export const goalOf = (l: Land, s: CampaignState, f: SideId): Port | undefined => peopleOf(f) !== f ? undefined : l.water.passages.find(p => portStartedWith(s, p.port) !== f && [...p.inside].some(h => { const r = l.regionOf.get(h); return !!r && regionStartedWith(l, s, r) === f; }))?.port;
/** What the player has to hold to win by a goal: the harbor his faction is after, or Gabriel for an heir in the civil war, who has no other way (Eric, Jan 1, #419). */
export function prize(l: Land, s: CampaignState): { readonly name: string; readonly hex: string; readonly holder: SideId; readonly only?: true } | undefined {
  if (isHeir(s.player) && sidesOf(s).includes('council')) { const p = l.placeById.get(`capital:${COUNCIL.seat}`)!; return { name: p.name, hex: p.hex, holder: holderOf(s, p), only: true }; }
  const x = goalOf(l, s, s.player);
  return x && { name: x.name, hex: x.hex, holder: holds(s, x) };
}
/** The player is close to winning (#344). The others make no new truce with him then, and turn on him together (Eric, Dec 26). */
export const nearWin = (l: Land, s: CampaignState): boolean => {
  if (s.yielded?.[s.player]) return false; // who has given up the throne wins nothing (#427)
  const { own, allies } = under(s, s.player), n = own + allies, goal = prize(l, s);
  return (!goal?.only && n >= WIN.regions - TREATY.near) || (goal?.holder === s.player && n >= WIN.withGoal - 2);
};
/** Whom he takes a harbor from: the town it belongs to, or else the capital of its region. */
const portIn = (x: Port, p: Place): boolean => (x.town ? x.town.id === p.id : p.kind === 'capital' && p.region === x.region);
/** The town with the harbor a faction wants most, or the capital of its region. */
const isGoal = (l: Land, s: CampaignState, f: SideId, p: Place): boolean => { const x = goalOf(l, s, f); return !!x && (portIn(x, p) || (p.kind === 'capital' && p.region === x.region)); };
/** What a place is worth to a faction, in coin a turn. With a capital come its region and the towns that fall with it. */
export function worth(l: Land, s: CampaignState, f: SideId, p: Place): number {
  const g = holderOf(s, p), fall = p.kind === 'capital' ? l.places.filter(t => t.kind === 'town' && t.region === p.region && holderOf(s, t) === g && !garrisonOf(s, t.id).length && !s.armies.some(a => a.hex === t.hex)) : [];
  const goal = goalOf(l, s, f), all = [p, ...fall], ports = l.water.ports.filter(x => holds(s, x) !== f && all.some(y => portIn(x, y)));
  const n = all.reduce((k, x) => k + incomeOf(l, x, 'normal'), 0) + (p.kind === 'capital' ? AIM_WORTH.region : 0) + ports.reduce((k, x) => k + AIM_WORTH.harbor[x.quality] + (x === goal ? AIM_WORTH.goal : 0), 0);
  return startedWith(s, p) !== f ? n : Math.floor((n * (p.seat || p.id === s.seats?.[f] ? AIM_WORTH.seat : AIM_WORTH.own)) / 100);
}

// ---- How strong he is, and they are ----

/** The best units there is room for in one army: generals first, then the elites they lead, one each. */
function best(units: Units): CampaignUnit[] {
  const rank = new Map(units.map(u => [u.id, isGeneral(u) ? Infinity : isElite(u) ? Number.MAX_SAFE_INTEGER : strength([u])]));
  return ledOnly([...units].sort((a, b) => (rank.get(b.id)! === rank.get(a.id)! ? 0 : rank.get(b.id)! - rank.get(a.id)!) || a.id - b.id)).slice(0, ARMY_UNITS);
}
const unitsOf = (all: readonly CampaignArmy[]): CampaignUnit[] => all.flatMap(a => a.units);
/** Who fights for a place: the armies of its holder in it and the garrison. */
const inside = (l: Land, s: CampaignState, p: Place): Units => { const a = strongest(s.armies.filter(x => x.hex === p.hex && x.faction === holderOf(s, p))); return a ? asOne(sideOf(l, s, a)).units : garrisonOf(s, p.id); };
/** The chance to take a place and keep the field, in a hundred: at its gate, and against each army of its holder near it, whichever is worst. */
export function chanceAt(l: Land, s: CampaignState, units: Units, p: Place): number {
  const g = holderOf(s, p), near = s.armies.filter(x => x.faction === g && x.hex !== p.hex && apart(x.hex, p.hex) <= STEWARD_WATCH);
  // Before a wall of stone he first camps for a season, and those inside starve. When he has, it is counted already.
  const foe = inside(l, s, p), behind = gateOf(s, p) === 'ram' && !s.armies.some(a => a.camp?.place === p.id && a.camp.ready <= s.turn) ? starved(foe) : foe;
  return Math.min(odds(units, behind, gateOf(s, p)), ...near.map(x => odds(units, x.units, howWith(l, s, x))));
}
/** The armies that go for a place: those that go already and then the strongest, until they are sure enough. One stays at home if he has more than one. */
function band(l: Land, s: CampaignState, f: SideId, p: Place, had: readonly number[] = []): CampaignArmy[] {
  const force = new Map(s.armies.map(a => [a.id, strength(a.units)])), all = freeOf(l, s, f).sort((a, b) => Number(had.includes(b.id)) - Number(had.includes(a.id)) || force.get(b.id)! - force.get(a.id)! || a.id - b.id), out: CampaignArmy[] = [];
  for (const a of all.slice(0, Math.max(1, armiesOf(s, f).length - 1))) {
    if (out.length && chanceAt(l, s, best(unitsOf(out)), p) >= STEWARD_WAR.sure) break;
    // Nobody is called who would find no room beside better men.
    if (!out.length || best(unitsOf([...out, a])).some(u => a.units.includes(u))) out.push(a);
  }
  return out;
}

// ---- The seat ----

/** Those who are at the seat and stay there: its garrison and the armies that are not out for the aim. */
const guards = (s: CampaignState, seat: Place, out: readonly number[]): CampaignArmy[] => s.armies.filter(a => a.faction === startedWith(s, seat) && a.hex === seat.hex && !out.includes(a.id));
/** An enemy is near who would take the seat from those who stayed. */
function inDanger(l: Land, s: CampaignState, f: SideId, out: readonly number[]): boolean {
  const seat = seatOf(l, s, f);
  if (!seat || holderOf(s, seat) !== f) return false;
  const stay = [...unitsOf(guards(s, seat, out)), ...garrisonOf(s, seat.id)];
  return threats(l, s, f, seat.hex).some(x => odds(x.units, stay, gateOf(s, seat)) >= 50);
}
/** Somebody guards the seat, or nobody is near who could take it from its garrison. A seat that is lost needs no guard. */
function guarded(l: Land, s: CampaignState, f: SideId, out: readonly number[]): boolean {
  const seat = seatOf(l, s, f);
  if (!seat || holderOf(s, seat) !== f || guards(s, seat, out).length) return true;
  return !s.armies.some(x => x.faction !== f && !friends(l, s, f, x.faction) && apart(x.hex, seat.hex) <= AIM_GUARD && odds(x.units, garrisonOf(s, seat.id), gateOf(s, seat)) >= 50);
}

/** An army in a capital it has won, or in the town of its faction's goal, stays there while an enemy is near who would take it from the garrison, as long as somebody else guards the seat. */
export function holdsOn(l: Land, s: CampaignState, a: CampaignArmy): boolean {
  const p = cityOf(l, s, a), seat = seatOf(l, s, a.faction);
  if (!p || startedWith(s, p) === a.faction || (p.kind === 'town' && !isGoal(l, s, a.faction, p)) || !seat || holderOf(s, seat) !== a.faction || !guards(s, seat, [a.id]).length) return false;
  return s.armies.some(x => x.faction !== a.faction && !friends(l, s, a.faction, x.faction) && apart(x.hex, p.hex) <= STEWARD_WATCH && odds(x.units, garrisonOf(s, p.id), gateOf(s, p)) >= 50);
}

// ---- Choosing, gathering, going, giving up ----

/** As far as anybody looks for an aim. Farther would only cost time. */
const aimed = (l: Land): number => STEWARD_WAR.turns * l.map.rules.allowance;

/** The capital where they meet: on the way from the strongest army to the place, the farther forward the better, and not near an army too strong for it. */
function musterFor(l: Land, s: CampaignState, a: CampaignArmy, from: ReadonlyMap<string, number>, p: Place): string | undefined {
  const back = reach(l.map, p.hex, aimed(l), whoMarches(s, a)), way = (x: Place): number => (from.get(x.hex) ?? Infinity) + 2 * (back.get(x.hex) ?? Infinity);
  const open = l.places.filter(x => x.kind === 'capital' && holderOf(s, x) === a.faction && way(x) < Infinity && !s.armies.some(y => y.faction !== a.faction && !friends(l, s, a.faction, y.faction) && apart(y.hex, x.hex) <= STEWARD_WATCH && odds(a.units, y.units, 'open') < 50));
  return open.reduce<Place | undefined>((x, y) => (x && way(x) <= way(y) + 1e-9 ? x : y), undefined)?.hex;
}

/** With the land of all others he is at peace with closed to him, and that of its holder open, as it is in the war. */
const getsThere = (l: Land, s: CampaignState, a: CampaignArmy, p: Place): boolean => { const g = holderOf(s, p); return !s.relations || !!findPath(openMap(l, withRelation(s, a.faction, g, { stance: 'war', since: s.turn }), a), a.hex, p.hex, whoMarches(s, a)); };

/** The strongest army that is free to go. */
const leadOf = (l: Land, s: CampaignState, f: SideId): CampaignArmy | undefined => freeOf(l, s, f).reduce<CampaignArmy | undefined>((x, y) => (x && strength(x.units) >= strength(y.units) ? x : y), undefined);

function choose(l: Land, start: CampaignState, f: SideId): CampaignState {
  if (seasonOf(start.turn) === 'winter') return start;
  const first = roll(start.rng), s = { ...start, rng: first.rng }, lead = leadOf(l, s, f);
  if (first.value % 100 >= STEWARD_WAR.looks || !lead) return s;
  const cost = reach(l.map, lead.hex, aimed(l), whoMarches(s, lead)), { allowance } = l.map.rules;
  const all = l.places.flatMap(p => {
    const far = Math.ceil(((cost.get(p.hex) ?? Infinity) * 100) / allowance);
    if (far > STEWARD_WAR.turns * 100 || !mayWant(l, s, f, p)) return [];
    const chance = chanceAt(l, s, best(unitsOf(band(l, s, f, p))), p);
    return chance < AIM_HOPE ? [] : [{ p, score: Math.floor((worth(l, s, f, p) * chance * 100) / (100 * AIM_AWAY + far)) }];
  });
  // With the player close to winning whoever can go for a place of his does, and leaves the others alone.
  const his = s.relations && nearWin(l, s) ? all.filter(x => holderOf(s, x.p) === s.player) : [], wanted = his.length ? his : all;
  const most = wanted.reduce((n, x) => Math.max(n, x.score), 0), close = wanted.filter(x => x.score * 100 >= most * AIM_CLOSE && getsThere(l, s, lead, x.p));
  if (!close.length) return s;
  const lot = roll(s.rng), { p } = close[lot.value % close.length]!, muster = musterFor(l, s, lead, cost, p), next = { ...s, rng: lot.rng };
  return muster ? withAim(next, f, { place: p.id, since: s.turn, stage: 'gather', muster, armies: band(l, s, f, p).map(a => a.id).sort((a, b) => a - b) }) : next;
}

/** The cities within reach of an ally's main army, the nearest first, and which of them its generals would not dare to attack yet (#427). */
export function targetsOf(l: Land, s: CampaignState, f: SideId): { readonly p: Place; readonly hard: boolean }[] {
  const lead = leadOf(l, s, f);
  if (!lead) return [];
  const cost = reach(l.map, lead.hex, aimed(l), whoMarches(s, lead));
  return l.places.filter(p => p.kind === 'capital' && holderOf(s, p) !== f && cost.has(p.hex) && getsThere(l, s, lead, p)).sort((x, y) => cost.get(x.hex)! - cost.get(y.hex)! || (x.id < y.id ? -1 : 1)).map(p => ({ p, hard: chanceAt(l, s, best(unitsOf(band(l, s, f, p))), p) < AIM_HOPE }));
}
/** The aim an ally takes because it was asked to: no other place is looked at, and no dice are thrown. None while its generals do not hope to win. */
function heed(l: Land, s: CampaignState, f: SideId, p: Place): CampaignState {
  const lead = leadOf(l, s, f);
  if (!lead || seasonOf(s.turn) === 'winter' || !mayWant(l, s, f, p) || !getsThere(l, s, lead, p)) return s;
  const all = band(l, s, f, p), muster = chanceAt(l, s, best(unitsOf(all)), p) < AIM_HOPE ? undefined : musterFor(l, s, lead, reach(l.map, lead.hex, aimed(l), whoMarches(s, lead)), p);
  return muster ? withAim(s, f, { place: p.id, since: s.turn, stage: 'gather', muster, armies: all.map(a => a.id).sort((a, b) => a - b) }) : s;
}

/** The armies that have met become one: the best twenty units, those among them who are inside and not of the garrison. The one with a general, or else the oldest, takes them in. What finds no room stays another army. */
function join(l: Land, start: CampaignState, f: SideId, aim: WarAim): CampaignState {
  const at = l.placeAt.get(aim.muster), here = armiesOf(start, f).filter(a => a.hex === aim.muster && aim.armies.includes(a.id)), into = here.find(a => a.units.some(isGeneral)) ?? here[0];
  if (!into) return start;
  let s = start;
  for (const b of here) {
    if (b.id === into.id) continue;
    const a = s.armies.find(x => x.id === into.id)!, all = [...a.units, ...b.units], keep = new Set(best(all).map(u => u.id)), rest = all.filter(u => !keep.has(u.id)), left = Math.min(a.left, b.left);
    s = withArmy(s, a.id, { units: inOrder(all.filter(u => keep.has(u.id))), left });
    s = rest.length ? withArmy(s, b.id, { units: inOrder(rest), left }) : withoutArmy(s, b.id);
  }
  if (!at || holderOf(s, at) !== f) return s;
  const all = garrisonOf(s, at.id), stay = all.filter(u => !isGeneral(u) && !isElite(u)).slice(0, garrisonSize(at)), a = s.armies.find(x => x.id === into.id)!, fit = ledOnly([...a.units, ...all.filter(u => !stay.includes(u) && u.since !== s.turn)]), come = all.filter(u => fit.includes(u)).slice(0, Math.max(0, ARMY_UNITS - a.units.length));
  return come.length ? withArmy(withGarrison(s, at.id, all.filter(u => !come.includes(u))), a.id, { units: inOrder([...a.units, ...come.map(({ since: _, ...u }) => u)]) }) : s;
}

/** An army on its way still expects to win the place, and may still want it from whoever holds it now. Asked when a turn begins and again before it marches: a battle may have come in between, or the place changed hands. */
export function worthIt(l: Land, s: CampaignState, a: CampaignArmy, aim: WarAim): boolean {
  const p = l.placeById.get(aim.place);
  return !!p && mayWant(l, withAim(s, a.faction, undefined), a.faction, p) && chanceAt(l, s, a.units, p) >= STEWARD_EVEN;
}

/** What has become of an aim by the start of a turn. */
function pursue(l: Land, start: CampaignState, f: SideId, aim: WarAim, news: News): CampaignState {
  const p = l.placeById.get(aim.place), drop = withAim(start, f, undefined);
  if (!p || !mayWant(l, drop, f, p) || start.turn - aim.since >= AIM_TURNS) return drop;
  if (aim.stage === 'attack') {
    const out = armiesOf(start, f).filter(a => aim.armies.includes(a.id));
    if (!out.length || inDanger(l, start, f, aim.armies) || !worthIt(l, start, out[0]!, aim)) return drop;
    return out.length === aim.armies.length ? start : withAim(start, f, { ...aim, armies: out.map(a => a.id) });
  }
  let s = join(l, start, f, aim), all = band(l, s, f, p, aim.armies), { muster } = aim;
  if (!all.length || chanceAt(l, s, best(unitsOf(all)), p) < AIM_HOPE) return withAim(s, f, undefined);
  const ids = all.map(a => a.id).sort((a, b) => a - b), at = l.placeAt.get(muster);
  if (!at || holderOf(s, at) !== f) { const next = musterFor(l, s, all[0]!, reach(l.map, all[0]!.hex, Infinity, whoMarches(s, all[0]!)), p); if (!next) return withAim(s, f, undefined); muster = next; }
  const ready = all.filter(a => a.hex === muster).find(a => chanceAt(l, s, a.units, p) >= (s.called?.[f]?.place === p.id ? THRONE.sure : STEWARD_WAR.sure)), goes = !!ready && seasonOf(s.turn) !== 'winter' && guarded(l, s, f, [ready.id]) && !inDanger(l, s, f, [ready.id]);
  // War is declared first, and he sets out when it has begun (#378).
  const g = holderOf(s, p);
  // Those the player sets an ally on know whose idea it was, also when he has no war with them himself (#427).
  if (goes && s.called?.[f]?.place === p.id && s.called[f]!.by === s.player && s.out?.[g] === undefined && atPeace(s, s.player, g)) s = { ...s, goaded: { ...s.goaded, [g]: s.turn } };
  // While an envoy of his is with them, or on the way there, he waits for the answer.
  if (goes && atPeace(s, f, g) && s.envoys?.some(e => e.faction === f && e.to === g && !e.home)) return withAim(s, f, { ...aim, muster, armies: ids });
  if (goes && atPeace(s, f, g)) return withAim(relationOf(s, f, g)?.war === undefined ? declare(s, f, g, news) : s, f, { ...aim, muster, armies: ids });
  s = withAim(s, f, goes ? { ...aim, muster, stage: 'attack', armies: [ready.id] } : { ...aim, muster, armies: ids });
  return s;
}

/** `a` gave up the throne for somebody who is at war with `b`, or has been asked for a city of `b`, and does not leave that war for a truce of its own (#427). */
const sworn = (l: Land, s: CampaignState, a: SideId, b: SideId): boolean => { const x = s.yielded?.[a], c = s.called?.[a], p = c && l.placeById.get(c.place); return !!x && x !== b && (stanceOf(s, x, b) === 'war' || (!!p && holderOf(s, p) === b)); };
/** Two stewards who have been at war for long, and neither of whom is after a place of the other, make a truce. */
function tire(l: Land, start: CampaignState, news: News): CampaignState {
  let s = start;
  if (!s.relations) return s;
  const near = nearWin(l, s);
  const after = (a: SideId, b: SideId): boolean => { const x = s.aims?.[a], p = x && l.placeById.get(x.place); return !!p && holderOf(s, p) === b; };
  for (const a of sidesOf(s)) for (const b of sidesOf(s)) {
    if (a >= b || a === s.player || b === s.player || sworn(l, s, a, b) || sworn(l, s, b, a) || s.out?.[a] !== undefined || s.out?.[b] !== undefined || stanceOf(s, a, b) !== 'war' || (!near && (s.turn - relationOf(s, a, b)!.since < TREATY.ends || after(a, b) || after(b, a)))) continue;
    s = truce(s, a, b, TREATY.usual);
    if (near) for (const [x, y] of [[a, b], [b, a]] as const) if (after(x, y)) s = withAim(s, x, undefined);
    news.add({ kind: 'treaty', treaty: 'yes', faction: a, on: b, text: `${FACTION_NAMES[a]} and ${FACTION_NAMES[b]} make a truce${near ? ', to stop you from winning' : ''}.` });
  }
  return s;
}

/** When a turn begins, before anybody marches: every steward looks at his aim, or for one. */
export function setAims(l: Land, start: CampaignState, news: News): CampaignState {
  let s = start.aims?.[start.player] ? withAim(start, start.player, undefined) : start;
  for (const f of sidesOf(s)) {
    if (f === s.player || staysHome(f) || s.out?.[f] !== undefined) continue;
    const asked = s.called?.[f], at = asked && l.placeById.get(asked.place);
    if (at && s.aims?.[f] && s.aims[f]!.place !== at.id) s = withAim(s, f, undefined);
    const aim = s.aims?.[f];
    if (aim) s = pursue(l, s, f, aim, news);
    if (!s.aims?.[f]) s = at ? heed(l, s, f, at) : choose(l, s, f);
  }
  return tire(l, s, news);
}

/** Where an army goes that is on its way to the aim: the place itself, and when somebody bars every way there, whoever it is, if it is as sure of beating him. */
export function onward(l: Land, s: CampaignState, a: CampaignArmy, aim: WarAim): string[] {
  const p = l.placeById.get(aim.place);
  if (!p) return [];
  const bars = s.armies.filter(x => x.faction !== a.faction && !friends(l, s, a.faction, x.faction) && apart(x.hex, a.hex) <= 2 && odds(a.units, asOne(sideOf(l, s, x)).units, howWith(l, s, x)) >= STEWARD_WAR.sure);
  return [...new Set([p.hex, ...bars.sort((x, y) => apart(x.hex, a.hex) - apart(y.hex, a.hex) || x.id - y.id).map(x => x.hex)])];
}

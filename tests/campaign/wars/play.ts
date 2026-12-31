// Plays whole campaigns to see what the stewards' wars do (#326): who holds how much land, how many battles there are, whether
// the tin road lives, and how often the player is attacked. Every battle is settled by the engine's own rule.
import * as rules from '../../../src/campaign/rules';
import { createCampaign } from '../../../src/campaign';
import { navy } from '../../../src/campaign/admirals';
import { isGeneral, menOf } from '../../../src/campaign/armies';
import { bronzeOf, caravansOf, drives, roadsFor } from '../../../src/campaign/caravans';
import { buildable, canBuild } from '../../../src/campaign/fleets';
import { GOODS, mined, storeOf } from '../../../src/campaign/metal';
import { News } from '../../../src/campaign/news';
import { stanceOf } from '../../../src/campaign/peace';
import type { Place } from '../../../src/campaign/land';
import { holderOf } from '../../../src/campaign/places';
import { chances } from '../../../src/campaign/settle';
import { garrisonSize } from '../../../src/campaign/start';
import { holds } from '../../../src/campaign/water';
import { FACTIONS, peopleOf } from '../../../src/shared/campaign';
import type { CampaignOrder, CampaignState, SeaOrder, WarAim } from '../../../src/shared/campaign';
import type { FactionCode } from '../../../src/shared/hexmap';
import { reach } from '../../../src/shared/march';
import { TYPES } from '../../../src/data/units';
import { land } from '../tin';
import { count, realWorld } from '../world';

/** `careful` is `average`, but at a wall of stone he storms only with even odds or better, and waits before it for more men. `navy` does nothing but lay down warships up to what a steward matches at most: stewards have ships only while the player does. */
export type Kind = 'idle' | 'average' | 'careful' | 'navy';
export type By = Record<FactionCode, number>;
const zero = (): By => ({ valley: 0, basin: 0, southland: 0, cascadia: 0 });
export interface Row {
  level: string; player: FactionCode; kind: Kind; seed: number;
  /** Regions of each faction at the start of every turn, and whether each still holds its seat. */
  land: By[]; seats: By[];
  /** Battles between two others and places they took from each other, all together and by who took them. Men (to battle, flight, hunger and winter alike) and generals each faction has lost. */
  others: number; taken: number; gains: By; men: By; generals: By;
  /** Times a steward's army attacked the player, places he lost, and battles he fought in all. */
  attacked: number; lost: number; fought: number;
  /** Tin sent to Tallas, turns in which a road for it was open, and turns that began with bronze for fewer than two units. */
  tin: number; open: number; short: number;
  /** Tin that Tallas got from anybody but Almadena. */
  stray: number;
  /** Lines of news at the end of a turn: all of them, the most in one, and those about what others took or fought. */
  lines: number; most: number; wars: number;
  /** Milliseconds of the ends of turns: all together and the longest. */
  ms: number; worst: number;
  /** Every attack of a steward's army on the player (#342): when, by whom, with how many men and units against how many men, on a place or not, and whether it won. */
  hits: Hit[];
  /** Every war aim that has ended or still runs: whose, on whom, from when to when, and how it ended. An engine from before #342 has none. */
  aims: Ended[];
  /** Every load of tin sent to Tallas (#316): when, by whom, how much, and whether part of its way was by sea, at any time. */
  loads: Load[];
  /** Every time the player attacked a city behind a shut gate (#373): when, whose, with a ram or with axes, on a seat or not, and whether he won. */
  storms?: { turn: number; on: FactionCode; ram: boolean; seat: boolean; won: boolean }[];
  /** At the start of every turn: whether Tallas holds the harbor at the Columbia mouth, its bronze with what its metal will make, and the men of each faction in its armies. */
  mouth: boolean[]; bronze: number[]; force: By[];
  /** Almadena at the start of every turn: metal in all its stores, squadrons afloat and on the stocks, whether the player's navy is worth more, so that a steward builds, and what then stops the best harbor: coin and food, or the words of the refusal. */
  south: South[];
  /** Turns in which a faction the computer runs held its seat with nobody inside, neither an army nor a garrison. */
  bare: number;
  /** The turn in which each other faction was eliminated, and how and when the campaign ended for the player (#344). */
  out?: CampaignState['out']; end?: { how: 'regions' | 'goal' | 'lost'; turn: number };
  /** In a campaign that begins at peace (#378): every war declared and every truce, by whom and with whom, and for every turn how many pairs were at war. */
  treaties?: { turn: number; by: FactionCode; on: FactionCode; what: 'war' | 'truce' }[]; atWar?: number[];
}
export interface Hit { turn: number; by: FactionCode; men: number; units: number; foe: number; place: boolean; seat: boolean; won: boolean }
export interface South { copper: number; tin: number; bronze: number; iron: number; arms: number; armor: number; ships: number; short: boolean; aim: boolean; coin: number; why?: string }
export interface Load { id: number; turn: number; from: FactionCode; tin: number; sea: boolean }
export interface Ended { by: FactionCode; on: FactionCode; place: string; from: number; to: number; marched: boolean; how: 'taken' | 'late' | 'dropped' | 'running' }
/** Turns after which an aim that ends without its place counts as too slow. */
const LATE = (rules as unknown as { AIM_TURNS?: number }).AIM_TURNS ?? Infinity;

/** Nobody is told of a battle between two others that he does not see, so they are counted where the news asks. An engine from before #326 has none. */
const seen = { battles: 0, taken: 0 };
let gains: By = zero();
const proto = News.prototype as unknown as Record<string, ((...a: never[]) => unknown) | undefined>;
for (const [name, k] of [['sees', 'battles'], ['won', 'taken']] as const) { const old = proto[name]; if (old) proto[name] = function (this: News, ...a: never[]) { seen[k]++; if (k === 'taken') gains[(a as unknown as [unknown, FactionCode])[1]]++; return old.apply(this, a); }; }

const unitsOf = (s: CampaignState) => [...s.armies.flatMap(a => a.units.map(u => ({ u, f: a.faction }))), ...land.places.flatMap(p => (s.garrisons?.[p.id] ?? []).map(u => ({ u, f: holderOf(s, p) })))];
const MOUTH = land.water.passages.map(p => p.port).find(p => p.id === 'columbia-mouth')!;
/** Turns the careful player waits before a wall with his ram ready until he has even odds. */
const WAITS = 4;
let api: ReturnType<typeof createCampaign> | undefined;

/** `watch` is given the state after every end of a turn and every battle, to read a campaign as text (watch.ts). */
export function play(level: string, player: FactionCode, kind: Kind, seed: number, turns = 40, watch?: (s: CampaignState, was: CampaignState, order: CampaignOrder | SeaOrder) => void): Row {
  const R = rules as unknown as { STEWARD_WAR?: object; WARLIKE?: Record<string, object> };
  const war = level.replace(/-peace$/, ''), peace = war !== level;
  if (R.STEWARD_WAR && R.WARLIKE?.[war]) Object.assign(R.STEWARD_WAR, R.WARLIKE[war]);
  const engine = (api ??= createCampaign(realWorld())), start = { ...seen };
  gains = zero();
  let s = engine.newGame({ seed, faction: player, ...(player === 'valley' && { heir: 'tavian' as const }), ...(peace && { peace }) });
  const row: Row = { level, player, kind, seed, land: [], seats: [], others: 0, taken: 0, gains: zero(), men: zero(), generals: zero(), attacked: 0, lost: 0, fought: 0, tin: 0, open: 0, short: 0, stray: 0, lines: 0, most: 0, wars: 0, ms: 0, worst: 0, hits: [], aims: [], loads: [], mouth: [], bronze: [], force: [], south: [], bare: 0 };
  const running = new Map<FactionCode, { aim: WarAim; on: FactionCode; marched: boolean }>();
  const south = (): South => {
    const f = 'southland', n = { copper: 0, tin: 0, iron: 0, bronze: 0, arms: 0, armor: 0 };
    for (const p of land.places) if (holderOf(s, p) === f) for (const g of GOODS) n[g] += storeOf(s, p.id)[g] ?? 0;
    const short = f !== player && navy(s, f) < Math.min(navy(s, player), rules.STEWARD_FLEET * 100), oks = short ? land.water.ports.filter(p => holds(s, p) === f).map(p => canBuild(land, s, p, buildable(p)[0] ?? '')) : [];
    return { ...n, ships: (s.fleets ?? []).reduce((k, x) => k + (x.faction === f ? x.ships.length : 0), 0) + (s.shipyards ?? []).filter(b => b.faction === f).length, short, aim: !!s.aims?.[f], coin: s.economy!.treasury[f]!.coin, ...(short && { why: oks.includes(true) ? 'coin or food' : String(oks[0] ?? 'no harbor') }) };
  };
  const look = (): void => { const n = zero(), seat = zero(); for (const f of Object.values(s.regions)) n[peopleOf(f)]++; for (const p of land.places) if (p.seat && holderOf(s, p) === p.home) seat[p.home]++; row.land.push(n); row.seats.push(seat);
    const men = zero(); for (const a of s.armies) men[peopleOf(a.faction)] += menOf(a);
    row.force.push(men); row.bronze.push(bronzeOf(land, s, 'basin')); row.mouth.push(holds(s, MOUTH) === 'basin'); row.south.push(south()); };
  const tally = (was: CampaignState): void => {
    const now = new Map(unitsOf(s).map(x => [x.u.id, x.u.men]));
    for (const { u, f: side } of unitsOf(was)) { const f = peopleOf(side); row.men[f] += Math.max(0, u.men - (now.get(u.id) ?? 0)); if (isGeneral(u) && !now.has(u.id)) row.generals[f]++; }
    for (const p of land.places) if (holderOf(was, p) === player && holderOf(s, p) !== player) row.lost++;
  };
  /** Which aims have begun and ended since the last look. */
  const aims = (): void => {
    for (const f of FACTIONS) {
      const was = running.get(f), now = s.aims?.[f];
      if (was && (!now || now.place !== was.aim.place || now.since !== was.aim.since)) {
        const p = land.placeById.get(was.aim.place)!;
        row.aims.push({ by: f, on: was.on, place: p.name, from: was.aim.since, to: s.turn, marched: was.marched, how: holderOf(s, p) === f ? 'taken' : s.turn - was.aim.since >= LATE ? 'late' : 'dropped' });
        running.delete(f);
      }
      if (now) running.set(f, { aim: now, on: running.get(f)?.on ?? peopleOf(holderOf(s, land.placeById.get(now.place)!)), marched: (running.get(f)?.marched ?? false) || now.stage === 'attack' });
    }
  };
  /** Gives an order if it is allowed, and settles what comes of it. */
  const go = (o: CampaignOrder | SeaOrder): boolean => {
    const was = s, from = performance.now(), r = engine.apply(s, o), ms = performance.now() - from;
    if (!r.ok) return false;
    s = r.state;
    tally(was);
    aims();
    watch?.(s, was, o);
    if (peace) for (const e of r.events) if (e.kind === 'treaty' && e.on && e.faction && ['declared', 'broken', 'yes'].includes(e.treaty!)) (row.treaties ??= []).push({ turn: was.turn, by: peopleOf(e.faction), on: peopleOf(e.on), what: e.treaty === 'yes' ? 'truce' : 'war' });
    // A sea battle may have stopped the turn (#379). What comes after it is the rest of that turn.
    if (o.kind === 'endTurn' || (o.kind === 'seaBattle' && was.seaBattle?.waiting)) {
      if (peace && !s.seaBattle) (row.atWar ??= []).push(FACTIONS.flatMap(a => FACTIONS.filter(b => a < b && s.out?.[a] === undefined && s.out?.[b] === undefined && stanceOf(s, a, b) === 'war')).length);
      const n = r.events.filter(e => e.text).length;
      row.ms += ms; row.worst = Math.max(row.worst, ms); row.lines += n; row.most = Math.max(row.most, n);
      row.wars += r.events.filter(e => (e.kind === 'taken' && / from /.test(e.text)) || e.kind === 'battle').length;
    }
    if (s.battle) {
      row.fought++;
      const a = s.armies.find(x => x.id === s.battle!.attacker)!, order = engine.settling!(s)!.order;
      if (a.faction !== player) {
        const place = s.battle.place === undefined ? undefined : land.placeById.get(s.battle.place), foe = engine.battleArmies(s)![1].units.reduce((n, u) => n + (u.men ?? 0), 0);
        row.attacked++;
        row.hits.push({ turn: s.turn, by: peopleOf(a.faction), men: menOf(a), units: a.units.length, foe, place: !!place, seat: !!place?.seat, won: order.winner === 0 });
      }
      if (a.faction === player && s.battle.siege) { const p = land.placeById.get(s.battle.place!)!; (row.storms ??= []).push({ turn: s.turn, on: peopleOf(holderOf(s, p)), ram: !!s.battle.siege.ram, seat: !!p.seat, won: order.winner === 0 }); }
      go(order);
    }
    if (s.seaBattle) go({ kind: 'seaBattle' });
    return true;
  };
  const open = (): boolean => {
    const from = land.places.filter(p => holderOf(s, p) === 'southland' && mined(land, s, p, 'tin') > 1), to = land.places.filter(p => holderOf(s, p) === 'basin' && mined(land, s, p, 'copper') > 0), map = roadsFor(land, s, { from: 'southland', to: 'basin' });
    return from.some(p => { const c = reach(map, p.hex, Infinity, drives(s, 'southland')); return to.some(q => c.has(q.hex)); });
  };

  /**
   * An average player, simpler than any real one. He feeds, taxes by what is short, trains in his three best cities, makes
   * up losses, drives enemies from his land and takes back what he lost, joins what stands together, leaves a unit of foot in every empty capital he
   * comes through, and from the second year on goes for the nearest capital that looks weak.
   */
  const act = (): void => {
    // From the second year on he is at war with somebody: with the one who has the fewest men in the field.
    const others = FACTIONS.filter(f => f !== player && s.out?.[f] === undefined);
    if (peace && s.turn > 4 && others.every(f => stanceOf(s, player, f) !== 'war')) for (const f of [...others].sort((a, b) => row.force.at(-1)![a] - row.force.at(-1)![b])) if (go({ kind: 'declare', on: f })) break;
    const mine = () => s.armies.filter(a => a.faction === player), size = START.get(player)!;
    const realm = engine.realm(s), men = land.places.filter(p => p.kind === 'capital' && holderOf(s, p) === player);
    go({ kind: 'tax', level: realm.treasury.coin < 600 ? 'high' : realm.treasury.coin > 2500 ? 'low' : 'normal' });
    if (realm.missing) go({ kind: 'buyGrain', grain: Math.max(1, Math.min(2 * realm.missing, realm.room, Math.floor(realm.treasury.coin / 3))) });
    for (const p of men) {
      const offer = engine.city(s, p.id)!;
      if (offer.refill && offer.refill.ok === true) go({ kind: 'refill', place: p.id, units: offer.refill.units });
      const inside = s.garrisons?.[p.id] ?? [], out = inside.filter(u => !isGeneral(u)).slice(garrisonSize(p)).concat(inside.filter(isGeneral));
      if (count({ units: out } as never) >= 150) go({ kind: 'muster', place: p.id, units: out.slice(0, 20).map(u => u.id) });
    }
    const field = mine().reduce((n, a) => n + a.units.length, 0) + s.economy!.training.length;
    let room = 2 * size - field;
    for (const p of [...men].sort((a, b) => (b.size ?? 0) - (a.size ?? 0)).slice(0, 3)) for (const o of engine.city(s, p.id)!.offers) if (room > 0 && s.economy!.treasury[player]!.coin > 500 && engine.city(s, p.id)!.offers.find(x => x.t === o.t)!.ok === true && go({ kind: 'recruit', place: p.id, t: o.t })) room--;
    // Those who stand together become one army, up to about the size of a main army and a half.
    for (const { id } of mine()) { const x = s.armies.find(y => y.id === id); if (!x) continue; for (const y of mine()) if (y.id !== id && y.hex === x.hex && s.armies.find(z => z.id === id)!.units.length + y.units.length <= Math.ceil(1.5 * size)) go({ kind: 'join', army: y.id, into: id }); }
    for (const { id } of mine()) {
      const a = s.armies.find(x => x.id === id);
      if (!a || s.turn < 2) continue;
      const here = land.placeAt.get(a.hex), foot = a.units.filter(u => TYPES[u.t as keyof typeof TYPES].cls === 'inf').at(-1);
      if (here?.kind === 'capital' && holderOf(s, here) === player && !s.garrisons?.[here.id] && foot && a.units.length > 3) go({ kind: 'garrison', army: id, units: [foot.id] });
      const sight = engine.sight(s), ways = (hexes: string[]) => hexes.flatMap(hex => { const w = hex === a.hex ? null : engine.plan(s, id, hex); return w && w.hexes[w.hexes.length - 1] === hex ? [{ hex, turns: w.stops.length, last: w.hexes.at(-2)! }] : []; }).sort((x, y) => x.turns - y.turns);
      const foes = s.armies.filter(x => x.faction !== player && sight.has(x.id) && s.regions[land.regionOf.get(x.hex)!] === player && engine.canAttack(s, id, x.id) === true && count(x) <= count(a)).map(x => x.hex);
      // From his camp he sees who is inside.
      const evens = (p: Place): boolean => kind !== 'careful' || !engine.camps?.(s, id, p.id) || chances(a.units, [...(s.garrisons?.[p.id] ?? []), ...s.armies.filter(x => x.hex === p.hex).flatMap(x => x.units)], 'ram').chance >= 5000;
      const back = land.places.filter(p => p.home === player && holderOf(s, p) !== player && p.kind === 'capital' && engine.canTake(s, id, p.id) === true).map(p => p.hex);
      const weak = s.turn > 4 && count(a) >= 300 ? land.places.filter(p => p.kind === 'capital' && holderOf(s, p) !== player && engine.canTake(s, id, p.id) === true).filter(p => { const v = engine.places(s).get(p.id)!.garrison; return !v?.units || count({ units: v.units } as never) * 2 < count(a); }).map(p => p.hex) : [];
      const near = (hexes: string[]) => ways(hexes).filter(w => w.turns <= 3)[0];
      const before = a.camp && land.placeById.get(a.camp.place)!, others = kind === 'careful' ? mine().filter(x => x.id !== id && x.camp && x.units.length + a.units.length <= 20) : [];
      if (before && kind === 'careful' && !evens(before) && s.turn - a.camp.ready < WAITS) continue;
      const lead = others.find(x => ways([x.hex]).some(w => w.turns <= 3));
      if (lead && !before && go({ kind: 'gather', into: lead.id, armies: [id] })) continue;
      const to = near(foes) ?? near(back) ?? near(weak);
      // Before a wall of stone (#373) he camps like a steward: beside the city, for a ram, and attacks when it is ready.
      const p = to && land.placeAt.get(to.hex), siege = !!p && !!engine.camps?.(s, id, p.id), ready = !!a.camp && a.camp.ready <= s.turn && holderOf(s, land.placeById.get(a.camp.place)!) !== player;
      if (ready && evens(before!)) go({ kind: 'march', army: id, to: land.placeById.get(a.camp!.place)!.hex });
      else if (to && siege) { if (a.hex !== to.last) go({ kind: 'march', army: id, to: to.last }); go({ kind: 'camp', army: id, place: p.id, builds: 'ram' }); }
      else if (to) go({ kind: 'march', army: id, to: to.hex });
      // What is left of an army goes home to be made whole.
      else { const home = land.posts[player].find(p => holderOf(s, p) === player); if (home && home.hex !== a.hex && !a.goal && count(a) < 300) go({ kind: 'march', army: id, to: home.hex }); }
    }
  };

  look();
  const sent = new Set<number>();
  for (let t = 0; t < turns; t++) {
    if (kind === 'average' || kind === 'careful') act();
    if (kind === 'navy') for (const h of engine.sea!.harbors(s)) for (const o of h.offers ?? []) while (navy(s, player) < rules.STEWARD_FLEET * 100 && go({ kind: 'build', harbor: h.id, t: o.t })) { /* one more */ }
    if (s.out?.[player] !== undefined) break; // lost: no order is taken any more
    go({ kind: 'endTurn' });
    for (const c of caravansOf(s)) if (c.to === 'basin' && c.load.tin) {
      if (!sent.has(c.id)) { sent.add(c.id); row.tin += c.load.tin; if (c.from !== 'southland') row.stray += c.load.tin; row.loads.push({ id: c.id, turn: s.turn, from: peopleOf(c.from), tin: c.load.tin, sea: false }); }
      if (c.ship) row.loads.find(x => x.id === c.id)!.sea = true;
    }
    if (open()) row.open++;
    for (const p of land.places) if (p.seat && p.home !== player && holderOf(s, p) === p.home && !s.garrisons?.[p.id] && !s.armies.some(a => a.hex === p.hex)) row.bare++;
    if (bronzeOf(land, s, 'basin') < 16) row.short++;
    look();
  }
  for (const [by, x] of running) row.aims.push({ by, on: x.on, place: land.placeById.get(x.aim.place)!.name, from: x.aim.since, to: s.turn, marched: x.marched, how: 'running' });
  const { [player]: gone, ...others } = s.out ?? {};
  row.out = others;
  if (s.victory) row.end = s.victory; else if (gone !== undefined) row.end = { how: 'lost', turn: gone };
  row.others = seen.battles - start.battles; row.taken = seen.taken - start.taken; row.gains = gains;
  return row;
}
/** Units of the main army each faction starts with. */
const START = new Map((Object.entries(rules.START_LIST) as [FactionCode, { units: readonly unknown[] }][]).map(([f, x]) => [f, x.units.length]));

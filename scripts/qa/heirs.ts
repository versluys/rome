// Plays the divided Aquilar (#419) as each heir with a player who tries to win, and says how often he does.
//
//   npx tsx scripts/qa/heirs.ts run --who=tavian,livara,cassor --seeds=1001-1030 --out=heirs.jsonl [--turns=40] [--seconds=60] [--old]
//   npx tsx scripts/qa/heirs.ts table --in=heirs.jsonl
//
// `run` adds one line for each campaign to the file, leaves out those that are in it, and stops to begin new ones after `seconds`. So a
// long measurement can be cut in pieces. `--old` plays the simple script of tests/campaign/story/play.ts instead, to compare with.
// Every battle is settled by the engine's own rule. One process, one campaign at a time.
//
// The player uses only orders and the questions of `CampaignApi` that the screens use. What he knows of others is what `sight`, `places`
// and `relations` tell him, what he remembers of it, and what every campaign begins with by docs/campaign-spec.md (garrisons by the size
// of a city, a main army at each seat, a second one at a border capital). He weighs a battle with the engine's rule for settling
// (`chances`), which a player can read in the spec, but only with the men he sees or has to expect.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { createCampaign } from '../../src/campaign';
import { costOf, isGeneral, typeOf } from '../../src/campaign/armies';
import { ARMY_UNITS, GARRISON_KINDS, GARRISON_UNITS, START_LIST } from '../../src/campaign/rules';
import { chances, strength, type Circumstance } from '../../src/campaign/settle';
import { HEIR_STARTS, HEIRS, isHeir } from '../../src/campaign/story';
import { peopleOf, sidesOf, type CampaignApi, type CampaignArmy, type CampaignOrder, type CampaignState, type CampaignUnit, type HeirId, type PlaceView, type SeaOrder, type SideId, type Term } from '../../src/shared/campaign';
import { realWorld } from '../../tests/campaign/world';
import { play as playOld } from '../../tests/campaign/story/play';

export type Who = HeirId | 'aquilar';
export interface Snap { /** Regions of his own, and of siblings who gave up the throne for him. */ own: number; allied: number; men: number; might: number; coin: number; income: number; grain: number; armies: number }
export interface Run {
  who: Who; script: 'new' | 'old'; seed: number; turns: number; /** A start that was changed to see what it does: see `changed`. */ start?: string;
  /** At the start of every turn, the last one after the last end of a turn. */
  each: Snap[];
  end?: { how: string; turn: number }; out: Partial<Record<SideId, number>>; yielded: { by: SideId; turn: number; coin: number }[];
  gabriel: { turn: number; by: SideId }[]; took: number; lost: number; battles: [won: number, lost: number];
  /** For every turn what kept his main army from a city, if anything did. */
  stall: string[]; seatLost: number[]; ms: number[];
}

const OLD_SEAT = 'capital:gabriel';
const SEATS: Partial<Record<SideId, string>> = { tavian: 'capital:yuba', livara: 'capital:tejon', cassor: 'capital:moraga', valley: OLD_SEAT };
const men = (us: readonly { men: number }[]): number => us.reduce((n, u) => n + u.men, 0);
const might = (us: readonly CampaignUnit[], how: Circumstance = 'open'): number => strength(us, how) / 1e4;
const fresh = (t: string, n = typeOf(t).men): CampaignUnit => ({ id: 0, t, name: '', men: n });
/** What the armies of each side are worth at the start, which the lists of the spec say. */
const START_MIGHT: Partial<Record<SideId, number>> = { tavian: 570, livara: 770, cassor: 1050, basin: 870, southland: 910, cascadia: 920, valley: 1050 };
/** Coin a point of strength costs, from the price of Heavy Infantry. */
const COIN_FOR_MIGHT = 6.5;
const apart = (a: string, b: string): number => { const [q, r] = a.split(',').map(Number) as [number, number], [x, y] = b.split(',').map(Number) as [number, number]; return (Math.abs(q - x) + Math.abs(r - y) + Math.abs(q + r - x - y)) / 2; };
/** Men for each size in words, the most it can be and no more than a main army for "thousands". */
const WORDS: Record<string, number> = { nobody: 0, 'a handful of men': 20, 'a few dozen men': 80, 'one or two hundred men': 200, 'a few hundred men': 400, 'several hundred men': 750, 'about a thousand men': 1200, 'well over a thousand men': 2000, 'thousands of men': 3500 };

/** What changes how he plays. Tuned on seeds 1 to 20 only. */
export const WAY = { sure: 0.85, seatSure: 0.8, guardHexes: 12, horizon: 12, region: 60, keep: 250, market: 11, throneMost: 1800, starve: 0.85, waits: 160, others: 9, gabriel: 600, big: 650, relief: 10, throneFrom: 1100, mend: 0.6, dare: 0.2, bored: 5, rivalSeat: 4000, seat: 1800, kills: 0.8, chase: 1, courtFrom: 3, courtMight: 0, both: false, spent: 0.6, straight: false, door: 0, march: 0, far: 0.5, buyThrone: true, truces: true };

/** Says with --why what he leaves alone. */
const WHY = { on: process.argv.includes('--why') };
interface Seen { faction: SideId; hex: string; units: readonly CampaignUnit[] | null; men: number; turn: number }
interface Aim { place: PlaceView; turns: number; chance: number; score: number; last: string; walled: boolean }

/**
 * A start changed by hand, to see what an unfair one comes from. Nothing in src/ is changed. `coin3000`: so much more coin for the player.
 * `peace`: at peace with the three big factions, and still at war with the siblings. `truce`: a truce of 8 turns with both siblings.
 * `war`: at war with Almadena and Morivik, as Tavian is, for an undivided Aquilar. `wall`: a wall of stone round his seat. `whole`: every unit of his at full strength. `twice`: his armies twice over.
 */
function changed(s: CampaignState, me: SideId, how: string): CampaignState {
  const e = s.economy!, rel = (o: SideId, to: 'peace' | 'war' | 'truce'): CampaignState['relations'] => ({ [[me, o].sort().join('|')]: { stance: to, since: 1, ...(to === 'truce' && { until: 8 }) } });
  if (how.startsWith('coin')) return { ...s, economy: { ...e, treasury: { ...e.treasury, [me]: { ...e.treasury[me]!, coin: e.treasury[me]!.coin + +how.slice(4) } } } };
  if (how === 'peace') return { ...s, relations: { ...s.relations, ...rel('basin', 'peace'), ...rel('southland', 'peace'), ...rel('cascadia', 'peace') } };
  if (how === 'truce') return { ...s, relations: { ...s.relations, ...Object.assign({}, ...HEIRS.filter(h => h !== me).map(h => rel(h, 'truce'))) } };
  if (how === 'war') return { ...s, relations: { ...s.relations, ...rel('southland', 'war'), ...rel('cascadia', 'war') } };
  if (how === 'whole') return { ...s, armies: s.armies.map(a => (a.faction === me ? { ...a, units: a.units.map(u => ({ ...u, men: typeOf(u.t).men })) } : a)) };
  if (how === 'wall') { const p = SEATS[me]!, b = Object.fromEntries((engine!.city(s, p)!.buildings ?? []).filter(x => x.level).map(x => [x.building, x.level])); return { ...s, economy: { ...e, built: { ...e.built, [p]: { ...b, wall: 1 } } } }; }
  if (how === 'twice') { let id = s.nextId; return { ...s, armies: s.armies.map(a => (a.faction === me ? { ...a, units: [...a.units, ...a.units.filter(u => !isGeneral(u)).map(u => ({ ...u, id: id++, name: `${u.name} B` }))].slice(0, ARMY_UNITS) } : a)), nextId: id }; }
  throw new Error(`no such start: ${how}`);
}

let engine: CampaignApi | undefined;
export function playNew(who: Who, seed: number, turns: number, tell?: (line: string) => void, start = ''): Run {
  const api = (engine ??= createCampaign(realWorld())), me: SideId = who === 'aquilar' ? 'valley' : who;
  let s: CampaignState = api.newGame(who === 'aquilar' ? { seed, faction: 'valley', heir: 'livara', peace: true } : { seed, faction: 'valley', heir: who, story: true });
  for (const how of start.split('+').filter(Boolean)) s = changed(s, me, how);
  const run: Run = { who, script: 'new', seed, turns, ...(start && { start }), each: [], out: {}, yielded: [], gabriel: [], took: 0, lost: 0, battles: [0, 0], stall: [], seatLost: [], ms: [] };
  const say = (x: string): void => tell?.(`  ${s.turn} ${x}`);

  // ---- What he knows ----
  const armies = new Map<number, Seen>(), inside = new Map<string, { units: readonly CampaignUnit[] | null; men: number; turn: number }>();
  let places = api.places(s);
  const startPlaces = places;
  const foot = (f: SideId): CampaignUnit[] => (isHeir(f) ? HEIR_STARTS[f].army.map(u => fresh(u.t, Math.round((typeOf(u.t).men * (f === 'tavian' ? Math.min(100, 60 + 3 * s.turn) : 100)) / 100))) : START_LIST[peopleOf(f)].units.map(u => fresh(u.t)));
  const expected = (p: PlaceView): CampaignUnit[] => {
    const seat = seatOf(p.faction) === p.id, list = START_LIST[peopleOf(p.faction)].units.map(u => u.t), n = p.kind === 'town' ? 0 : GARRISON_UNITS[p.size ?? 3] + (seat ? 1 : 0);
    if (p.faction === 'council') return ['inf', 'archer', 'inf', 'archer', 'inf', 'inf', 'inf', 'archer'].map(k => fresh(list.find(t => typeOf(t).cls === k)!));
    return GARRISON_KINDS.slice(0, n).map(k => fresh(list.find(t => typeOf(t).cls === k)!));
  };
  const seatOf = (f: SideId): string | undefined => SEATS[f] ?? api.standing!(s).rivals.flatMap(r => (r.faction === f ? [[...startPlaces.values()].find(p => p.hex === r.seat.hex)?.id] : []))[0];
  /** So many men of a people, as their usual foot, when he sees only how many they are. */
  const like = (f: SideId, n: number): CampaignUnit[] => { const all = foot(f).filter(u => !isGeneral(u)), full = men(all); return all.map(u => ({ ...u, men: Math.max(1, Math.round((u.men * n) / full)) })); };
  const look = (): void => {
    places = api.places(s);
    const sight = api.sight(s);
    // An army he remembers in a hex he sees now, and that is not there any more, is somewhere else.
    const now = api.ground(s).sight;
    for (const [id, a] of armies) if (!sight.has(id) && (now.has(a.hex) || s.turn - a.turn > 4)) armies.delete(id);
    for (const a of s.armies) { const v = sight.get(a.id); if (v && a.faction !== me) armies.set(a.id, { faction: a.faction, hex: a.hex, units: v.detail === 'full' ? a.units : null, men: v.detail === 'full' ? men(a.units) : WORDS[v.size] ?? 750, turn: s.turn }); }
    for (const p of places.values()) if (p.garrison && p.faction !== me) inside.set(p.id, { units: p.garrison.units ?? null, men: p.garrison.units ? men(p.garrison.units) : WORDS[p.garrison.size] ?? 400, turn: s.turn });
  };
  const unitsOf = (x: Seen): readonly CampaignUnit[] => x.units ?? like(x.faction, x.men);
  const stance = (f: SideId) => api.diplomacy!.stance(s, me, f);
  const isOut = (f: SideId): boolean => s.out?.[f] !== undefined;
  const ally = (f: SideId): boolean => s.yielded?.[f] === me;
  const foe = (f: SideId): boolean => f !== me && stance(f) === 'war' && !ally(f);
  /** Who stands in a city: what he sees, else what he remembers for three turns, else what such a city has at the start. */
  const defenders = (p: PlaceView): CampaignUnit[] => {
    const m = inside.get(p.id), known = m && s.turn - m.turn <= 3, usual = expected(p), gar = known ? m.units ?? (m.men && men(usual) <= 1.25 * m.men && men(usual) >= 0.4 * m.men ? usual : like(p.faction, m.men)) : usual, here = [...armies.values()].filter(a => a.faction === p.faction && a.hex === p.hex);
    // Nobody has seen the main army of a side for a while: it can be at its seat.
    const away = seatOf(p.faction) === p.id && !isOut(p.faction) && p.faction !== 'council' && !(m && m.turn === s.turn) && ![...armies.values()].some(a => a.faction === p.faction && a.men > 300 && s.turn - a.turn <= 2);
    return [...gar, ...here.flatMap(unitsOf), ...(away ? foot(p.faction) : [])];
  };

  // ---- Orders ----
  const mine = (): CampaignArmy[] => s.armies.filter(a => a.faction === me), army = (id: number): CampaignArmy | undefined => s.armies.find(a => a.id === id && a.faction === me);
  const held = (): PlaceView[] => [...places.values()].filter(p => p.kind === 'capital' && p.faction === me);
  const purse = (): number => s.economy!.treasury[me]!.coin;
  const go = (o: CampaignOrder | SeaOrder): boolean => {
    const was = s, from = performance.now(), r = api.apply(s, o), ms = performance.now() - from;
    if (!r.ok) return false;
    s = r.state;
    if (o.kind === 'endTurn') run.ms.push(Math.round(ms));
    if (s.regions.gabriel !== was.regions.gabriel) run.gabriel.push({ turn: s.turn, by: s.regions.gabriel! });
    for (const id of Object.keys(s.regions)) if (s.regions[id] !== was.regions[id]) { if (s.regions[id] === me) run.took++; else if (was.regions[id] === me) { run.lost++; say(`LOST ${id} to ${s.regions[id]}`); if (`capital:${id}` === SEATS[me]) run.seatLost.push(s.turn); } if (s.regions[id] === me) say(`took ${id} from ${was.regions[id]}`); }
    for (const f of sidesOf(s)) if (isOut(f) && was.out?.[f] === undefined) say(`${f} is out`);
    if (s.battle) {
      const offer = api.settling!(s)!, attacks = s.armies.find(a => a.id === s.battle!.attacker)?.faction === me, won = offer.order.winner === (attacks ? 0 : 1);
      run.battles[won ? 0 : 1]++;
      say(`${attacks ? 'attacks' : 'is attacked'} at ${s.battle.place ?? s.battle.hex}, odds ${offer.odds}, ${won ? 'won' : 'LOST'}`);
      go(offer.order);
    }
    if (s.seaBattle) go({ kind: 'seaBattle' });
    look();
    return true;
  };

  // ---- Where an army could go ----
  const plans = new Map<string, { turns: number; last: string } | null>();
  const way = (a: CampaignArmy, to: string): { turns: number; last: string } | null => {
    if (a.hex === to) return { turns: 0, last: to };
    const key = `${s.turn}|${a.id}|${a.hex}|${a.left}|${to}`;
    if (!plans.has(key)) { const w = api.plan(s, a.id, to); plans.set(key, w && w.hexes.at(-1) === to ? { turns: w.stops.length, last: w.hexes.at(-2)! } : null); }
    return plans.get(key)!;
  };
  /** The cities it could take, best first: what they are worth and what taking them costs, by the turns it takes. */
  const aims = (a: CampaignArmy, with_: readonly CampaignUnit[] = a.units, most = 7): Aim[] => {
    const all = [...places.values()].filter(p => p.kind === 'capital' && p.faction !== me && !ally(p.faction) && wanted(p) && (foe(p.faction) || stance(p.faction) === 'peace')).map(p => ({ p, d: apart(a.hex, p.hex) })).filter(x => x.d <= 45).sort((x, y) => x.d - y.d).slice(0, 16);
    const out: Omit<Aim, 'turns' | 'last'>[] = [];
    for (const { p, d } of all) {
      const inside_ = defenders(p), camped = a.camp?.place === p.id, walled = !!p.walled && inside_.length > 0, them = walled && !camped ? inside_.map(u => ({ ...u, men: Math.max(1, Math.round(u.men * WAY.starve)) })) : inside_, how: Circumstance = walled ? 'ram' : 'gate', { chance } = chances(with_, them, how), sure = chance / 1e4;
      if (camped && sure < WAY.seatSure && sure > 0.25) { out.push({ place: p, chance: sure, walled, score: 1e6 }); continue; }
      if (them.length && sure < (seatOf(p.faction) === p.id ? WAY.seatSure : WAY.sure) - Math.min(WAY.dare, 0.05 * idle)) { if (WHY.on) say(`   not ${p.id}: ${Math.round(might(with_))} against ${Math.round(might(them))} ${how} ${sure}`); continue; }
      // Who could come to its help or take it back: what is left afterwards has to live with them.
      const pays = them.length ? 0.6 * might(them, how) * 1.15 : 0, left = might(with_) - pays, near = [...armies.values()].filter(x => foe(x.faction) && s.turn - x.turn <= 1 && x.hex !== p.hex && !held().some(h => h.hex === x.hex) && apart(x.hex, p.hex) <= WAY.relief).map(x => might(unitsOf(x)));
      if (near.some(n => n > left * 1.2)) { if (WHY.on) say(`   not ${p.id}: relief ${near.map(Math.round)} against ${Math.round(left)}`); continue; }
      // An army that is beaten in its city is gone for good, and with its general the last of a side that has lost its seat.
      const within = [...armies.values()].filter(x => x.faction === p.faction && x.hex === p.hex), lostSeat = places.get(seatOf(p.faction) ?? '')?.faction !== p.faction, beats = within.reduce((n, x) => n + might(unitsOf(x)), 0) * COIN_FOR_MIGHT * WAY.kills + (lostSeat && !isOut(p.faction) && within.some(x => x.units?.some(isGeneral) ?? x.men > 300) ? 2500 : 0);
      const size = p.size ?? 3, seat = seatOf(p.faction) === p.id, rival = peopleOf(p.faction) !== 'valley';
      const worth = WAY.horizon * ({ 1: 30, 2: 40, 3: 65, 4: 110, 5: 190 }[size] + WAY.region) + (p.id === SEATS[me] ? 4000 : 0) + (seat && !isOut(p.faction) ? (p.faction === 'council' ? 600 : rival ? WAY.rivalSeat : WAY.seat) : 0) + (startPlaces.get(p.id)?.faction === me ? 300 : 0) + beats;
      out.push({ place: p, chance: sure, walled, score: (worth - COIN_FOR_MIGHT * pays) / (1.5 + d / 9 + (walled ? 1 : 0) + (foe(p.faction) ? 0 : 1)) });
    }
    return out.filter(x => x.score > 0).sort((x, y) => y.score - x.score).slice(0, most).flatMap(x => { const near_ = apart(a.hex, x.place.hex), w = way(a, x.place.hex) ?? (foe(x.place.faction) ? null : { turns: Math.ceil(near_ / 9) + 1, last: a.hex }); if (!w && WHY.on) say(`   no way to ${x.place.id}: ${JSON.stringify(((p) => p && { end: p.hexes.at(-1), by: p.blockedBy, at: p.blockedAt, n: p.hexes.length })(api.plan(s, a.id, x.place.hex)))}`); return w || a.camp?.place === x.place.id ? [{ ...x, turns: w?.turns ?? 1, last: w?.last ?? a.hex, score: x.score * (1.5 + apart(a.hex, x.place.hex) / 9) / (0.8 + (w?.turns ?? 1)) }] : []; }).sort((x, y) => y.score - x.score);
  };
  const strike = (id: number, to: Aim): void => {
    const a = army(id);
    if (!a) return;
    if (!foe(to.place.faction)) { const r = api.diplomacy!.relations(s).find(x => x.faction === to.place.faction); if (r?.mayDeclare === true && !r.bound && !r.war) { say(`declares war on ${to.place.faction}`); go({ kind: 'declare', on: to.place.faction }); } return; }
    if (to.walled) {
      if (a.camp?.place === to.place.id) { if (a.camp.ready <= s.turn && to.chance >= WAY.seatSure - Math.min(WAY.dare, 0.05 * (s.turn - a.camp.ready)) ) go({ kind: 'march', army: id, to: to.place.hex }); return; }
      if (a.hex !== to.last && apart(a.hex, to.place.hex) > 1) go({ kind: 'march', army: id, to: to.last });
      const now = army(id);
      if (now && apart(now.hex, to.place.hex) === 1) go({ kind: 'camp', army: id, place: to.place.id, builds: 'ram' });
    } else go({ kind: 'march', army: id, to: to.place.hex });
  };

  // ---- Treaties ----
  /** His main army stands in their land or at its edge. Peace would shut it in there. */
  const inLand = (f: SideId): boolean => mine().some(a => might(a.units) > 300 && [...places.values()].some(p => p.faction === f && p.kind === 'capital' && apart(p.hex, a.hex) <= 9));
  const talk = (): void => {
    const views = api.diplomacy!.relations(s);
    // Coin he puts aside to buy the claim of a sibling he is not after.
    if (WAY.buyThrone && s.turn >= WAY.courtFrom && mine().reduce((n, a) => n + might(a.units), 0) >= WAY.courtMight && views.some(r => r.throne && !ally(r.faction) && !isOut(r.faction) && r.faction !== prey && [...places.values()].filter(p => p.faction === r.faction && p.kind === 'capital').length >= 3)) saving = WAY.throneFrom + 200;
    for (const r of views) if (r.brings) {
      const terms = s.envoys!.find(e => e.id === r.brings!.envoy)!.brings!, crown = terms.find(t => t.t === 'throne') as Extract<Term, { t: 'throne' }> | undefined, pays = terms.some(t => t.t === 'coin' && t.by === me);
      const yes = crown ? crown.by !== me : r.faction !== 'council' && !pays && !(terms.some(t => t.t === 'truce') && (r.faction === prey || (peopleOf(r.faction) !== 'valley' && inLand(r.faction))));
      if (r.brings.may === true && go({ kind: 'answer', envoy: r.brings.envoy, yes })) { say(`${yes ? 'takes' : 'refuses'} ${r.faction}: ${r.brings.words.join('; ')}`); if (yes && crown) run.yielded.push({ by: r.faction, turn: s.turn, coin: 0 }); }
    }
    // What #420 adds, where the rules have it: a beaten heir joins him for a promise, and he keeps it as soon as he can. On rules without it nothing happens here.
    for (const r of views as unknown as readonly { faction: SideId; parley?: { join: true | string; vow: string }; promise?: { state: string; may: true | string } }[]) {
      if (r.promise?.state === 'open' && r.promise.may === true && go({ kind: 'honor', heir: r.faction } as never)) say(`keeps his promise to ${r.faction}`);
      if (WAY.buyThrone && r.parley?.join === true && !(r.parley.vow === 'treaty' && prey === 'southland') && [...places.values()].filter(p => p.faction === r.faction && p.kind === 'capital').length >= 2 && go({ kind: 'parley', heir: r.faction, say: 'join' } as never)) { say(`${r.faction} joins him for a promise`); run.yielded.push({ by: r.faction, turn: s.turn, coin: 0 }); }
    }
    const view = api.diplomacy!.envoys(s), gone = new Set([...view.values()].filter(e => e.mine && !e.home).map(e => e.to));
    for (const e of view.values()) if (e.mine && !e.home && e.turns === 0) {
      const f = e.to!, r = views.find(x => x.faction === f);
      if (!r || isOut(f) || (!r.throne && inLand(f) && stance(f) === 'war')) { go({ kind: 'recall', envoy: e.id }); continue; }
      const crown = !!r.throne && WAY.buyThrone && !ally(f) && (purse() >= WAY.throneFrom || !!e.asks?.terms.some(t => t.t === 'throne') || stance(f) !== 'war'), terms: Term[] = crown ? [{ t: 'throne', by: f }] : [{ t: 'truce', turns: 8 }];
      if (e.asks) {
        const coin = e.asks.terms.find(t => t.t === 'coin') as Extract<Term, { t: 'coin' }> | undefined, price = coin?.coin ?? 0;
        if (price > (crown ? WAY.throneMost : 450)) { go({ kind: 'recall', envoy: e.id }); continue; }
        saving = crown && price <= WAY.throneMost ? Math.max(saving, price + 100) : saving;
        if (purse() >= price + (crown ? 100 : 200) && go({ kind: 'offer', envoy: e.id, terms: e.asks.terms })) { const ok = crown ? ally(f) : stance(f) === 'truce'; say(`${ok ? 'agreed with' : 'refused by'} ${f}: ${crown ? 'throne' : 'truce'} for ${price}`); if (ok && crown) { run.yielded.push({ by: f, turn: s.turn, coin: price }); saving = 0; } }
      } else if (go({ kind: 'offer', envoy: e.id, terms })) { say(`offers ${f} ${terms[0]!.t}: ${ally(f) || stance(f) === 'truce' ? 'yes' : 'no'}`); if (crown && ally(f)) run.yielded.push({ by: f, turn: s.turn, coin: 0 }); }
    }
    for (const r of views) {
      const f = r.faction;
      if (isOut(f) || f === 'council' || ally(f) || gone.has(f) || f === prey || (peopleOf(f) !== 'valley' && inLand(f)) || (s.turn - (asked.get(f) ?? -9)) < (purse() > 1800 ? 2 : 5)) continue;
      const wants = r.stance === 'war' ? WAY.truces || (!!r.throne && WAY.buyThrone) : !!r.throne && WAY.buyThrone && purse() >= WAY.throneFrom;
      const road = wants ? api.diplomacy!.route(s, f) : null;
      if (road && go({ kind: 'envoy', from: road.from, to: road.to })) asked.set(f, s.turn);
    }
    for (const r of api.diplomacy!.relations(s)) if (r.ally?.yields === 'they' && !r.ally.call) { const t = r.ally.targets?.find(x => !x.hard && x.costs !== 'word' && (foe(x.holder) || isOut(x.holder))); if (t && go({ kind: 'call', ally: r.faction, place: t.place })) say(`asks ${r.faction} to take ${t.name}`); }
  };
  const asked = new Map<SideId, number>();
  let saving = 0;
  const best = (): number => Math.max(0, ...mine().map(a => might(a.units)));
  /** The cities he goes for: those of the one enemy he has picked, his own, those of whoever is out, and what stands empty next to his land. */
  const wanted = (p: PlaceView): boolean => (p.faction === prey && !(WAY.straight && peopleOf(p.faction) !== 'valley' && p.id !== seatOf(p.faction) && places.get(seatOf(p.faction) ?? '')?.faction === p.faction && !(held().some(h => apart(h.hex, p.hex) <= WAY.door) && best() < WAY.march))) || isOut(p.faction) || startPlaces.get(p.id)?.faction === me || (p.faction === 'council' ? mine().some(a => might(a.units) > WAY.gabriel) : foe(p.faction) && held().some(h => apart(h.hex, p.hex) <= WAY.others) && !defenders(p).length);
  /** Whom he wants to beat next, so he makes no truce with them: the enemy whose land is nearest for what it can field. */
  let prey: SideId | undefined, idle = 0, mending = 0;
  const left_ = new Map<SideId, number>();
  const choose = (): void => {
    if (prey && idle >= WAY.bored) { left_.set(prey, s.turn + 8); idle = 0; }
    const ready = (f: SideId): boolean => s.turn >= (left_.get(f) ?? 0) && (peopleOf(f) === 'valley' ? foe(f) && !(WAY.both && s.turn < 24) : stance(f) !== 'truce' && best() >= WAY.big);
    // He stays at a war with one of the three big factions until it is won or his army is spent: turning round halfway costs a year.
    if (prey && peopleOf(prey) !== 'valley' && !isOut(prey) && stance(prey) !== 'truce' && s.turn >= (left_.get(prey) ?? 0) && best() >= WAY.big * WAY.spent) return;
    if (prey && !isOut(prey) && ready(prey) && !ally(prey) && s.turn % 4) return;
    const seat = places.get(SEATS[me]!)!, home = held(), cost = (f: SideId): number => { const theirs = [...places.values()].filter(p => p.faction === f && p.kind === 'capital'); return theirs.length ? Math.min(...theirs.map(p => Math.min(...(home.length ? home : [seat]).map(h => apart(h.hex, p.hex))))) + apart(seat.hex, startPlaces.get(seatOf(f)!)!.hex) * WAY.far + Math.max(START_MIGHT[f] ?? 0, might([...armies.values()].filter(a => a.faction === f).flatMap(unitsOf))) / 40 : Infinity; };
    // A truce closes the land of whoever it is with, so there may be no way to an enemy behind it.
    const head = mine().sort((a, b) => might(b.units) - might(a.units))[0], shut = (f: SideId): number => !head || !foe(f) || [...places.values()].filter(p => p.faction === f && p.kind === 'capital').sort((a, b) => apart(a.hex, head.hex) - apart(b.hex, head.hex)).slice(0, 3).some(p => way(head, p.hex)) ? 0 : 40;
    const next = sidesOf(s).filter(f => f !== me && f !== 'council' && !isOut(f) && !ally(f) && ready(f)).sort((a, b) => cost(a) + shut(a) - cost(b) - shut(b))[0];
    if (next !== prey) say(`goes for ${next}`);
    prey = next;
  };

  // ---- A turn ----
  const act = (): void => {
    look(); choose(); saving = 0; talk();
    const danger = (p: PlaceView): Seen[] => [...armies.values()].filter(a => foe(a.faction) && s.turn - a.turn <= 1 && apart(a.hex, p.hex) <= ([...places.values()].some(x => x.hex === a.hex && x.faction === a.faction) ? 5 : WAY.guardHexes));
    const front = (p: PlaceView): number => Math.min(99, ...[...places.values()].filter(x => x.kind === 'capital' && foe(x.faction) && !isOut(x.faction)).map(x => apart(x.hex, p.hex)));
    // Men who stand in cities for nothing march. At the border one unit stays, in the seat two.
    const crowd = Math.max(0, ...mine().map(a => a.units.length));
    for (const p of held()) {
      const us = s.garrisons?.[p.id] ?? [], keep = p.id === SEATS[me] ? 2 : front(p) <= 16 || danger(p).length ? 1 : 0, rank = us.filter(u => !isGeneral(u) && u.since !== s.turn && (crowd < ARMY_UNITS - 2 || might([u]) >= 0.5 * might([fresh(u.t)]))).sort((a, b) => might([a], 'gate') - might([b], 'gate')), out = [...us.filter(u => isGeneral(u) && u.since !== s.turn), ...rank.slice(keep)];
      if (out.length && !danger(p).some(a => might(unitsOf(a)) > might(us)) && (men(out) >= WAY.waits || mine().some(a => a.hex === p.hex || (might(a.units) > 200 && apart(a.hex, p.hex) <= 10)))) go({ kind: 'muster', place: p.id, units: out.slice(0, ARMY_UNITS).map(u => u.id) });
    }
    const merge = (): void => { for (const { id } of mine()) for (const y of mine()) { const x = army(id); if (x && y.id !== id && army(y.id) && y.hex === x.hex && !x.camp && !y.camp && x.units.length + y.units.length <= ARMY_UNITS) go({ kind: 'join', army: y.id, into: id }); }
      // A full army leaves its weakest units in the city for better ones that are there.
      const head = mine().sort((a, b) => might(b.units) - might(a.units))[0], at = head && held().find(p => p.hex === head.hex);
      if (head && at && !head.camp) for (const { id } of mine()) {
        const y = army(id), h = army(head.id)!;
        if (!y || id === h.id || y.hex !== h.hex) continue;
        const rest = new Set([...h.units, ...y.units].sort((a, b) => Number(isGeneral(b)) - Number(isGeneral(a)) || might([b]) - might([a])).slice(ARMY_UNITS).map(u => u.id)), off = h.units.filter(u => rest.has(u.id)), left = y.units.filter(u => rest.has(u.id));
        if (left.length === y.units.length) continue;
        if (off.length) go({ kind: 'garrison', army: h.id, units: off.map(u => u.id) });
        if (left.length) go({ kind: 'garrison', army: id, units: left.map(u => u.id) });
        go({ kind: 'join', army: id, into: h.id });
      } };
    merge();
    const arsenal = new Set(held().filter(p => api.city(s, p.id)?.offers.some(o => o.t === 'heavy' && !o.lacks)).map(p => p.id)), marines = new Set(held().filter(p => api.city(s, p.id)?.offers.some(o => o.t === 'rr_marine' && !o.lacks)).map(p => p.id));
    const whole = (a: CampaignArmy): number => might(a.units) / might(a.units.map(u => ({ ...u, men: typeOf(u.t).men })));
    const mend = (a: CampaignArmy): void => { const at = (arsenal.size ? arsenal : marines), where = held().filter(p => at.has(p.id)).map(p => ({ p, w: way(a, p.hex) })).filter(x => x.w).sort((x, y) => x.w!.turns - y.w!.turns)[0]; if (where && where.w!.turns > 0) go({ kind: 'march', army: a.id, to: where.p.hex }); };
    const order = (): number[] => mine().sort((a, b) => might(b.units) - might(a.units)).map(a => a.id), hammer = order()[0], taken = new Set<string>();
    let stall = '';
    for (const id of order()) {
      const a = army(id);
      if (!a) continue;
      // An enemy in the field that he beats, near his land or near his army: an army that is gone defends nothing.
      const sight = api.sight(s), prey_ = [...armies].filter(([x, v]) => sight.has(x) && foe(v.faction) && apart(v.hex, a.hex) <= 20 && ![...places.values()].some(p => p.hex === v.hex && p.faction === v.faction)).map(([x, v]) => ({ x, v, c: chances(a.units, unitsOf(v), 'open').chance / 1e4 })).filter(x => x.c >= 0.8 && api.canAttack(s, id, x.x) === true && (way(a, x.v.hex)?.turns ?? 9) <= (x.v.faction === prey && id === hammer ? WAY.chase : 1)).sort((x, y) => y.v.men - x.v.men)[0];
      if (prey_ && !a.camp) { go({ kind: 'march', army: id, to: prey_.v.hex }); if (army(id)?.left === 0 || !army(id)) continue; }
      const again = army(id);
      if (!again) continue;
      // His seat, and any city an enemy can take that he can hold by standing in it.
      const weak = held().filter(p => { const us = [...(s.garrisons?.[p.id] ?? []), ...mine().filter(x => x.hex === p.hex && x.id !== id).flatMap(x => x.units)]; return danger(p).some(d => chances(unitsOf(d), us.length ? us : [fresh('skirm', 1)], 'gate').chance > 5000 && chances(unitsOf(d), [...us, ...again.units], 'gate').chance < 4000) && !taken.has(p.id); }).sort((x, y) => Number(y.id === SEATS[me]) - Number(x.id === SEATS[me]) || (y.size ?? 0) - (x.size ?? 0));
      const guard = weak.find(p => (way(again, p.hex)?.turns ?? 9) <= 1 && (p.id === SEATS[me] || id !== hammer));
      if (guard && !again.camp) { taken.add(guard.id); if (again.hex !== guard.hex) go({ kind: 'march', army: id, to: guard.hex }); if (id === hammer) { stall = 'neighbors'; if (WHY.on) say(`   guards ${guard.id}`); } continue; }
      if (id === hammer && !again.camp && whole(again) < WAY.mend && purse() > 400 && mending++ < 3) { stall = 'mends'; mend(again); continue; }
      if (id === hammer && whole(again) >= WAY.mend) mending = 0;
      const all = aims(again).filter(x => !taken.has(x.place.id) && (id === hammer || ((isOut(x.place.faction) || !defenders(x.place).length || might(again.units) > 230) && ![...armies.values()].some(e => foe(e.faction) && apart(e.hex, x.place.hex) <= 12 && might(unitsOf(e)) > 0.8 * might(again.units))))), best = (again.camp && all.find(x => x.place.id === again.camp!.place)) || all[0];
      if (best) {
        // Together with those who are near he may take something far better.
        if (id === hammer && !again.camp) {
          const near = mine().filter(x => x.id !== id && (way(x, again.hex)?.turns ?? 9) <= 1), sum = [...again.units, ...near.flatMap(x => x.units)].slice(0, ARMY_UNITS), more = near.length ? aims(again, sum)[0] : undefined;
          if (more && more.score > 1.5 * best.score && more.place.id !== best.place.id) { go({ kind: 'gather', into: id, armies: near.map(x => x.id) }); merge(); if (best.turns > 1) { strike(id, more); taken.add(more.place.id); } continue; }
        }
        taken.add(best.place.id);
        strike(id, best);
        // One unit stays in a city he has just won, when somebody near could walk in.
        const now = army(id), at = now && held().find(p => p.hex === now.hex);
        if (now && at && !(s.garrisons?.[at.id]?.length) && front(at) <= 14 && now.units.length > 3) { const u = now.units.filter(x => !isGeneral(x)).sort((x, y) => might([x], 'gate') - might([y], 'gate'))[0]; if (u) go({ kind: 'garrison', army: id, units: [u.id] }); }
        continue;
      }
      if (id === hammer) { stall = 'strong'; }
      // Nothing it can take alone: to the main army, or the main army home to fill its ranks.
      const head = army(hammer!);
      if (id !== hammer && head && head.hex !== again.hex && way(again, head.hex)) {
        if (head.units.length + again.units.length <= ARMY_UNITS) { if (again.joins !== head.id) go({ kind: 'gather', into: head.id, armies: [id] }); }
        else if (held().some(p => p.hex === head.hex) && again.units.some(u => might([u]) > Math.min(...head.units.filter(x => !isGeneral(x)).map(x => might([x]))) * 1.3)) go({ kind: 'march', army: id, to: head.hex });
        else if (!held().some(p => p.hex === again.hex)) mend(again);
        continue;
      }
      if (id === hammer) mend(again);
    }
    merge();
    // ---- The house ----
    const realm = api.realm(s), net = (xs: readonly { amount: number }[]): number => xs.reduce((n, x) => n + x.amount, 0), homes = held(), views = homes.map(p => ({ p, v: api.city(s, p.id)! })).filter(x => x.v);
    if (realm.missing > 0) go({ kind: 'buyGrain', grain: Math.max(1, Math.min(realm.missing + 10, realm.room, Math.floor(purse() / 3))) });
    const full = views.reduce((n, x) => n + x.v.men.now, 0) / Math.max(1, views.reduce((n, x) => n + x.v.men.most, 0));
    go({ kind: 'tax', level: purse() > 1800 && full < 0.6 ? 'low' : purse() < 1500 && full > 0.35 ? 'high' : 'normal' });
    for (const { p } of views) { const r = api.city(s, p.id)!.refill; if (r && r.ok === true && r.coin <= purse() - 100) go({ kind: 'refill', place: p.id, units: r.units }); }
    // A market where it pays back soon.
    if (!danger(places.get(SEATS[me]!)!).length) for (const { p, v } of views) { const b = v.buildings?.find(x => x.building === 'market')?.next, gives = net(v.coin), more = b?.level === 2 ? 0.4 : 0.35; if (b && b.ok === true && b.coin <= purse() - 150 - saving && b.coin / (gives * more) <= WAY.market) go({ kind: 'erect', place: p.id, building: 'market' }); }
    // Barracks in a big city he has won, when none near trains the best foot.
    if (!arsenal.size || views.some(x => (x.p.size ?? 0) >= 4 && ![...arsenal].some(y => apart(places.get(y)!.hex, x.p.hex) <= 14))) for (const { p, v } of [...views].sort((x, y) => (y.p.size ?? 0) - (x.p.size ?? 0) || y.v.men.most - x.v.men.most)) { const b = v.buildings?.find(x => x.building === 'barracks'); if (v.work?.building === 'barracks') break; if (((p.size ?? 0) >= 4 || !arsenal.size) && b && b.level < 2 && b.next?.ok === true && b.next.coin <= purse() - 200 - saving) { go({ kind: 'erect', place: p.id, building: 'barracks' }); break; } }
    // A city that was taken has lost its barracks and range, and its men serve nobody until there are some again. With coin to spare he pays for all that helps.
    for (const { p, v } of views) { const none = v.offers.every(o => o.lacks || o.bronze), b = v.buildings?.find(x => x.building === 'barracks'); if (none && b && b.next?.ok === true && b.level === 0 && b.next.coin <= purse() - 250 - saving && v.men.most >= 90 && front(p) > 5) go({ kind: 'erect', place: p.id, building: 'barracks' }); }
    if (purse() > 2200 + saving) for (const { p } of [...views].sort((x, y) => (y.p.size ?? 0) - (x.p.size ?? 0))) { const v = api.city(s, p.id)!; for (const k of ['barracks', 'market', 'range'] as const) { const b = v.buildings?.find(x => x.building === k)?.next; if (b && b.ok === true && b.coin <= purse() - 1800 - saving && go({ kind: 'erect', place: p.id, building: k })) break; } if (v.growth?.next?.ok === true && v.growth.next.coin <= purse() - 2500) go({ kind: 'grow', place: p.id }); }
    // Men: the most strength for the coin they cost and eat, as long as the bread can be paid.
    const bread = 3 * Math.max(0, -net(realm.grain)), pays = net(realm.coin);
    let spare = pays - bread, short = '';
    const at = army(hammer!)?.hex ?? places.get(SEATS[me]!)!.hex;
    for (const { p } of [...views].sort((x, y) => apart(x.p.hex, at) - apart(y.p.hex, at))) for (let i = 0; i < 3; i++) {
      const own = mine().flatMap(a => a.units), line = men(own.filter(u => typeOf(u.t).cls === 'inf' || typeOf(u.t).cls === 'cav')), light = men(own.filter(u => typeOf(u.t).cls === 'skirm' || typeOf(u.t).cls === 'archer')), c = api.city(s, p.id)!;
      if (c.training.length >= c.slots) break;
      const fit = c.offers.filter(o => !o.lacks && !(o.bronze)), worth = (o: { t: string; coin: number; grain: number }): number => might([fresh(o.t)]) * (typeOf(o.t).cls === 'skirm' || typeOf(o.t).cls === 'archer' ? (light + 60 > 1.6 * line ? 0.5 : 1) : 1) / (o.coin + 3 * 6 * o.grain);
      const best = [...fit].sort((a, b) => worth(b) - worth(a)), pick = best.find(o => o.ok === true && o.coin <= purse() - 60 - saving);
      if (!pick) { short ||= best.some(o => o.coin <= purse() - saving) ? 'men' : 'coin'; break; }
      // Better foot soon than light foot now, unless the region is full and its men are lost.
      const wait = best[0]!;
      if (pick !== wait && worth(pick) < 0.8 * worth(wait) && c.men.now < 0.85 * c.men.most) { short ||= wait.coin > purse() - saving ? 'coin' : 'men'; break; }
      if (spare - 3 * pick.grain < (purse() > 3000 ? -900 : purse() > 1500 ? -400 : -40)) { short ||= 'coin'; break; }
      if (!go({ kind: 'recruit', place: p.id, t: pick.t })) break;
      spare -= 3 * pick.grain;
    }
    if (stall === 'strong') stall = short || 'neighbors';
    idle = stall ? (stall === 'mends' ? idle : idle + 1) : 0;
    run.stall.push(stall);
  };
  const snap = (): void => {
    const own = Object.values(s.regions).filter(f => f === me).length, allied = Object.values(s.regions).filter(f => ally(f)).length, us = [...mine().flatMap(a => a.units), ...[...places.values()].filter(p => p.faction === me).flatMap(p => s.garrisons?.[p.id] ?? [])], r = isOut(me) ? undefined : api.realm(s), net = (xs?: readonly { amount: number }[]): number => xs?.reduce((n, x) => n + x.amount, 0) ?? 0;
    run.each.push({ own, allied, men: men(us), might: Math.round(might(us)), coin: purse(), income: net(r?.coin), grain: net(r?.grain), armies: mine().length });
  };
  look(); snap();
  for (let t = 0; t < turns; t++) {
    act();
    if (tell) { const x = run.each.at(-1)!; say(`-- regions ${x.own}+${x.allied}, might ${x.might}, coin ${purse()} (${x.income}), grain ${x.grain}; stall ${run.stall.at(-1) || '-'}; armies ${mine().map(a => `${Math.round(might(a.units))}@${[...places.values()].find(p => p.hex === a.hex)?.id.slice(8) ?? a.hex}`).join(' ')}; sides ${sidesOf(s).filter(f => f !== me).map(f => `${f} ${Object.values(s.regions).filter(x => x === f).length}${stance(f)[0]}`).join(' ')}`); }
    if (isOut(me) || s.victory) break;
    go({ kind: 'endTurn' });
    snap();
    if (isOut(me) || s.victory) break;
  }
  run.out = { ...s.out };
  if (s.victory) run.end = s.victory; else if (isOut(me)) run.end = { how: 'lost', turn: s.out![me]! };
  return run;
}

/** The simple script of tests/campaign/story/play.ts, in the same form, as far as it says. */
function playTheOld(who: Who, seed: number, turns: number): Run {
  const r = playOld(who, 'average', seed, turns), me: SideId = who === 'aquilar' ? 'valley' : who;
  return { who, script: 'old', seed, turns, each: r.land.map((l, i) => ({ own: l[me] ?? 0, allied: 0, men: r.men[i]![me] ?? 0, might: 0, coin: 0, income: 0, grain: 0, armies: 0 })), ...(r.end && { end: r.end }), out: r.out, yielded: [], gabriel: r.gabriel, took: 0, lost: 0, battles: [0, 0], stall: [], seatLost: [], ms: r.ms.map(Math.round) };
}

if (process.argv[1]?.endsWith('heirs.ts')) {
  const opt = (k: string, d = ''): string => process.argv.find(a => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d, flag = (k: string): boolean => process.argv.includes(`--${k}`);
  if (process.argv[2] === 'run') {
    const [from, to] = opt('seeds', '1-3').split('-').map(Number) as [number, number | undefined], who = opt('who', HEIRS.join()).split(',') as Who[], out = opt('out'), turns = +opt('turns', '40'), until = Date.now() + 1000 * +opt('seconds', '60'), old = flag('old');
    for (const kv of opt('way').split(',').filter(Boolean)) { const [k, v] = kv.split(':') as [keyof typeof WAY, string]; (WAY as Record<string, unknown>)[k] = v === 'true' ? true : v === 'false' ? false : +v; }
    const done = new Set(out && existsSync(out) ? readFileSync(out, 'utf8').split('\n').filter(Boolean).map(l => { const r = JSON.parse(l) as Run; return `${r.script}|${r.who}|${r.seed}|${r.turns}|${r.start ?? ''}`; }) : []);
    let left = 0;
    for (let seed = from; seed <= (to ?? from); seed++) for (const w of who) {
      if (done.has(`${old ? 'old' : 'new'}|${w}|${seed}|${turns}|${opt('start')}`)) continue;
      if (Date.now() > until) { left++; continue; }
      const t = Date.now(), r = old ? playTheOld(w, seed, turns) : playNew(w, seed, turns, flag('tell') ? console.log : undefined, opt('start'));
      if (out) appendFileSync(out, `${JSON.stringify(r)}\n`);
      const at = (n: number): string => { const x = r.each[Math.min(n, r.each.length - 1)]!; return `${x.own}${x.allied ? `+${x.allied}` : ''}`; };
      console.log(`${w} ${seed}${old ? ' old' : ''}: ${r.end ? `${r.end.how} ${r.end.turn}` : '-'} regions ${[0, 4, 8, 16, 28, 40].map(at).join(' ')} fell ${Object.entries(r.out).map(([f, n]) => `${f} ${n}`).join(' ') || '-'} gabriel ${r.gabriel.map(g => `${g.by} ${g.turn}`).join(' ') || '-'} yielded ${r.yielded.map(y => `${y.by} ${y.turn}/${y.coin}`).join(' ') || '-'} ${((Date.now() - t) / 1000).toFixed(0)}s`);
    }
    console.log(left ? `${left} left: run it again` : 'all done');
  }
  if (process.argv[2] === 'table') {
    const all = opt('in').split(',').flatMap(f => readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l) as Run)), kinds = [...new Set(all.map(r => `${r.who}|${r.script}|${r.turns}|${r.start ?? ''}`))];
    const mean = (ns: number[]): number => ns.reduce((a, b) => a + b, 0) / Math.max(1, ns.length), give = (ns: number[], d = 1): string => { const m = mean(ns), sd = Math.sqrt(mean(ns.map(n => (n - m) ** 2)) * ns.length / Math.max(1, ns.length - 1)); return `${m.toFixed(d)} +-${(1.96 * sd / Math.sqrt(ns.length)).toFixed(d)}`; };
    for (const k of kinds) {
      const rs = all.filter(r => `${r.who}|${r.script}|${r.turns}|${r.start ?? ''}` === k), at = (r: Run, t: number): Snap => r.each[Math.min(t, r.each.length - 1)]!, ends = (how: (h: string) => boolean): number[] => rs.flatMap(r => (r.end && how(r.end.how) ? [r.end.turn] : [])).sort((a, b) => a - b), won = ends(h => h !== 'lost'), lost = ends(h => h === 'lost');
      console.log(`\n${k}: ${rs.length} campaigns, won ${won.length} (${won.join(' ')}), beaten ${lost.length} (${lost.join(' ')})`);
      const at_ = [0, 4, 8, 16, 28, 40, 80].filter(t => t <= rs[0]!.turns);
      console.log(`  at the start and after years ${at_.slice(1).map(t => t / 4).join(', ')}`);
      console.log(`  regions ${at_.map(t => give(rs.map(r => at(r, t).own + at(r, t).allied))).join(' | ')}; best ${Math.max(...rs.flatMap(r => r.each.map(x => x.own + x.allied)))}`);
      for (const f of ['own', 'men', 'might', 'coin', 'income'] as const) console.log(`  ${f} ${at_.map(t => give(rs.map(r => at(r, t)[f]), f === 'own' ? 1 : 0)).join(' | ')}`);
      const first = rs.map(r => r.gabriel[0]), who = [...new Set(first.map(g => g?.by ?? 'nobody'))];
      console.log(`  Gabriel first to ${who.map(w => `${w} ${first.filter(g => (g?.by ?? 'nobody') === w).length} (${first.filter(g => g?.by === w).map(g => g!.turn).sort((a, b) => a - b).join(' ')})`).join(', ')}`);
      console.log(`  fell: ${[...new Set(rs.flatMap(r => Object.keys(r.out)))].map(f => `${f} ${rs.filter(r => r.out[f as SideId] !== undefined).length}`).join(', ')}; lost his seat in ${rs.filter(r => r.seatLost.length).length}; claims bought or given ${rs.reduce((n, r) => n + r.yielded.length, 0)}`);
      const stall = rs.flatMap(r => r.stall.slice(20)), kinds_ = [...new Set(stall)];
      if (stall.length) console.log(`  main army from year 6 on: ${kinds_.map(x => `${x || 'on its way'} ${Math.round((100 * stall.filter(y => y === x).length) / stall.length)}%`).join(', ')}; took ${mean(rs.map(r => r.took)).toFixed(1)}, lost ${mean(rs.map(r => r.lost)).toFixed(1)}`);
      const ms = rs.flatMap(r => r.ms).sort((a, b) => a - b);
      console.log(`  a turn: middle ${ms[ms.length >> 1]} ms, 99 of 100 under ${ms[Math.floor(ms.length * 0.99)]}, longest ${ms.at(-1)}`);
    }
  }
}

// A sea battle (#316). One of the player's waits until he fights it himself or has it settled (#379), one between two others
// is settled at once. Settled, every squadron strikes one of the other side round by round, both sides at the same moment:
// first with the ram, then with the men on deck too. What follows is the same for a battle that was played. A faster and
// weaker fleet slips away before it starts. The seed comes from the campaign's own random numbers, so the same campaign
// has the same battle. Whole numbers only.
import { seasonOf, type CampaignArmy, type CampaignFleet, type CampaignOrder, type CampaignState, type PendingSeaBattle, type SeaBattleReport, type SeaFilm, type SeaSettleOffer, type SeaSide, type SettleLosses, type Ship } from '../shared/campaign';
import type { SeaBattleResult, SeaBattleSetup, ShipOutcome } from '../shared/naval';
import type { Side } from '../shared/battle';
import { men, menOf } from './armies';
import { atSea, fleetById, foesOf, guarded, withFleet, withFleets } from './fleets';
import type { Land } from './land';
import { News } from './news';
import { roll } from './rng';
import { PRIZE_HULL, PRIZE_SHIPS, SEA_BREAK, SEA_LUCK, SEA_ODDS_RUNS, SEA_OWN, SEA_ROUNDS, SEA_SLIP_PERCENT, SEA_STROKE, SQUADRON_SHIPS } from './rules';
import { paceOf, roomOf, shipType, speedOf, worthOf } from './ships';
import { chart, holds, mayEnter } from './water';

type Fleet = Pick<CampaignFleet, 'ships'>;
export interface Clash { readonly fleets: readonly [Fleet['ships'], Fleet['ships']]; readonly winner: Side | -1; readonly rounds: number; readonly film: SeaFilm; /** The squadrons the winner took and keeps, as they are now. */ readonly prizes: readonly Ship[] }

/** How a squadron strikes and holds in a settled battle. */
const crew = (t: string): { readonly speed: number; readonly ram: number; readonly hull: number; readonly marines: number; readonly held: number } => { const { speed, ram, hull, marines } = shipType(t); return { speed, ram, hull, marines, held: marines, ...SEA_OWN[t] }; };

/** The fight alone: who is afloat after it, with what is left of each hull, and the film of it. The film only writes down what the dice did, and never throws one. */
export function clash(a: Fleet, b: Fleet, seed: number): Clash {
  let rng = seed, rounds = 0;
  const next = (n: number): number => { const r = roll(rng); rng = r.rng; return r.value % n; };
  let now: [Fleet['ships'], Fleet['ships']] = [a.ships, b.ships];
  // The men left of each squadron afloat, in a hundred.
  let crews: [number[], number[]] = [a.ships.map(() => 100), b.ships.map(() => 100)];
  const start = [worthOf(a), worthOf(b)], worth = (i: 0 | 1): number => worthOf({ ships: now[i] });
  // For the film: the place each squadron afloat had when the battle began, the hulls after each round, and who was taken.
  let place: [number[], number[]] = [a.ships.map((_, k) => k), b.ships.map((_, k) => k)];
  const hulls: [number[], number[]][] = [[a.ships.map(x => x.hull), b.ships.map(x => x.hull)]], taken: [Side, number][] = [], held: [Side, Ship][] = [];
  /** The sides in `who` strike, all at the same moment. */
  const strike = (who: readonly (0 | 1)[]): void => {
    // In hundredths of a hundredth, or the weak strokes of light boats would come to nothing.
    const hurt = now.map(ships => ships.map(() => ({ ram: 0, men: 0 })));
    for (const i of who) now[i].forEach((x, n) => {
      const many = Math.min(now[i].length, 8) - 1, foes = now[i ? 0 : 1], k = next(foes.length), me = crew(x.t), he = crew(foes[k]!.t), luck = SEA_LUCK[0] + next(SEA_LUCK[1] - SEA_LUCK[0] + 1);
      if (next(10_000) >= SEA_STROKE.lands * 100 + (SEA_STROKE.quick * 100 + SEA_STROKE.swarm * many) * (me.speed - he.speed) + Math.trunc((SEA_STROKE.more * 100 * (now[i].length - foes.length)) / (now[i].length + foes.length))) return;
      const hit = hurt[i ? 0 : 1]![k]!;
      hit.ram += Math.floor((SEA_STROKE.ram * (rounds ? SEA_STROKE.later : 100) * me.ram * (SEA_STROKE.worn * x.hull + (100 - SEA_STROKE.worn) * 100) * luck) / (he.hull * 1_000_000));
      if (rounds) hit.men += Math.floor((SEA_STROKE.board * me.marines * me.marines * me.marines * crews[i][n]! * luck) / (he.held * 10_000));
    });
    const still = now.map((ships, i) => ships.map((x, k) => ({ hull: x.hull - Math.floor((hurt[i]![k]!.ram + 50) / 100), men: crews[i as Side][k]! - Math.floor((hurt[i]![k]!.men + 50) / 100) }))), left = still.map(l => l.map(x => (x.hull > 0 && x.men > 0 ? x.hull : 0))) as [number[], number[]], frame: [number[], number[]] = [a.ships.map(() => 0), b.ships.map(() => 0)];
    for (const i of [0, 1] as const) now[i].forEach((x, k) => {
      const { hull } = still[i]![k]!, n = place[i][k]!;
      frame[i][n] = left[i][k]!;
      // Taken: its men are beaten and its hull still swims, and the other side has somebody left to hold it.
      if (!left[i][k] && hull > 0 && left[i ? 0 : 1].some(y => y > 0)) { taken.push([i, n]); held.push([i, { ...x, hull: Math.min(PRIZE_HULL, hull) }]); }
    });
    hulls.push(frame);
    const after = (i: 0 | 1): Fleet['ships'] => now[i].map((x, k) => ({ ...x, hull: left[i][k]! })).filter(x => x.hull > 0), stay = (i: 0 | 1): number[] => place[i].filter((_, k) => left[i][k]);
    crews = still.map((l, i) => l.filter((_, k) => left[i as Side][k]).map(x => x.men)) as [number[], number[]];
    [now, place] = [[after(0), after(1)], [stay(0), stay(1)]];
  };
  const broken = (i: 0 | 1): boolean => worth(i) * 100 < start[i]! * SEA_BREAK && worth(i) < worth(i ? 0 : 1);
  while (rounds < SEA_ROUNDS && now[0].length && now[1].length && !broken(0) && !broken(1)) { strike([0, 1]); rounds++; }
  const lost = ([0, 1] as const).find(i => (!now[i].length && now[i ? 0 : 1].length > 0) || broken(i)), winner: Side | -1 = lost === undefined ? -1 : lost ? 0 : 1;
  // Whoever runs from faster ships is struck once more. The film shows that as one round more.
  if (lost !== undefined && now[lost].length && speedOf({ ships: now[lost ? 0 : 1] }) > speedOf({ ships: now[lost] })) strike([lost ? 0 : 1]);
  return { fleets: now, winner, rounds, film: { ships: [a.ships.map(x => x.t), b.ships.map(x => x.t)], hulls, taken }, prizes: winner === -1 ? [] : held.flatMap(([i, x]) => (i === winner ? [] : [x])) };
}

/** What a battle came to, settled or played. */
type Ended = Omit<Clash, 'film'> & Pick<SeaBattleReport, 'film' | 'played'>;

/** A battle the player has fought himself, squadron by squadron, or why this cannot be how it ended. The winner holds the water at the end, and with it every ship that could not get away. */
export function readPlayed(sides: readonly [Fleet, Fleet], played: SeaBattleResult): Ended | string {
  const { winner } = played, again = ' The battle still has to be settled.';
  if (![0, 1, -1].includes(winner)) return `A sea battle is won by one side or ends in a draw.${again}`;
  for (const i of [0, 1] as const) {
    const out = played.ships?.[i] ?? [];
    if (out.some(o => !sides[i].ships.some(x => x.id === o.squadron))) return `The result names a squadron that did not fight on that side.${again}`;
    if (sides[i].ships.some(x => out.filter(o => o.squadron === x.id).length !== SQUADRON_SHIPS)) return `The result does not tell of ${SQUADRON_SHIPS} ships for every squadron that fought.${again}`;
    if (out.some(o => !Number.isSafeInteger(o.hull) || o.hull < 0 || o.hull > 100)) return `What is left of a ship has to be a whole number from 0 to 100.${again}`;
  }
  const prizes: Ship[] = [], left = (all: readonly ShipOutcome[]): number => Math.ceil(all.reduce((n, o) => n + o.hull, 0) / SQUADRON_SHIPS);
  const fleets = sides.map((side, i) => side.ships.flatMap((x): Ship[] => {
    const afloat = played.ships[i as Side].filter(o => o.squadron === x.id && o.hull > 0), held = afloat.filter(o => o.taken || o.stuck);
    // After a draw nobody holds the water: only the ships that were taken are lost, to both.
    let own = winner === -1 ? afloat.filter(o => !o.taken) : afloat;
    if (winner === 1 - i) {
      if (held.length * PRIZE_SHIPS[1] >= SQUADRON_SHIPS * PRIZE_SHIPS[0]) { prizes.push({ ...x, hull: Math.min(PRIZE_HULL, left(held)) }); return []; }
      own = afloat.filter(o => !held.includes(o));
    }
    return own.length ? [{ ...x, hull: left(own) }] : [];
  })) as [Ship[], Ship[]];
  return { fleets, winner, rounds: 0, played: true, prizes };
}

/** Of the men aboard as many drown as were on the ships that sank: they are spread evenly over the ships, by the room there is. Every unit loses its share, the guard too. */
export function drown(a: CampaignArmy, room: number, left: number): CampaignArmy | undefined {
  const all = menOf(a), lost = left > 0 ? Math.ceil((all * (room - left)) / room) : all;
  let seen = 0, gone = 0;
  const units = a.units.map(u => { seen += u.men; const by = Math.floor((seen * lost) / all), n = u.men - (by - gone); gone = by; return { ...u, men: n }; }).filter(u => u.men > 0);
  return units.length ? { ...a, units } : undefined;
}

/** The fleets of its faction in the hex of a fleet, itself among them. Attacked, they fight as one (#319), and the one worth most leads and is named. */
export const beside = (s: CampaignState, f: CampaignFleet): CampaignFleet[] => s.fleets!.filter(x => x.faction === f.faction && x.hex === f.hex).sort((a, b) => worthOf(b) - worthOf(a) || a.id - b.id);
/** Several fleets as one, in the order they would have if they had joined. */
export const asOne = (all: readonly CampaignFleet[]): Fleet => (all.length === 1 ? all[0]! : { ships: all.flatMap(f => f.ships).sort((a, b) => a.id - b.id) });

/** Beaten fleets run together to the nearest harbor of their own with no enemy fleet before it. With nowhere to go they stay in the harbor they are in, or are lost. */
function away(l: Land, s: CampaignState, all: readonly CampaignFleet[]): CampaignFleet[] | null {
  const { faction, hex } = all[0]!, w = l.water, shut = new Set(foesOf(s, faction).flatMap(x => guarded(l, s, x))), camps = new Set(foesOf(s, faction).map(x => x.hex)), who = { faction, speed: paceOf(asOne(all)), season: seasonOf(s.turn) }, own = w.ports.filter(p => holds(s, p) === faction);
  const { cost } = chart(w, hex, who, h => !camps.has(h) && mayEnter(w, s, faction, h)), far = (h: string): number => cost.get(h) ?? Infinity;
  const to = own.filter(p => !shut.has(p.hex) && far(p.hex) < Infinity).sort((a, b) => far(a.hex) - far(b.hex) || (a.id < b.id ? -1 : 1))[0]?.hex ?? own.find(p => p.hex === hex)?.hex;
  return to ? all.map(({ goal: _, ...f }) => ({ ...f, hex: to, left: 0, ...(f.army && { army: { ...f.army, left: 0 } }) })) : null;
}

const ships = (n: number): string => (n === 1 ? '1 squadron' : `${n} squadrons`);
const names = (all: readonly CampaignFleet[]): string => all.map(f => `the ${f.name}`).join(', ').replace(/, ([^,]*)$/, ' and $1');
const upper = (x: string): string => x.charAt(0).toUpperCase() + x.slice(1);

/** Whether the fleets in a hex get away from one that attacks them: together they are faster and weaker, and not caught in a harbor of their own. */
export function slips(l: Land, s: CampaignState, a: CampaignFleet, all: readonly CampaignFleet[]): boolean {
  const p = l.water.portAt.get(all[0]!.hex), d = asOne(all);
  return speedOf(d) > speedOf(a) && worthOf(d) * 100 < worthOf(a) * SEA_SLIP_PERCENT && !(p && holds(s, p) === all[0]!.faction);
}

/** The state with these fleets as they are now. */
const swap = (s: CampaignState, now: readonly CampaignFleet[]): CampaignState => withFleets(s, s.fleets!.map(f => now.find(x => x.id === f.id) ?? f));

/** One fleet attacks another from the hex it is in, and with it all of its faction that lie in the same hex. Both have to be in the state. The attacker sails no farther this turn, also when the others slip away. A battle of the player's waits for him (#379): the state then says who fights, and nothing else happens. */
export function fightAtSea(l: Land, s: CampaignState, attacker: number, defender: number, news: News): CampaignState {
  const one = fleetById(s, attacker)!, others = beside(s, fleetById(s, defender)!), lead = others[0]!, gone = slips(l, s, one, others) ? away(l, s, others) : null;
  if (gone) {
    const tired = withFleet(s, attacker, { left: 0, ...(one.army && { army: { ...one.army, left: 0 } }) }), mine = lead.faction === s.player, many = others.length > 1, at = gone[0]!.hex;
    [attacker, ...others.map(f => f.id)].forEach(id => news.met.add(id));
    news.add({ kind: 'sailed', hex: mine ? at : lead.hex, fleet: mine ? lead.id : attacker, text: `${upper(names(others))} ${many ? 'are' : 'is'} too fast for the ${one.name} and ${many ? 'slip' : 'slips'} away${mine ? `. ${many ? 'They lie' : 'It lies'} ${news.at(at)}` : ' to a harbor'}.` });
    return swap(tired, gone);
  }
  const r = roll(s.rng), b: PendingSeaBattle = { attacker, defenders: others.map(f => f.id), hex: lead.hex, seed: r.value }, met = { ...s, rng: r.rng };
  if (one.faction !== s.player && lead.faction !== s.player) return follow(l, met, b, clash(one, asOne(others), b.seed), news);
  [attacker, ...b.defenders].forEach(id => news.met.add(id));
  return { ...met, seaBattle: b };
}

/** Who fights in the pending sea battle, the attacker first. */
function atOdds(s: CampaignState, b: PendingSeaBattle): readonly [readonly CampaignFleet[], readonly CampaignFleet[]] { return [[fleetById(s, b.attacker)!], b.defenders.map(id => fleetById(s, id)!)]; }

/** The order `seaBattle`: the pending battle ends, by the dice of its seed or as he has played it. Or why not. */
export function endSeaBattle(l: Land, s: CampaignState, o: Extract<CampaignOrder, { kind: 'seaBattle' }>, news: News): CampaignState | string {
  const { seaBattle: b, ...rest } = s;
  if (!b) return 'No sea battle is waiting.';
  const sides = atOdds(s, b).map(asOne) as [Fleet, Fleet], ended = o.played ? readPlayed(sides, o.played) : clash(...sides, b.seed);
  return typeof ended === 'string' ? ended : follow(l, rest, b, ended, news);
}

/** All that comes of a sea battle: what is left of the fleets and the men aboard, what the winner keeps, where the beaten run, and the news of it. */
function follow(l: Land, s: CampaignState, b: PendingSeaBattle, ended: Ended, news: News): CampaignState {
  const { attacker, hex } = b, before = atOdds(s, b), others = before[1], { fleets, winner, rounds, film, played, prizes } = ended;
  const after = before.map((all, i) => all.map((f): CampaignFleet => { const { army, goal: _, ...rest } = f, left = f.ships.flatMap(x => fleets[i]!.find(y => y.id === x.id) ?? []), saved = army && drown(army, roomOf(f), roomOf({ ships: left })); return { ...rest, ships: left, ...(saved && { army: saved }) }; }));
  const aboard = (all: readonly CampaignFleet[]): number => all.reduce((n, f) => n + (f.army ? menOf(f.army) : 0), 0);
  const sides = before.map((all, i): SeaSide => { const f = all[0]!, n = asOne(all).ships.length; return { fleet: f.id, ...(all.length > 1 && { fleets: all.map(x => x.id) }), faction: f.faction, name: f.name, ships: n, sunk: n - fleets[i]!.length, ...(i === winner && prizes.length > 0 && { prizes: prizes.length }), aboard: aboard(all), drowned: aboard(all) - aboard(after[i]!) }; }) as [SeaSide, SeaSide];
  // What the winner took sails with the first of his fleets that is still there. If he has only the ships he took, they are the fleet that led.
  if (prizes.length) { const k = Math.max(0, after[winner as Side]!.findIndex(f => f.ships.length > 0)), f = after[winner as Side]![k]!; after[winner as Side]![k] = { ...f, ships: [...f.ships, ...prizes].sort((x, y) => x.id - y.id) }; }
  let state = swap(s, after.flat());
  const back = fleetById(state, attacker);
  if (back) state = withFleet(state, attacker, { left: 0, ...(back.army && { army: { ...back.army, left: 0 } }) });
  const mine = sides.findIndex(x => x.faction === s.player);
  if (mine >= 0 && winner !== -1) state = winner === mine ? { ...state, won: state.won + 1 } : { ...state, lost: state.lost + 1 };

  const [a, d] = sides, toll = (x: SeaSide): string => `The ${x.name} loses ${x.sunk ? `${ships(x.sunk)} of ${x.ships}` : 'no squadron'}${x.drowned ? `, and ${men(x.drowned)} aboard drown` : ''}.`;
  const kept = prizes.length ? ` The ${sides[winner as Side].name} keeps ${ships(prizes.length)} it has taken.` : '';
  const how = winner === 0 ? `The ${a.name} beats the ${d.name}` : winner === 1 ? `The ${d.name} beats off the ${a.name}` : `The ${a.name} and the ${d.name} fight to a draw`, sea: SeaBattleReport = { hex, seed: b.seed, rounds, ...(played && { played }), sides, winner, ...(film && { film }) };
  const helped = others.length > 1 ? ` ${upper(names(others.slice(1)))} ${others.length > 2 ? 'fight' : 'fights'} beside the ${d.name}.` : '';
  before.flat().forEach(f => news.met.add(f.id));
  news.add({ kind: 'seaBattle', hex, fleet: attacker, sea, text: `${how} ${atSea(l, news, hex)}.${helped} ${toll(a)} ${toll(d)}${kept}` });

  const beaten = winner === -1 ? [] : before[winner ? 0 : 1].flatMap(f => fleetById(state, f.id) ?? []);
  if (beaten.length) {
    const ran = away(l, state, beaten);
    state = ran ? swap(state, ran) : withFleets(state, state.fleets!.filter(f => !beaten.some(x => x.id === f.id)));
    for (const f of beaten) if (f.faction === s.player) news.add({ kind: 'sailed', hex: ran?.[0]!.hex ?? f.hex, fleet: f.id, text: ran ? `The ${f.name} runs to ${l.water.portAt.get(ran[0]!.hex)?.name ?? 'its own shore'} and lies in harbor there.` : `The ${f.name} has no harbor to run to and is lost with all aboard.` });
  }
  return state;
}

// ---- What a screen asks about the pending battle ----

/** The pending sea battle as the naval battle wants it. */
export function setup(l: Land, s: CampaignState): SeaBattleSetup | null {
  const b = s.seaBattle;
  if (!b) return null;
  const sides = atOdds(s, b), force = (all: readonly CampaignFleet[]): SeaBattleSetup['sides'][0] => ({ faction: all[0]!.faction, name: all[0]!.name, squadrons: asOne(all).ships.map(({ id, t, name, hull }) => ({ id, t, name, hull, ships: SQUADRON_SHIPS })) });
  return { seed: b.seed, sides: [force(sides[0]), force(sides[1])], player: sides[0][0]!.faction === s.player ? 0 : 1, where: atSea(l, new News(l, s), b.hex) };
}

/** Whole tens that add up to a hundred, for how often each side won and how often nobody did. A side that won at all has at least 10, and 100 only if it won every time. */
export function tens(wins: readonly [number, number], draws: number): [number, number] {
  const all = [...wins, draws], runs = all.reduce((a, b) => a + b, 0), out = all.map(n => Math.floor((10 * n) / runs)), rest = all.map((n, i) => 10 * n - out[i]! * runs);
  for (let left = 10 - out.reduce((a, b) => a + b, 0); left > 0; left--) { const i = rest.indexOf(Math.max(...rest)); out[i]!++; rest[i] = -1; }
  for (const i of [0, 1] as const) if (wins[i] && !out[i]) { out[i] = 1; out[out.indexOf(Math.max(...out))]!--; }
  for (const i of [0, 1] as const) if (out[i] === 10 && wins[i] < runs) out[i] = 9;
  return [out[0]! * 10, out[1]! * 10];
}

/** What settling the pending sea battle brings, read off many battles between the same fleets. Their seeds come from its own, so asking changes nothing, and the one it will be is among them. */
export function seaSettling(s: CampaignState): SeaSettleOffer | null {
  const b = s.seaBattle;
  if (!b) return null;
  const sides = atOdds(s, b).map(asOne) as [Fleet, Fleet], wins: [number, number] = [0, 0], lost: [[number, number][], [number, number][]] = [[], []];
  for (let i = 0, seed = b.seed, rng = b.seed; i < SEA_ODDS_RUNS; i++) {
    const { winner, fleets } = clash(...sides, seed);
    if (winner !== -1) { wins[winner]++; lost[winner].push([sides[0].ships.length - fleets[0].length, sides[1].ships.length - fleets[1].length]); }
    const r = roll(rng);
    seed = r.value; rng = r.rng;
  }
  const span = (w: Side): SettleLosses | null => (wins[w] ? ([0, 1].map(i => { const n = lost[w].map(x => x[i]!); return { least: Math.min(...n), most: Math.max(...n) }; }) as unknown as SettleLosses) : null);
  return { odds: tens(wins, SEA_ODDS_RUNS - wins[0] - wins[1]), byWinner: [span(0), span(1)], order: { kind: 'seaBattle' } };
}

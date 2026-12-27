// A sea battle (#316): settled at once, with nothing to look at (Eric, Dec 11). Round by round every squadron strikes
// one of the other side, both sides at the same moment: first with the ram, then with the men on deck too. A faster and
// weaker fleet slips away before it starts. The seed comes from the campaign's own random numbers, so the same campaign
// has the same battle. Whole numbers only.
import { seasonOf, type CampaignArmy, type CampaignFleet, type CampaignState, type SeaBattleReport, type SeaFilm, type SeaSide, type Ship } from '../shared/campaign';
import type { Side } from '../shared/battle';
import { men, menOf } from './armies';
import { atSea, fleetById, foesOf, guarded, withFleet, withFleets } from './fleets';
import type { Land } from './land';
import type { News } from './news';
import { roll } from './rng';
import { PRIZE_HULL, SEA_BREAK, SEA_LUCK, SEA_ROUNDS, SEA_SLIP_PERCENT, SEA_STROKE } from './rules';
import { paceOf, roomOf, shipType, speedOf, worthOf } from './ships';
import { chart, holds, mayEnter } from './water';

type Fleet = Pick<CampaignFleet, 'ships'>;
export interface Clash { readonly fleets: readonly [Fleet['ships'], Fleet['ships']]; readonly winner: Side | -1; readonly rounds: number; readonly film: SeaFilm; /** The squadrons the winner took and keeps, as they are now. */ readonly prizes: readonly Ship[] }

/** The fight alone: who is afloat after it, with what is left of each hull, and the film of it. The film only writes down what the dice did, and never throws one. */
export function clash(a: Fleet, b: Fleet, seed: number): Clash {
  let rng = seed, rounds = 0;
  const next = (n: number): number => { const r = roll(rng); rng = r.rng; return r.value % n; };
  let now: [Fleet['ships'], Fleet['ships']] = [a.ships, b.ships];
  const start = [worthOf(a), worthOf(b)], worth = (i: 0 | 1): number => worthOf({ ships: now[i] });
  // For the film: the place each squadron afloat had when the battle began, the hulls after each round, and who was taken.
  let place: [number[], number[]] = [a.ships.map((_, k) => k), b.ships.map((_, k) => k)];
  const hulls: [number[], number[]][] = [[a.ships.map(x => x.hull), b.ships.map(x => x.hull)]], taken: [Side, number][] = [], held: [Side, Ship][] = [];
  /** The sides in `who` strike, all at the same moment. */
  const strike = (who: readonly (0 | 1)[]): void => {
    const hurt = now.map(ships => ships.map(() => ({ ram: 0, men: 0, by: [] as number[] })));
    for (const i of who) now[i].forEach((x, n) => {
      const foes = now[i ? 0 : 1], k = next(foes.length), me = shipType(x.t), he = shipType(foes[k]!.t), luck = SEA_LUCK[0] + next(SEA_LUCK[1] - SEA_LUCK[0] + 1);
      if (next(100) >= SEA_STROKE.lands + SEA_STROKE.quick * (me.speed - he.speed)) return;
      const hit = hurt[i ? 0 : 1]![k]!, men = rounds ? Math.floor((SEA_STROKE.board * me.marines * x.hull * luck) / (he.marines * 10_000)) : 0;
      hit.ram += Math.floor((SEA_STROKE.ram * (rounds ? SEA_STROKE.later : 100) * me.ram * x.hull * luck) / (he.hull * 1_000_000));
      if (men) { hit.men += men; hit.by.push(n); }
    });
    const left = now.map((ships, i) => ships.map((x, k) => Math.max(0, x.hull - hurt[i]![k]!.ram - hurt[i]![k]!.men))) as [number[], number[]], frame: [number[], number[]] = [a.ships.map(() => 0), b.ships.map(() => 0)];
    for (const i of [0, 1] as const) now[i].forEach((x, k) => {
      const { ram, by } = hurt[i]![k]!, n = place[i][k]!;
      frame[i][n] = left[i][k]!;
      // Taken: the rams alone would have left it afloat in this round, and some of those who boarded it live to hold it.
      if (!left[i][k] && x.hull > ram && by.some(y => left[i ? 0 : 1][y]! > 0)) { taken.push([i, n]); held.push([i, { ...x, hull: Math.min(PRIZE_HULL, x.hull - ram) }]); }
    });
    hulls.push(frame);
    const after = (i: 0 | 1): Fleet['ships'] => now[i].map((x, k) => ({ ...x, hull: left[i][k]! })).filter(x => x.hull > 0), stay = (i: 0 | 1): number[] => place[i].filter((_, k) => left[i][k]);
    [now, place] = [[after(0), after(1)], [stay(0), stay(1)]];
  };
  const broken = (i: 0 | 1): boolean => worth(i) * 100 < start[i]! * SEA_BREAK && worth(i) < worth(i ? 0 : 1);
  while (rounds < SEA_ROUNDS && now[0].length && now[1].length && !broken(0) && !broken(1)) { strike([0, 1]); rounds++; }
  const lost = ([0, 1] as const).find(i => (!now[i].length && now[i ? 0 : 1].length > 0) || broken(i)), winner: Side | -1 = lost === undefined ? -1 : lost ? 0 : 1;
  // Whoever runs from faster ships is struck once more. The film shows that as one round more.
  if (lost !== undefined && now[lost].length && speedOf({ ships: now[lost ? 0 : 1] }) > speedOf({ ships: now[lost] })) strike([lost ? 0 : 1]);
  return { fleets: now, winner, rounds, film: { ships: [a.ships.map(x => x.t), b.ships.map(x => x.t)], hulls, taken }, prizes: winner === -1 ? [] : held.flatMap(([i, x]) => (i === winner ? [] : [x])) };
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

/** One fleet attacks another from the hex it is in, and with it all of its faction that lie in the same hex. Both have to be in the state. The attacker sails no farther this turn, also when the others slip away. */
export function fightAtSea(l: Land, s: CampaignState, attacker: number, defender: number, news: News): CampaignState {
  const one = fleetById(s, attacker)!, others = beside(s, fleetById(s, defender)!), lead = others[0]!, gone = slips(l, s, one, others) ? away(l, s, others) : null, swap = (state: CampaignState, now: readonly CampaignFleet[]): CampaignState => withFleets(state, state.fleets!.map(f => now.find(x => x.id === f.id) ?? f));
  if (gone) {
    const tired = withFleet(s, attacker, { left: 0, ...(one.army && { army: { ...one.army, left: 0 } }) }), mine = lead.faction === s.player, many = others.length > 1, at = gone[0]!.hex;
    [attacker, ...others.map(f => f.id)].forEach(id => news.met.add(id));
    news.add({ kind: 'sailed', hex: mine ? at : lead.hex, fleet: mine ? lead.id : attacker, text: `${upper(names(others))} ${many ? 'are' : 'is'} too fast for the ${one.name} and ${many ? 'slip' : 'slips'} away${mine ? `. ${many ? 'They lie' : 'It lies'} ${news.at(at)}` : ' to a harbor'}.` });
    return swap(tired, gone);
  }
  const r = roll(s.rng), before = [[one], others] as const, { fleets, winner, rounds, film, prizes } = clash(one, asOne(others), r.value), hex = lead.hex;
  const after = before.map((all, i) => all.map((f): CampaignFleet => { const { army, goal: _, ...rest } = f, left = f.ships.flatMap(x => fleets[i]!.find(y => y.id === x.id) ?? []), saved = army && drown(army, roomOf(f), roomOf({ ships: left })); return { ...rest, ships: left, ...(saved && { army: saved }) }; }));
  const aboard = (all: readonly CampaignFleet[]): number => all.reduce((n, f) => n + (f.army ? menOf(f.army) : 0), 0);
  const sides = before.map((all, i): SeaSide => { const f = all[0]!, n = asOne(all).ships.length; return { fleet: f.id, ...(all.length > 1 && { fleets: all.map(x => x.id) }), faction: f.faction, name: f.name, ships: n, sunk: n - fleets[i]!.length, ...(i === winner && prizes.length > 0 && { prizes: prizes.length }), aboard: aboard(all), drowned: aboard(all) - aboard(after[i]!) }; }) as [SeaSide, SeaSide];
  // What the winner took sails with the first of his fleets that is still there.
  if (prizes.length) { const k = after[winner as Side]!.findIndex(f => f.ships.length > 0), f = after[winner as Side]![k]!; after[winner as Side]![k] = { ...f, ships: [...f.ships, ...prizes].sort((x, y) => x.id - y.id) }; }
  let state = swap({ ...s, rng: r.rng }, after.flat());
  const back = fleetById(state, attacker);
  if (back) state = withFleet(state, attacker, { left: 0, ...(back.army && { army: { ...back.army, left: 0 } }) });
  const mine = sides.findIndex(x => x.faction === s.player);
  if (mine >= 0 && winner !== -1) state = winner === mine ? { ...state, won: state.won + 1 } : { ...state, lost: state.lost + 1 };

  const [a, d] = sides, toll = (x: SeaSide): string => `The ${x.name} loses ${x.sunk ? `${ships(x.sunk)} of ${x.ships}` : 'no squadron'}${x.drowned ? `, and ${men(x.drowned)} aboard drown` : ''}.`;
  const kept = prizes.length ? ` The ${sides[winner as Side].name} keeps ${ships(prizes.length)} it has taken.` : '';
  const how = winner === 0 ? `The ${a.name} beats the ${d.name}` : winner === 1 ? `The ${d.name} beats off the ${a.name}` : `The ${a.name} and the ${d.name} fight to a draw`, sea: SeaBattleReport = { hex, seed: r.value, rounds, sides, winner, film };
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

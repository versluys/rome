// A sea battle (#316): settled at once, with nothing to look at (Eric, Dec 11). Round by round every squadron strikes
// one of the other side, both sides at the same moment: first with the ram, then with the men on deck too. A faster and
// weaker fleet slips away before it starts. The seed comes from the campaign's own random numbers, so the same campaign
// has the same battle. Whole numbers only.
import { seasonOf, type CampaignArmy, type CampaignFleet, type CampaignState, type SeaBattleReport, type SeaSide } from '../shared/campaign';
import type { Side } from '../shared/battle';
import { men, menOf } from './armies';
import { atSea, fleetById, foesOf, guarded, withFleet, withFleets } from './fleets';
import type { Land } from './land';
import type { News } from './news';
import { roll } from './rng';
import { SEA_BREAK, SEA_LUCK, SEA_ROUNDS, SEA_SLIP_PERCENT, SEA_STROKE } from './rules';
import { paceOf, roomOf, shipType, speedOf, worthOf } from './ships';
import { chart, holds, mayEnter } from './water';

type Fleet = Pick<CampaignFleet, 'ships'>;
export interface Clash { readonly fleets: readonly [Fleet['ships'], Fleet['ships']]; readonly winner: Side | -1; readonly rounds: number }

/** The fight alone: who is afloat after it, with what is left of each hull. */
export function clash(a: Fleet, b: Fleet, seed: number): Clash {
  let rng = seed, rounds = 0;
  const next = (n: number): number => { const r = roll(rng); rng = r.rng; return r.value % n; };
  let now: [Fleet['ships'], Fleet['ships']] = [a.ships, b.ships];
  const start = [worthOf(a), worthOf(b)], worth = (i: 0 | 1): number => worthOf({ ships: now[i] });
  /** The sides in `who` strike, all at the same moment. */
  const strike = (who: readonly (0 | 1)[]): void => {
    const hurt = now.map(ships => ships.map(() => 0));
    for (const i of who) for (const x of now[i]) {
      const foes = now[i ? 0 : 1], k = next(foes.length), me = shipType(x.t), he = shipType(foes[k]!.t), luck = SEA_LUCK[0] + next(SEA_LUCK[1] - SEA_LUCK[0] + 1);
      if (next(100) >= SEA_STROKE.lands + SEA_STROKE.quick * (me.speed - he.speed)) continue;
      hurt[i ? 0 : 1]![k]! += Math.floor((SEA_STROKE.ram * (rounds ? SEA_STROKE.later : 100) * me.ram * x.hull * luck) / (he.hull * 1_000_000)) + (rounds ? Math.floor((SEA_STROKE.board * me.marines * x.hull * luck) / (he.marines * 10_000)) : 0);
    }
    const after = (i: 0 | 1): Fleet['ships'] => now[i].map((x, k) => ({ ...x, hull: x.hull - hurt[i]![k]! })).filter(x => x.hull > 0);
    now = [after(0), after(1)];
  };
  const broken = (i: 0 | 1): boolean => worth(i) * 100 < start[i]! * SEA_BREAK && worth(i) < worth(i ? 0 : 1);
  while (rounds < SEA_ROUNDS && now[0].length && now[1].length && !broken(0) && !broken(1)) { strike([0, 1]); rounds++; }
  const lost = ([0, 1] as const).find(i => (!now[i].length && now[i ? 0 : 1].length > 0) || broken(i));
  if (lost === undefined) return { fleets: now, winner: -1, rounds };
  const winner: Side = lost ? 0 : 1;
  // Whoever runs from faster ships is struck once more.
  if (now[lost].length && speedOf({ ships: now[winner] }) > speedOf({ ships: now[lost] })) strike([winner]);
  return { fleets: now, winner, rounds };
}

/** Of the men aboard as many drown as were on the ships that sank: they are spread evenly over the ships, by the room there is. Every unit loses its share, the guard too. */
export function drown(a: CampaignArmy, room: number, left: number): CampaignArmy | undefined {
  const all = menOf(a), lost = left > 0 ? Math.ceil((all * (room - left)) / room) : all;
  let seen = 0, gone = 0;
  const units = a.units.map(u => { seen += u.men; const by = Math.floor((seen * lost) / all), n = u.men - (by - gone); gone = by; return { ...u, men: n }; }).filter(u => u.men > 0);
  return units.length ? { ...a, units } : undefined;
}

/** A beaten fleet runs to the nearest harbor of its own with no enemy fleet before it. With nowhere to go it stays in the harbor it is in, or is lost. */
function away(l: Land, s: CampaignState, f: CampaignFleet): CampaignFleet | null {
  const w = l.water, shut = new Set(foesOf(s, f.faction).flatMap(x => guarded(l, s, x))), camps = new Set(foesOf(s, f.faction).map(x => x.hex)), who = { faction: f.faction, speed: paceOf(f), season: seasonOf(s.turn) }, own = w.ports.filter(p => holds(s, p) === f.faction);
  const { cost } = chart(w, f.hex, who, h => !camps.has(h) && mayEnter(w, s, f.faction, h)), far = (h: string): number => cost.get(h) ?? Infinity;
  const to = own.filter(p => !shut.has(p.hex) && far(p.hex) < Infinity).sort((a, b) => far(a.hex) - far(b.hex) || (a.id < b.id ? -1 : 1))[0]?.hex ?? own.find(p => p.hex === f.hex)?.hex;
  if (!to) return null;
  const { goal: _, ...rest } = f;
  return { ...rest, hex: to, left: 0, ...(f.army && { army: { ...f.army, left: 0 } }) };
}

const ships = (n: number): string => (n === 1 ? '1 squadron' : `${n} squadrons`);

/** Whether a fleet gets away from one that attacks it: it is faster and weaker, and not caught in a harbor of its own. */
export function slips(l: Land, s: CampaignState, a: CampaignFleet, d: CampaignFleet): boolean {
  const p = l.water.portAt.get(d.hex);
  return speedOf(d) > speedOf(a) && worthOf(d) * 100 < worthOf(a) * SEA_SLIP_PERCENT && !(p && holds(s, p) === d.faction);
}

/** One fleet attacks another from the hex it is in. Both have to be in the state. The attacker sails no farther this turn, also when the other slips away. */
export function fightAtSea(l: Land, s: CampaignState, attacker: number, defender: number, news: News): CampaignState {
  const [one, other] = [fleetById(s, attacker)!, fleetById(s, defender)!], gone = slips(l, s, one, other) ? away(l, s, other) : null;
  if (gone) {
    const tired = withFleet(s, attacker, { left: 0, ...(one.army && { army: { ...one.army, left: 0 } }) }), mine = other.faction === s.player;
    news.met.add(attacker).add(defender);
    news.add({ kind: 'sailed', hex: mine ? gone.hex : other.hex, fleet: mine ? defender : attacker, text: `The ${other.name} is too fast for the ${one.name} and slips away${mine ? `. It lies ${news.at(gone.hex)}` : ' to a harbor'}.` });
    return withFleets(tired, tired.fleets!.map(f => (f.id === defender ? gone : f)));
  }
  const r = roll(s.rng), before = [fleetById(s, attacker)!, fleetById(s, defender)!] as const, { fleets, winner, rounds } = clash(before[0], before[1], r.value), hex = before[1].hex;
  const after = before.map((f, i): CampaignFleet => { const { army, goal: _, ...rest } = f, room = roomOf(f), saved = army && drown(army, room, roomOf({ ships: fleets[i]! })); return { ...rest, ships: fleets[i]!, ...(saved && { army: saved }) }; });
  const sides = before.map((f, i): SeaSide => { const men0 = f.army ? menOf(f.army) : 0, men1 = after[i]!.army ? menOf(after[i]!.army!) : 0; return { fleet: f.id, faction: f.faction, name: f.name, ships: f.ships.length, sunk: f.ships.length - fleets[i]!.length, aboard: men0, drowned: men0 - men1 }; }) as [SeaSide, SeaSide];
  let state: CampaignState = withFleets({ ...s, rng: r.rng }, (s.fleets ?? []).map(f => after.find(x => x.id === f.id) ?? f));
  if (fleetById(state, attacker)) state = withFleet(state, attacker, { left: 0, ...(after[0]!.army && { army: { ...after[0]!.army, left: 0 } }) });
  const mine = before.findIndex(f => f.faction === s.player);
  if (mine >= 0 && winner !== -1) state = winner === mine ? { ...state, won: state.won + 1 } : { ...state, lost: state.lost + 1 };

  const [a, d] = sides, toll = (x: SeaSide): string => `The ${x.name} loses ${x.sunk ? `${ships(x.sunk)} of ${x.ships}` : 'no squadron'}${x.drowned ? `, and ${men(x.drowned)} aboard drown` : ''}.`;
  const how = winner === 0 ? `The ${a.name} beats the ${d.name}` : winner === 1 ? `The ${d.name} beats off the ${a.name}` : `The ${a.name} and the ${d.name} fight to a draw`, sea: SeaBattleReport = { hex, seed: r.value, rounds, sides, winner };
  before.forEach(f => news.met.add(f.id));
  news.add({ kind: 'seaBattle', hex, fleet: attacker, sea, text: `${how} ${atSea(l, news, hex)}. ${toll(a)} ${toll(d)}` });

  const beaten = winner === -1 ? undefined : fleetById(state, winner ? attacker : defender);
  if (beaten) {
    const ran = away(l, state, beaten);
    state = withFleets(state, state.fleets!.flatMap(f => (f.id === beaten.id ? ran ?? [] : [f])));
    if (beaten.faction === s.player) news.add({ kind: 'sailed', hex: ran?.hex ?? beaten.hex, fleet: beaten.id, text: ran ? `The ${beaten.name} runs to ${l.water.portAt.get(ran.hex)?.name ?? 'its own shore'} and lies in harbor there.` : `The ${beaten.name} has no harbor to run to and is lost with all aboard.` });
  }
  return state;
}

// Winter at sea (#316; Eric, Dec 24: "winter is more dangerous on the ocean"). The longer a fleet is out on open or
// coastal water in winter, the likelier a storm. In a harbor, in sheltered water and on a river it is safe.
import { seasonOf, type CampaignFleet, type CampaignState } from '../shared/campaign';
import type { Season } from '../shared/hexmap';
import { atSea, fleetById, withFleet, withFleets } from './fleets';
import type { Land } from './land';
import type { News } from './news';
import { roll } from './rng';
import { STORM } from './rules';
import { drown } from './seabattle';
import { roomOf, shipType } from './ships';
import { men, menOf } from './armies';

/** Water that storms come to, where no harbor is in the hex. */
export const atMercy = (l: Land, hex: string): boolean => { const k = l.water.kinds.get(hex); return k === 'open' || k === 'coastal'; };
/** Whether a storm can strike a fleet in this hex. Any harbor gives shelter, whoever holds it. */
export const exposed = (l: Land, hex: string): boolean => atMercy(l, hex) && !l.water.portAt.has(hex);
/** The part of a way that is out at sea, in hundredths of a point. `costs` is what the way has cost up to each hex. */
export const outside = (l: Land, hexes: readonly string[], costs: readonly number[]): number => hexes.reduce((n, h, i) => n + (i && exposed(l, h) ? costs[i]! - costs[i - 1]! : 0), 0);
/** The chance of a storm for so many hundredths of a point out at sea, out of 100 times a full turn. Never rounded, or a voyage in many short orders would be safe. */
const danger = (l: Land, season: Season, points: number): number => (season === 'winter' ? STORM.percent * Math.min(points, l.full) : 0);
/** The same in a hundred, for the player to read. A small danger is 1 and never 0. */
export const stormOdds = (l: Land, season: Season, points: number): number => { const d = danger(l, season, points); return d ? Math.max(1, Math.floor(d / l.full)) : 0; };

/** What a storm takes off a squadron, in a hundred of its hull, by a throw of the dice. */
const damage = (die: number, hull: number): number => Math.floor(((STORM.least + (die % (STORM.most - STORM.least + 1))) * 8) / (hull + 3));

/** The dice for a fleet that was out for so long. `weather` holds what was thrown for each hex, so fleets that lie in the same one have the same storm or none. Every squadron is damaged, the light ones most. One without hull left sinks, and its share of the men aboard drowns. */
export function brave(l: Land, s: CampaignState, id: number, points: number, news: News, weather?: Map<string, number>): CampaignState {
  const f = fleetById(s, id)!, odds = danger(l, seasonOf(s.turn), points);
  if (!odds) return s;
  let rng = s.rng;
  const die = (n: number): number => { const r = roll(rng); rng = r.rng; return r.value % n; };
  const sky = weather?.get(f.hex) ?? die(100 * l.full);
  weather?.set(f.hex, sky);
  if (sky >= odds) return { ...s, rng };
  const ships = f.ships.map(x => ({ ...x, hull: x.hull - damage(die(STORM.most - STORM.least + 1), shipType(x.t).hull) })).filter(x => x.hull > 0);
  const army = f.army && drown(f.army, roomOf(f), roomOf({ ships })), sunk = f.ships.length - ships.length, drowned = f.army ? menOf(f.army) - (army ? menOf(army) : 0) : 0;
  if (f.faction === s.player) {
    const toll = `${men(drowned)} aboard drown`, where = atSea(l, news, f.hex);
    news.add({ kind: 'ships', hex: f.hex, fleet: id, text: !ships.length ? `The ${f.name} is lost in a winter storm ${where}${drowned ? `, and ${toll}` : ''}.`
      : `A winter storm strikes the ${f.name} ${where}. ${sunk ? `It loses ${sunk} of ${f.ships.length} squadrons${drowned ? `, and ${toll}` : ''}. The others are damaged.` : 'Its ships are damaged, and none is lost.'}` });
  }
  const next = { ...s, rng };
  return ships.length ? withFleet(next, id, { ships, ...(f.army && { army: army ?? null }) }) : withFleets(next, next.fleets!.filter(x => x.id !== id));
}

/** The same dice for a trade ship that was out for so long (cargo.ts). It is one ship with a whole hull: it sinks, or it sails on. */
export function founders(l: Land, s: CampaignState, points: number, hull: number): { readonly s: CampaignState; readonly sinks: boolean } {
  const odds = danger(l, seasonOf(s.turn), points);
  if (!odds) return { s, sinks: false };
  const sky = roll(s.rng), next = { ...s, rng: sky.rng };
  if (sky.value % (100 * l.full) >= odds) return { s: next, sinks: false };
  const hit = roll(sky.rng);
  return { s: { ...s, rng: hit.rng }, sinks: damage(hit.value, hull) >= 100 };
}

/** At the end of a winter turn: whoever still lies out at sea has spent the rest of the season there. */
export function lieOut(l: Land, start: CampaignState, news: News): CampaignState {
  let s = start;
  const weather = new Map<string, number>();
  for (const { id, hex, left } of start.fleets ?? []) if (exposed(l, hex)) s = brave(l, s, id, left, news, weather);
  return s;
}

/** What `SeaApi.storm` answers. */
export function stormHere(l: Land, s: CampaignState, id: number): number {
  const f = fleetById(s, id);
  return f?.faction === s.player && exposed(l, f.hex) ? stormOdds(l, seasonOf(s.turn), f.left) : 0;
}
type Way = { readonly hexes: readonly string[]; readonly costs: readonly number[] };
/** What each turn of a voyage that starts now spends out at sea, in hundredths of a point, lying there until the turn ends included. */
const out = (l: Land, f: CampaignFleet, way: Way, stops: readonly number[], fights: boolean): number[] => stops.map((to, k) => {
  const from = k ? stops[k - 1]! : 0, spent = way.costs[to]! - way.costs[from]!, rest = Math.max(0, (k ? l.full : f.left) - spent), last = k === stops.length - 1;
  // An attack ends its turn at sea at once, so nothing is left to lie out there with.
  return outside(l, way.hexes.slice(from, to + 1), way.costs.slice(from, to + 1)) + (exposed(l, way.hexes[to]!) && !(last && fights) ? rest : 0);
});
/** The danger of each turn of a voyage that starts now. */
export const storms = (l: Land, s: CampaignState, f: CampaignFleet, way: Way, stops: readonly number[], fights: boolean): number[] => out(l, f, way, stops, fights).map((n, k) => stormOdds(l, seasonOf(s.turn + k), n));
/** The chance, 0 to 1 and not rounded, that at least one storm strikes on the whole voyage. For comparing ways only: it is in no state and no answer. */
export const risk = (l: Land, s: CampaignState, f: CampaignFleet, way: Way, stops: readonly number[]): number => 1 - out(l, f, way, stops, false).reduce((calm, n, k) => calm * (1 - danger(l, seasonOf(s.turn + k), n) / (100 * l.full)), 1);

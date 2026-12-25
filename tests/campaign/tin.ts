// Seeded campaigns for the tin road, run without drawing. Aquilar or Morivik is the player and does nothing but what
// `each` gives him, so Tallas and Almadena are run by their stewards.
import { holderOf } from '../../src/campaign/places';
import { readLand } from '../../src/campaign/land';
import { costOf } from '../../src/campaign/armies';
import { FACTIONS, type CampaignApi, type CampaignArmy, type CampaignState, type Good } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { fed, Game, realWorld } from './world';

export const land = readLand(realWorld());
export const unitsOf = (s: CampaignState, f: FactionCode) => [...s.armies.filter(a => a.faction === f).flatMap(a => a.units), ...land.places.filter(p => holderOf(s, p) === f).flatMap(p => s.garrisons?.[p.id] ?? [])];
export const goods = (s: CampaignState, f: FactionCode, g: Good): number => land.places.filter(p => holderOf(s, p) === f).reduce((n, p) => n + (s.economy!.stores?.[p.id]?.[g] ?? 0), 0);
export const inTraining = (s: CampaignState, f: FactionCode, t: string): number => s.economy!.training.filter(x => x.t === t && holderOf(s, land.placeById.get(x.place)!) === f).length;

export interface Tally { /** Units armed with bronze that began to train, tin and copper that set out, and what they cost, by turn. */ trained: number[]; tin: number[]; copper: number[]; paid: number[]; ways: string[][] }
const ARMED = ['cl_lance', 'al_kiln'];
/** War without wars: every so many turns, by the seed, each army loses all its bronze units and half the men of the others. */
export const wear = (s: CampaignState, but?: FactionCode): CampaignState => ({ ...s, armies: s.armies.map(a => (a.faction === but ? a : { ...a, units: a.units.filter((u, i) => !i || !ARMED.includes(u.t)).map(u => ({ ...u, men: Math.ceil(u.men / 2) })) })) });

export function run(api: CampaignApi, o: { seed: number; player?: FactionCode; turns: number; wear?: number; each?: (g: Game) => void; of?: FactionCode }): { g: Game; tally: Tally } {
  const player = o.player ?? 'valley', f = o.of ?? 'basin', g = new Game(api, api.newGame({ seed: o.seed, faction: player, ...(player === 'valley' && { heir: 'tavian' as const }) }));
  const tally: Tally = { trained: [], tin: [], copper: [], paid: [], ways: [] };
  for (let i = 0; i < o.turns; i++) {
    if (o.wear && (i + o.seed) % o.wear === 0 && i > 0) g.s = wear(g.s, player);
    g.s = { ...fed(g.s), economy: { ...fed(g.s).economy!, treasury: { ...g.s.economy!.treasury, [player]: { ...g.s.economy!.treasury[player], grain: 100_000 } } } };
    o.each?.(g);
    const before = new Set([...(g.s.economy!.caravans ?? []).map(c => c.id), ...g.s.economy!.training.map(t => t.id)]);
    g.do({ kind: 'endTurn' });
    if (g.s.battle) throw new Error('a battle nobody asked for');
    const set = (g.s.economy!.caravans ?? []).filter(c => c.to === f && !before.has(c.id));
    tally.trained.push(g.s.economy!.training.filter(t => !before.has(t.id) && costOf(t.t).bronze && holderOf(g.s, land.placeById.get(t.place)!) === f).length);
    tally.tin.push(set.reduce((n, c) => n + (c.load.tin ?? 0), 0)); tally.copper.push(set.reduce((n, c) => n + (c.load.copper ?? 0), 0)); tally.paid.push(set.reduce((n, c) => n + (c.paid ?? 0), 0));
    tally.ways.push(...set.map(c => [c.hex, ...c.way]));
  }
  return { g, tally };
}
export const sum = (ns: readonly number[]): number => ns.reduce((a, b) => a + b, 0);

/** Aquilar's two armies stand on a road, too strong for a steward to try. */
export function block(g: Game, hexes: readonly string[]): void {
  const [a] = g.s.armies.filter(x => x.faction === g.s.player);
  let id = 90_000;
  const at = hexes.map((hex, i): CampaignArmy => ({ ...a!, id: 80_000 + i, hex, name: `Roadblock ${i + 1}`, left: 0, units: Array.from({ length: 20 }, () => ({ id: id++, t: 'heavy', name: 'Guard', men: 80 })) }));
  g.s = { ...g.s, nextId: Math.max(g.s.nextId, 100_000), armies: [...g.s.armies.filter(x => x.id < 80_000 || x.id > 80_010), ...at].sort((x, y) => x.id - y.id) };
}
export { FACTIONS };

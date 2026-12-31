// The land the campaign is played on, read once from the hex files: the marching map every rule shares
// (src/shared/march.ts), and what places are called.
import { peopleOf, type CampaignState, type CampaignWorld, type PlaceId, type SideId } from '../shared/campaign';
import { FACTIONS, MARCH_UNIT } from '../shared/campaign';
import { NARROW_PASSES, type FactionCode, type CapitalRecord, type Ore, type OreSite, type SettlementSize, type Yield } from '../shared/hexmap';
import { marchHexes, marchMap, neighbours, stepKey, type MarchMap } from '../shared/march';
import { FOUND, SIGHT_LAND } from './rules';
import { readWaters, type Port, type Waters } from './water';

/** "Donner Pass", "White Pass". */
export const passName = (n: string): string => (/Pass$/.test(n) ? n : `${n} Pass`);

/** A hex with its id read, and the regions with land in it or within SIGHT_LAND hexes of it, as places in `regionIds`. */
export interface Spot { readonly id: string; readonly q: number; readonly r: number; readonly near: readonly number[] }

/** How many hexes lie from one to the other in a straight line, whatever the ground. */
export function between(a: { readonly q: number; readonly r: number }, b: { readonly q: number; readonly r: number }): number {
  const q = a.q - b.q, r = a.r - b.r;
  return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
}
const read = (id: string): { q: number; r: number } => { const i = id.indexOf(','); return { q: +id.slice(0, i), r: +id.slice(i + 1) }; };
export const apart = (a: string, b: string): number => between(read(a), read(b));

/** A capital or a town, as the data has it. Who holds it and who is inside is in the state (places.ts). */
export interface Place {
  readonly id: PlaceId;
  readonly kind: 'capital' | 'town';
  /** The region's id or the town's: what `regions` or `towns` of the state calls it. */
  readonly key: string;
  readonly name: string;
  readonly hex: string;
  readonly region: string;
  /** Whose it is at the start of every campaign. */
  readonly home: FactionCode;
  /** How big it is in this state. */
  readonly size?: SettlementSize;
  /** Its size at the start of every campaign, only there when it has grown since (growth.ts). What a place begins with goes by this one. */
  readonly born?: SettlementSize;
  /** The capital of a whole faction. */
  readonly seat: boolean;
  /** The name it takes for good once it has all of `when` (#202). Nothing may tell of it before. */
  readonly renames?: NonNullable<CapitalRecord['renames']>;
  /** For a capital: the kinds of ore mined in its region. */
  readonly ores?: readonly Ore[];
  /** Founded in this campaign (towns.ts): it is in no file, only in the Land of a state in which it stands. */
  readonly founded?: true;
}

/** A road between two capitals, by the ids of their regions. */
export interface Road { readonly id: string; readonly ends: readonly [string, string]; readonly hexes: readonly string[]; readonly miles: number }

/**
 * It never changes. A state in which founded towns stand or places have grown has a Land of its own (`of`), with those towns among
 * the places, every place of the size and with the name it has now and the roads that are paved, so no rule has to ask whether a town was founded or a city grew. The engine asks for it once for each state (index.ts), and again where a turn begins (season.ts).
 */
export interface Land {
  /** This land with the towns that were founded and stand in a state, and with the sizes places have in it. The same object as long as those are the same, unless many others were asked for since. */
  of(s: CampaignState): Land;
  /** The same object in every land that differs from this one in nothing but the sizes of places. What is read once and does not ask for a size is kept by this, so that it is not read again when a city grows. */
  readonly ground: object;
  /** What the hexes are like and the ground battles are fought on (fields.ts). */
  readonly world: Pick<CampaignWorld, 'tags' | 'fields'>;
  /** With the roads that are paved in this state. Everybody who marches or sends a caravan asks this one. */
  readonly map: MarchMap;
  /** The same with every road as the files have it, for what is read once and must not change with a road (partners.ts). */
  readonly unpaved: MarchMap;
  readonly roads: readonly Road[];
  /** The ids of the roads that are paved. */
  readonly paved: ReadonlySet<string>;
  readonly regionIds: readonly string[];
  /** Every hex of the map, row by row, each row from the smallest q. */
  readonly spots: readonly Spot[];
  /** The place in `spots` where each row starts. */
  readonly rows: ReadonlyMap<number, number>;
  /** A hex, on the map or off it. */
  spot(hex: string): Spot;
  /** The places in `spots` of the hexes the regions' capitals stand in. */
  readonly capitals: readonly number[];
  /** The region each playable hex is in. */
  readonly regionOf: ReadonlyMap<string, string>;
  /** Every capital in the order of the regions, then every town. */
  readonly places: readonly Place[];
  /** No two places share a hex. */
  readonly placeAt: ReadonlyMap<string, Place>;
  readonly placeById: ReadonlyMap<PlaceId, Place>;
  /** The regions that touch each region. */
  readonly nextTo: ReadonlyMap<string, readonly string[]>;
  /** Where each people's armies belong: its seat first, then the capital that borders the most regions of others. For a side ask `postsOf` (sides.ts). */
  readonly posts: Readonly<Record<FactionCode, readonly Place[]>>;
  /** What the land gives (economy.ts): by region its yields and the ids of its mines, by town its share in a hundred and its mines, and every mine. */
  readonly goods: { readonly region: ReadonlyMap<string, { readonly yields: Partial<Record<Yield, number>>; readonly ores: readonly string[] }>; readonly towns: ReadonlyMap<string, { readonly share: number; readonly ores: readonly string[] }>; readonly ores: ReadonlyMap<string, OreSite> };
  /** Where ships go: harbors, the steps between hexes of water, and the mouths that decide who passes. */
  readonly water: Waters;
  /** A full march allowance, in hundredths. */
  readonly full: number;
  /** The Roman price of freight over land, beside 1 by sea (`supply` of the movement file). */
  readonly freight: number;
  /** The same prices by water, for a hex of the way. Missing where the movement file has none, and then nothing goes by water. */
  readonly waterFreight?: { readonly sea: number; readonly riverUp: number; readonly riverDown: number };
  /**
   * What a hex is called. "Yuba", "Donner Pass", "the Yuba region" after "to" or "toward"; "at Yuba", "on Donner
   * Pass", "in the Yuba region". Not for the player's ears: a town he has not found is in it. Ask `News`.
   */
  name(hex: string, town: boolean): readonly [string, string];
  /** Why no army can ever stand in a hex, or null when one can. */
  noGround(hex: string): string | null;
}

/** So many lands with founded towns, paved roads or grown cities are kept at a time. Each campaign that is open uses a handful. */
const LANDS = 24;

/** The roads somebody has paved by now, in a fixed order. */
const pavedIn = (s: CampaignState): string[] => Object.entries(s.paving ?? {}).flatMap(([id, p]) => (p.ready <= s.turn ? [id] : [])).sort();

/** Harbors where a town could be founded: none holds it, none stands there, and an army can. */
export const sitesOf = (l: Land): Port[] => l.water.ports.filter(p => !p.town && !l.placeAt.has(p.hex) && !l.noGround(p.hex));
/**
 * The town at a harbor, once it stands. It has the harbor's name without "Bay" or the like. Not when "Grays" would be left, which
 * is no name, nor when a place is called that already, so that no two have one name.
 */
export function townAt(l: Land, p: Port, by: SideId = p.home): Place {
  const taken = (n: string): boolean => l.places.some(x => x.name === n), short = p.name.replace(/ (Harbor|Bay|Mouth|Inlet)$/, ''), name = [...(/^\S+s$/.test(short) ? [] : [short]), p.name].find(n => !taken(n)) ?? `${p.name} Harbor`;
  return { id: `town:${p.id}`, kind: 'town', key: p.id, name, hex: p.hex, region: p.region, home: peopleOf(by), size: FOUND.size, seat: false, founded: true };
}
/** The harbors with other places for their towns. */
function withTowns(w: Waters, town: (p: Port) => Place | undefined): Waters {
  const ports = w.ports.map(p => { const t = town(p); return t && t !== p.town ? { ...p, town: t } : p; }), portAt = new Map(ports.map(p => [p.hex, p]));
  return { ...w, ports, portAt, passages: w.passages.map(p => ({ ...p, port: portAt.get(p.hex)! })) };
}
/** The same land with other sizes for some places. A place without a size on the map never has one, and one that is not there is left out. */
export function resized(l: Land, sizes: Readonly<Record<PlaceId, SettlementSize>>): Land {
  return withPlaces(l, p => { const size = sizes[p.id]; return p.size && size && size !== p.size ? { ...p, size, born: p.born ?? p.size } : p; });
}
/** The same land with something else about some places. */
function withPlaces(l: Land, now: (p: Place) => Place): Land {
  const places = l.places.map(now), byId = new Map(places.map(p => [p.id, p])), same = (p: Place): Place => byId.get(p.id)!;
  return {
    ...l, places, placeById: byId, placeAt: new Map(places.map(p => [p.hex, p])), water: withTowns(l.water, p => p.town && same(p.town)),
    posts: Object.fromEntries(Object.entries(l.posts).map(([f, all]) => [f, all.map(same)])) as unknown as Land['posts'],
  };
}
/** The land with these roads paved. The hexes, the rivers and the steps with a road on them stay the same, so what is kept by `ground` stays true. */
function surfaced(l: Land, ids: readonly string[]): Land {
  const paved = new Set([...l.paved, ...ids]), road = new Map(l.map.road);
  for (const r of l.roads) if (paved.has(r.id)) r.hexes.forEach((h, i) => { if (i) road.set(stepKey(r.hexes[i - 1]!, h), 'paved'); });
  return { ...l, paved, map: { ...l.map, road } };
}
/** The land with the new names of these capitals (#202). Their regions are called after them, so those follow. */
function renamed(l: Land, ids: readonly string[]): Land {
  const words = new Map(ids.flatMap(id => { const p = l.placeById.get(`capital:${id}`)!, to = p.renames!.to; return [[p.name, to], [`the ${p.name} region`, `the ${to} region`]] as const; }));
  const now = (p: Place): Place => (p.kind === 'capital' && ids.includes(p.key) ? { ...p, name: p.renames!.to } : p);
  return { ...withPlaces(l, now), name: (hex, town) => { const [at, x] = l.name(hex, town), p = l.placeAt.get(hex); return [at, p?.kind === 'town' && town ? x : words.get(x) ?? x]; } };
}
/** `l` is the land of the files. Nothing that only the ground decides changes. */
function grown(l: Land, up: readonly { readonly port: Port; readonly by: SideId }[]): Land {
  const added = up.map(x => townAt(l, x.port, x.by)), at = new Map(added.map(p => [p.hex, p])), places = [...l.places, ...added];
  // The harbor stays the harbor of the people it was: they build its ships.
  return {
    ...l, ground: {}, places, placeAt: new Map(places.map(p => [p.hex, p])), placeById: new Map(places.map(p => [p.id, p])),
    goods: { ...l.goods, towns: new Map([...l.goods.towns, ...added.map(p => [p.key, { share: FOUND.share, ores: [] }] as const)]) },
    water: withTowns(l.water, p => at.get(p.hex)),
    name: (hex, town) => { const p = town ? at.get(hex) : undefined; return p ? ['at', p.name] : l.name(hex, town); },
  };
}

export function readLand(w: CampaignWorld): Land {
  const { regions } = w.regions, terrain = new Map(w.terrain.hexes.map(t => [t.id, t])), playable = regions.flatMap(r => r.hexes);
  // Built exactly as the map view builds it (src/render/map/army/index.ts), so both agree on every step.
  const map = marchMap({
    hexes: marchHexes(playable, terrain, new Map(w.movement.hexes.map(h => [h.id, h]))),
    roads: w.roads.roads, rivers: w.rivers, rules: w.movement.rules, straits: w.movement.meta.straits, snow: w.movement.snow,
  });
  const oreOf = new Map(w.resources.ores.map(o => [o.id, o.ore])), dug = new Map(w.resources.regions.map(r => [r.id, [...new Set(r.ores.flatMap(o => oreOf.get(o) ?? []))]]));
  const homes = new Map(regions.map(r => [r.id, r.faction] as const)), places: Place[] = regions.map(r => ({ id: `capital:${r.id}`, kind: 'capital', key: r.id, name: r.name, hex: r.hex, region: r.id, home: r.faction, seat: !!r.seat, ...(r.renames && { renames: r.renames }), ...(dug.get(r.id)?.length && { ores: dug.get(r.id)! }), ...(w.settlements.capitals[r.id] && { size: w.settlements.capitals[r.id]! }) }));
  for (const t of w.settlements.towns) { const home = homes.get(t.region); if (!home) throw new Error(`${t.name} is in a region that is not on the map: ${t.region}.`); places.push({ id: `town:${t.id}`, kind: 'town', key: t.id, name: t.name, hex: t.hex, region: t.region, home, size: t.size, seat: false }); }
  const placeAt = new Map<string, Place>();
  for (const p of places) { const other = placeAt.get(p.hex); if (other) throw new Error(`${p.name} and ${other.name} stand in the same hex.`); placeAt.set(p.hex, p); }
  const abroad = (p: Place): number => regions.find(r => r.id === p.region)!.neighbours.filter(n => homes.get(n) !== p.home).length;
  const posts = Object.fromEntries(FACTIONS.map(f => {
    const own = places.filter(p => p.kind === 'capital' && p.home === f), rest = own.filter(p => !p.seat && abroad(p)).sort((a, b) => abroad(b) - abroad(a) || (b.size ?? 0) - (a.size ?? 0) || (a.id < b.id ? -1 : 1));
    return [f, [...own.filter(p => p.seat), ...rest.slice(0, 1)]];
  })) as unknown as Record<FactionCode, Place[]>;
  const names = new Map<string, readonly [string, string]>(), towns = new Map<string, readonly [string, string]>(); // hex -> [in or at or on, name]
  for (const r of regions) for (const h of r.hexes) names.set(h, ['in', `the ${r.name} region`]);
  // Of the hexes of a narrow pass only one is the gap (#229). The others are below it, so that nobody thinks he holds it from there.
  const gaps = new Set(Object.values(NARROW_PASSES));
  for (const [h, pass] of map.snow) names.set(h, [gaps.has(pass) && !(h in NARROW_PASSES) ? 'below' : 'on', passName(pass)]);
  for (const t of w.settlements.towns) towns.set(t.hex, ['at', t.name]);
  for (const r of regions) names.set(r.hex, ['at', r.name]);
  const regionOf = new Map(regions.flatMap(r => r.hexes.map(h => [h, r.id] as const))), near = new Map<string, number[]>();
  regions.forEach((r, i) => {
    const seen = new Set(r.hexes);
    let edge = r.hexes;
    for (let ring = 0; ring < SIGHT_LAND; ring++) edge = edge.flatMap(neighbours).filter(h => !seen.has(h) && !!seen.add(h));
    for (const h of seen) { const at = near.get(h); if (at) at.push(i); else near.set(h, [i]); }
  });
  const supply = w.movement.meta.supply as Partial<Record<'land' | 'sea' | 'riverUp' | 'riverDown', number>> | undefined, { sea, riverUp, riverDown } = supply ?? {};
  const known = new Set(w.grid.hexes.map(h => h.id)), inPlay = new Set(playable);
  const spot = (id: string): Spot => ({ id, ...read(id), near: near.get(id) ?? [] }), spots = [...known].map(spot).sort((a, b) => a.r - b.r || a.q - b.q);
  const placeOf = new Map(spots.map((x, i) => [x.id, i])), rows = new Map<number, number>();
  spots.forEach((x, i) => { if (!rows.has(x.r)) rows.set(x.r, i); });
  /** Those asked for last. A campaign has another land each time a city has grown, so the oldest are let go. */
  const lands = new Map<string, Land>(), kept = (key: string, make: () => Land): Land => {
    const l = lands.get(key) ?? make();
    lands.delete(key); lands.set(key, l);
    if (lands.size > LANDS) lands.delete(lands.keys().next().value!);
    return l;
  };
  const land: Land = {
    of(s) {
      const sizes = Object.entries(s.economy?.sizes ?? {}), laid = pavedIn(s).filter(id => land.roads.some(r => r.id === id)), called = (s.renamed ?? []).filter(id => land.placeById.get(`capital:${id}`)?.renames);
      if (!s.founded && !sizes.length && !laid.length && !called.length) return land;
      const up = !s.founded ? [] : sitesOf(land).flatMap(port => { const f = s.founded![port.id]; return f && s.towns[port.id] !== undefined ? [{ port, by: f.by }] : []; }), key = up.map(x => `${x.port.id}:${x.by}`).join();
      let l = key ? kept(key, () => grown(land, up)) : land, id = key;
      if (laid.length) { const bare = l; id += `#${laid.join()}`; l = kept(id, () => surfaced(bare, laid)); }
      if (called.length) { const bare = l; id += `~${called.join()}`; l = kept(id, () => renamed(bare, called)); }
      return sizes.length ? kept(`${id}/${sizes.map(([id, n]) => `${id}:${n}`).sort().join()}`, () => resized(l, s.economy!.sizes!)) : l;
    },
    ground: {}, unpaved: map, roads: w.roads.roads.map(r => ({ id: r.id, ends: [r.from, r.to], hexes: r.hexes, miles: r.miles })), paved: new Set(w.roads.roads.filter(r => r.surface === 'paved').map(r => r.id)),
    world: w,
    regionOf, regionIds: regions.map(r => r.id), spots, rows, spot: hex => { const i = placeOf.get(hex); return i === undefined ? spot(hex) : spots[i]!; },
    goods: {
      region: new Map(w.resources.regions.map(r => [r.id, r])), ores: new Map(w.resources.ores.map(o => [o.id, o])),
      towns: new Map(w.settlements.towns.map(t => [t.id, { share: Math.round((t.share ?? 0) * 100), ores: (t.holds ?? []).flatMap(h => (h.kind === 'ore' && h.id) || []) }])),
    },
    capitals: regions.flatMap(r => placeOf.get(r.hex) ?? []),
    map, full: Math.round(w.movement.rules.allowance * MARCH_UNIT), freight: supply?.land ?? 0,
    ...(sea !== undefined && riverUp !== undefined && riverDown !== undefined && { waterFreight: { sea, riverUp, riverDown } }),
    water: readWaters(w, places),
    places, placeAt, placeById: new Map(places.map(p => [p.id, p])), posts, nextTo: new Map(regions.map(r => [r.id, r.neighbours])),
    name: (hex, town) => (town ? towns.get(hex) : undefined) ?? names.get(hex) ?? ['in', 'open country'],
    noGround(hex) {
      if (map.parts.has(hex)) return null;
      if (inPlay.has(hex)) return terrain.get(hex)?.impassable ? 'That ground is too high for an army to cross.' : 'That is water. Armies march on land.';
      return known.has(hex) ? 'That is open sea or beyond the edge of the land you can play on.' : 'That is off the edge of the map.';
    },
  };
  return land;
}

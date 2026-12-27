// The armies on the campaign map (issue #219): the one place that joins the hex files, the marching
// rules (src/shared/march.ts) and the drawing. A review tool for the map's data, not the campaign loop.
//   route.ts    the line an army walks: along the road's own track, or rounded from hex to hex
//   march.ts    where each army stands, what it has left, turns and seasons
//   words.ts    costs and reasons in plain words
//   control.ts  selecting, planning, walking, following with the camera
//   voyage.ts   the line a fleet sails (a campaign)
//   stage.ts    the figures themselves: size, pace, what is under a finger (shared with the campaign)
//   panel.ts    march panel, End turn box, name tags and turn flags
//   flag.ts     the banner cloths
// Drawing: layers/armies.ts (figures and banners, loaded late) and layers/march.ts (reach and path).
import { INTERIM_RULES, marchHexes, marchMap, stepKey, type MarchMap } from '../../../shared/march';
import type { BoatRoute, FactionCode, HexGridFile, HexRecord, HexTerrainFile, MovementFile, Season } from '../../../shared/hexmap';
import type { MapCamera } from '../camera';
import type { Network } from '../data';
import { FACTION_COLORS, FACTION_NAMES } from '../layers/regions';
import type { PlaceMark } from '../layers/labels';
import type { MapContext } from '../layers/layer';
import type { Berth } from '../layers/settlements';
import type { Row } from '../holdings';
import { ArmyControl } from './control';
import { Marches } from './march';
import type { PanelFact } from './panel';
import { RoadNet, type Pt } from './route';
import { MarchWords } from './words';

export type { ArmyControl };

/** The landing of a harbor, km, the way out from it (a unit vector), and km of open water that way. */
export interface PortSpot { readonly id: string; readonly hex: string; readonly x: number; readonly z: number; readonly dx: number; readonly dz: number; readonly run: number }

export interface ArmiesInput {
  ctx: MapContext; camera: MapCamera; root: HTMLElement; touch: boolean; small: boolean;
  grid: HexGridFile; network: Network; terrain: HexTerrainFile; movement: MovementFile | undefined;
  /** Dry ground, neither sea nor lake, at world km. */
  isLand: (x: number, z: number) => boolean;
  lakeAt: (x: number, z: number) => string | undefined;
  /** Where to draw an army that is at a point: beside a town instead of on it. */
  beside: (x: number, z: number, man?: Berth) => Pt;
  mark: (hex: string | undefined) => void;
  onSeason: (s: Season) => void;
  /** What the player sees of the ground has changed (a campaign). `known`: every hex he has ever seen. Towns, mines and harbors in the others are left off the map. */
  onSight?: (known: ReadonlySet<string>) => void;
  /** Who holds each capital and town the player knows of, and whether he sees anybody inside, by place id (a campaign). */
  onPlaces?: (marks: ReadonlyMap<string, PlaceMark>) => void;
  /** Pin the card of a hex, or none (a campaign, when a place is picked). */
  pin?: (hex: string | undefined) => void;
  /** The flag of the generals in a town under a point: the hex of the town, and the edges of the flag on the screen (a campaign, #341). */
  flagAt?: (px: number, py: number, touch: boolean) => { readonly hex: string; readonly box: readonly [number, number, number, number] } | undefined;
  /** The army whose camp before a walled city lies under a point, tents or sign (a campaign, #373). */
  campAt?: (px: number, py: number, touch: boolean) => number | undefined;
  /** The water, for ships (a campaign): where one can be drawn, the rivers boats go up, and every harbor's landing with the way out of it. */
  water?: { wet: (x: number, z: number) => boolean; rivers: readonly BoatRoute[]; ports: readonly PortSpot[] };
  /** Ends when the map closes. */
  gone: AbortSignal;
}

/** What the map page asks of whoever moves the armies on it: the open map's control.ts, or a campaign (src/render/campaign/armies.ts). */
export interface MapArmies {
  /** Fetch the figures, once the map is on the screen. */ load(): Promise<void>;
  setVisible(on: boolean): void;
  /** A click or tap. True when it was for an army, so the map must not pin the hex. */ tap(px: number, py: number, hex: HexRecord | undefined, touch: boolean): boolean;
  /** Pressed and held. True when it picked something. */ hold?(px: number, py: number, touch: boolean): boolean;
  /** The mouse moved. True when it is over an army. */ hover(px: number, py: number, hex: HexRecord | undefined): boolean;
  hoverEnd(): void;
  /** The player moved the map himself. */ released(): void;
  update(dt: number): 'move' | 'wave' | null;
  pose(dt: number): void;
  standing(): Map<string, { room: number; x: number }>;
  boxes(): [number, number, number, number][];
  overlay(): void;
  /** What to say on the card of a hex the player cannot see (a campaign). */ sightOf?(hex: string): PanelFact | undefined;
  /** Lines for the card of a hex: the capital or town in it, and who holds the ground (a campaign). */ rowsOf?(hex: string): Row[];
  /** The camera goes there and near: `km` from it at most. `there`: it has come, or he has stopped it (a campaign). */ visit?(at: readonly [number, number], km: number, there: () => void): void;
  /** The hex whose card stays up because its place is picked (a campaign). */ readonly pinned?: string | undefined;
  /** A film runs on the map (a campaign): 1 it is all there is to see, 0 there is none. */ readonly film?: number;
  readonly qa: unknown;
}

/** The marching map and the lines on it, read from the hex files. */
export interface ArmyGround {
  map: MarchMap; net: RoadNet; words: MarchWords; radiusM: number;
  /** Where an army stands in a hex with no road. */ spot: (hex: string) => Pt;
  /** Where an army stands in a hex: on its road when it has one. */ stand: (hex: string) => Pt;
  crossing: (a: string, b: string) => { at: Pt; ferry: boolean } | undefined;
}

/** Without the movement file, a hex that is mostly lake is still no place for an army. */
const LAKE_SHARE = 0.7;

export function armyGround(i: ArmiesInput): ArmyGround {
  const { regions } = i.network.regions, { roads, tracks } = i.network.roads, rivers = i.network.riverHexes, R = i.grid.meta.radiusM;
  const terrain = new Map(i.terrain.hexes.map(t => [t.id, t])), net = new RoadNet(tracks, R);
  const wet = (id: string) => { const t = terrain.get(id)?.terrain ?? {}; return (t.lake ?? 0) / (Object.values(t).reduce((a, b) => a + b, 0) || 1) > LAKE_SHARE; };
  const playable = regions.flatMap(r => r.hexes).filter(h => i.movement || !wet(h));
  const map = marchMap({ hexes: marchHexes(playable, terrain, i.movement ? new Map(i.movement.hexes.map(h => [h.id, h])) : undefined), roads, rivers, rules: i.movement?.rules ?? INTERIM_RULES, straits: i.movement?.meta.straits, snow: i.movement?.snow });

  const crossings = new Map<string, { at: Pt; ferry: boolean }>();
  for (const c of rivers.crossings) for (const [a, b] of c.steps) crossings.set(stepKey(a, b), { at: [c.xy[0] / 1000, c.xy[1] / 1000], ferry: c.kind === 'ferry' });

  // Where an army stands off the road: the dry ground nearest the hex's middle.
  const spots = new Map<string, Pt>(regions.map(r => [r.hex, [r.xy[0] / 1000, r.xy[1] / 1000]])); // in a capital's hex, the capital
  const spot = (hex: string): Pt => {
    let p = spots.get(hex);
    if (p) return p;
    const [x, z] = net.centre(hex);
    p = [x, z];
    find: for (let r = 0; r <= 7; r += 1) for (let k = 0; k < (r ? 12 : 1); k++) {
      const q: Pt = [x + r * Math.cos((k * Math.PI) / 6), z + r * Math.sin((k * Math.PI) / 6)];
      if (i.isLand(...q)) { p = q; break find; }
    }
    spots.set(hex, p);
    return p;
  };

  const stand = (hex: string): Pt => { const n = net.nearest(hex, spot(hex)); return n >= 0 ? net.pts[n]! : spot(hex); };
  const words = new MarchWords({ map, terrain, regions, rivers, roads, centre: h => net.centre(h), toWorld: i.ctx.toWorld });
  return { map, net, words, radiusM: R, spot, stand, crossing: (a, b) => crossings.get(stepKey(a, b)) };
}

/** The open map's armies: one for each faction, at its capital, moved by the map itself. */
export function startArmies(i: ArmiesInput): ArmyControl {
  const { regions } = i.network.regions, { map, net, words, spot, crossing, radiusM } = armyGround(i);
  const seats = regions.filter(r => r.seat), order: FactionCode[] = ['valley', 'cascadia', 'basin', 'southland'];
  const armies = order.flatMap(code => { const s = seats.find(r => r.faction === code); return s ? [{ code, name: `${FACTION_NAMES[code]} army`, at: s.hex, left: map.rules.allowance, plan: null }] : []; });
  const gridById = new Map(i.grid.hexes.map(h => [h.id, h]));
  const control = new ArmyControl({
    ...i, marches: new Marches(map, armies), words, net, radiusM, spot, colors: FACTION_COLORS, crossing,
    water: hex => { const [x, z] = net.centre(hex), g = gridById.get(hex); return { sea: !g || g.land < 0.5, lake: map.parts.has(hex) ? undefined : i.lakeAt(x, z) }; },
  });
  // The figures are about 4 MB, so the page asks for them once the map is on the screen.
  control.load = async () => {
    try { control.setFigures(await (await import('../layers/armies')).loadArmies(i.ctx, armies.map(a => a.code))); } catch (e) { console.warn('map: the armies could not be drawn', e); }
  };
  return control;
}

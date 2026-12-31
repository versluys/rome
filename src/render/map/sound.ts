// What the campaign map lends to sound (#340): where the camera is, what lies where, and who is on the move. Sound
// only reads it (src/audio/map-listener.ts). Everything here is on the map for the player to see: the ground, the
// places he has found, and the figures that are drawn.
import { startMapSound, type Cover, type MapSound, type MapView, type Mover } from '../../audio';
import { seasonOf, type CampaignState, type PlaceView, peopleOf } from '../../shared/campaign';
import type { FactionCode } from '../../shared/hexmap';
import type { MapCamera } from './camera';
import type { MapFiles } from './index';
import { CODE, OVERVIEW_KM, snowLine } from './ground';
import { hexAt } from './hexmath';
import { stormHexes } from './winter-sea';

/** What the campaign's armies on the map say of themselves (src/render/campaign/armies.ts): only what is drawn. */
export interface Drawn {
  readonly walking: boolean; readonly film: number;
  readonly qa: {
    state(): { readonly at: readonly { readonly pos: readonly number[]; readonly walking: boolean }[] };
    ships(): { readonly at: readonly { readonly pos: readonly number[]; readonly sailing: boolean }[] };
    caravans(): { readonly at: readonly { readonly pos: readonly number[]; readonly walking: boolean; readonly grow: number; /** A trade ship. */ readonly sea?: boolean }[] };
  };
}
export interface Game { /** The canvas and the bar are in it. */ readonly root: HTMLElement; state(): CampaignState; /** The places he knows of. */ places(): Iterable<Pick<PlaceView, 'id' | 'hex'>>; readonly armies: Drawn }

/** A river is broad from this flow on, cubic feet a second: the Klamath and the San Joaquin are, their feeders are not. */
const BROAD = 2000;
/** Rivers are looked up in squares of this many km, and heard no farther than this. */
const CELL = 24, FAR = 96;

/** Km from a point to the nearest of many, or Infinity beyond FAR. */
export function nearest(points: readonly (readonly [number, number])[]): (x: number, z: number) => number {
  const cells = new Map<string, (readonly [number, number])[]>(), at = (v: number): number => Math.floor(v / CELL);
  for (const p of points) { const k = `${at(p[0])},${at(p[1])}`, c = cells.get(k); if (c) c.push(p); else cells.set(k, [p]); }
  return (x, z) => {
    let best = Infinity;
    for (let r = 0; r <= FAR / CELL && best > (r - 1) * CELL; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) === r) for (const p of cells.get(`${at(x) + i},${at(z) + j}`) ?? []) best = Math.min(best, Math.hypot(p[0] - x, p[1] - z));
    }
    return best <= FAR ? best : Infinity;
  };
}

const KIND: Record<number, Cover> = { [CODE.pine]: 'forest', [CODE.mixed]: 'forest', [CODE.scrub]: 'dry', [CODE.bare]: 'dry', [CODE.salt]: 'dry', [CODE.ice]: 'snow', [CODE.sea]: 'sea', [CODE.shallow]: 'sea', [CODE.shoal]: 'sea' };
/** What lies at a point, from the picture of the ground, half a kilometre to the pixel. */
export function coverOf(f: Pick<MapFiles, 'ground' | 'hf' | 'movement' | 'network' | 'networkGrid'>): (x: number, z: number) => Cover {
  const { overview: o, index } = f.ground, west = index.originM[0] / 1000, north = index.originM[1] / 1000, km = OVERVIEW_KM, R = f.networkGrid.meta.radiusM;
  const wild = f.movement ? stormHexes(f.movement, f.network.regions) : new Set<string>(), known = new Set(f.networkGrid.hexes.map(h => h.id));
  return (x, z) => {
    const i = Math.floor((x - west) / km), j = Math.floor((north - z) / km), out = i < 0 || j < 0 || i >= o.w || j >= o.h, kind = out ? (x < 0 ? 'sea' : 'open') : KIND[o.cover[j * o.w + i]!] ?? 'open';
    if (kind === 'sea') { const hex = hexAt(x * 1000, z * 1000, R).join(); return known.has(hex) && !wild.has(hex) ? 'bay' : 'sea'; } // beyond the grid it is all open sea
    return !out && f.hf.metresAt(x, z) > snowLine(40 + z / 111, -118 + x / 85) ? 'snow' : kind;
  };
}

/** Whose homeland a point is in, from the regions as the map's files have them: it stays theirs whoever holds it. */
export function landOf(f: Pick<MapFiles, 'network' | 'networkGrid'>): (x: number, z: number) => FactionCode | null {
  const R = f.networkGrid.meta.radiusM, of = new Map(f.network.regions.regions.flatMap(r => r.hexes.map(h => [h, r.faction] as const)));
  return (x, z) => of.get(hexAt(x * 1000, z * 1000, R).join()) ?? null;
}

export function mapView(files: MapFiles, camera: MapCamera, game: Game): MapView {
  const { root, armies } = game, canvas = root.querySelector('canvas')!, px = { x: 0, y: 0 };
  const river = nearest(files.network.rivers.rivers.flatMap(r => { const from = r.flow.find(f => f[1] >= BROAD); return from ? r.points.slice(from[0]).filter((_, i) => i % 4 === 0).map(([x, y]) => [x / 1000, y / 1000] as const) : []; }));
  const spots = new Map<string, readonly number[]>([...files.network.regions.regions.map(r => [`capital:${r.id}`, r.xy] as const), ...(files.settlementsFile?.towns ?? []).map(t => [`town:${t.id}`, t.xy] as const)]);
  let of: CampaignState | null = null, town = nearest([]);
  return {
    camera, cover: coverOf(files), land: landOf(files), river, people: peopleOf(game.state().player),
    town(x, z) {
      const s = game.state();
      if (s !== of) { of = s; town = nearest([...game.places()].flatMap(p => { const at = spots.get(p.id); return at ? [[at[0]! / 1000, at[1]! / 1000] as const] : []; })); }
      return town(x, z);
    },
    screen: (x, z) => (camera.project(x, files.hf.yAt(x, z), z, px) ? [(2 * px.x) / canvas.clientWidth - 1, (2 * px.y) / canvas.clientHeight - 1] : null),
    season: () => seasonOf(game.state().turn),
    *moving() {
      const at = (kind: Mover, p: readonly number[]) => ({ kind, x: p[0]!, z: p[1]! }), { qa } = armies;
      for (const a of qa.state().at) if (a.walking) yield at('army', a.pos);
      for (const s of qa.ships().at) if (s.sailing) yield at('fleet', s.pos);
      // A trade ship has a sail and no oars: around it there is only the sea.
      for (const c of qa.caravans().at) if (c.walking && !c.sea && c.grow > 0.3) yield at('caravan', c.pos);
    },
    get showing() { return armies.walking; }, get film() { return armies.film; },
  };
}
/** Sound for the open map. It ends with `close()`. */
export const joinMapSound = (files: MapFiles, camera: MapCamera, game: Game): MapSound => startMapSound(mapView(files, camera, game), game.state(), game.root.querySelector<HTMLElement>('.cbar') ?? undefined);

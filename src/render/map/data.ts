// Loads the map's data: the three committed hex grids (data/hex/, written by the pipeline) and the
// boundary files the pipeline used. Everything is fetched as a static asset, so none of it is in the
// battle's bundle and a grid is only downloaded when its size is picked.
import { HEX_MILES, type HeightmapMeta, type HexGridFile, type HexTerrainFile, type LakesFile, type MovementFile, type PeaksFile, RiverHexesFile, RiversFile, type RegionsFile, type RoadsFile, type SettlementsFile } from '../../shared/hexmap';
import { decodeGreyPng } from './png16';
import { Heightfield } from './heightfield';
import type { Topology } from './topo';
import grid10Url from '../../../data/hex/grid-10mi.json?url';
import grid15Url from '../../../data/hex/grid-15mi.json?url';
import grid20Url from '../../../data/hex/grid-20mi.json?url';
import grid30Url from '../../../data/hex/grid-30mi.json?url';
import grid40Url from '../../../data/hex/grid-40mi.json?url';
import terrain10Url from '../../../data/hex/terrain-10mi.json?url';
import terrain15Url from '../../../data/hex/terrain-15mi.json?url';
import terrain20Url from '../../../data/hex/terrain-20mi.json?url';
import terrain30Url from '../../../data/hex/terrain-30mi.json?url';
import terrain40Url from '../../../data/hex/terrain-40mi.json?url';
import regionsUrl from '../../../data/hex/regions-10mi.json?url';
import roadsUrl from '../../../data/hex/roads-10mi.json?url';
import peaksUrl from '../../../data/hex/peaks.json?url';
import riversUrl from '../../../data/hex/rivers.json?url';
import riverHexesUrl from '../../../data/hex/rivers-10mi.json?url';
import lakesUrl from '../../../data/hex/lakes.json?url';
import heightmapMetaUrl from '../../../data/hex/heightmap.json?url';
import heightmapPngUrl from '../../../data/hex/heightmap.png?url';
import statesUrl from 'us-atlas/states-10m.json?url';
import northAmericaUrl from 'sane-topojson/dist/north-america_110m.json?url';

export type HexSize = 10 | 15 | 20 | 30 | 40;
/** Sizes on the toggle. 15 was added for Eric's review (Dec 20), 10 for his trial (Dec 21, issue #179). */
export const MAP_HEX_SIZES: readonly HexSize[] = [10, 15, 20, 30, 40];
const GRID_URLS: Record<HexSize, string> = { 10: grid10Url, 15: grid15Url, 20: grid20Url, 30: grid30Url, 40: grid40Url };
const TERRAIN_URLS: Record<HexSize, string> = { 10: terrain10Url, 15: terrain15Url, 20: terrain20Url, 30: terrain30Url, 40: terrain40Url };

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`map: ${url} returned ${res.status}`);
  return (await res.json()) as T;
}

const grids = new Map<HexSize, Promise<HexGridFile>>();

/** One grid file, fetched once and kept. */
export function loadGrid(size: HexSize): Promise<HexGridFile> {
  let p = grids.get(size);
  if (!p) {
    p = getJson<HexGridFile>(GRID_URLS[size]).then(g => {
      if (g.meta?.format !== 'rome-hex-grid/1') throw new Error(`map: grid-${size}mi.json has format ${String(g.meta?.format)}`);
      return g;
    });
    grids.set(size, p);
  }
  return p;
}

const terrains = new Map<HexSize, Promise<HexTerrainFile>>();

/** One terrain file (same hexes and order as the grid of that size), fetched once and kept. */
export function loadTerrain(size: HexSize): Promise<HexTerrainFile> {
  let p = terrains.get(size);
  if (!p) {
    p = getJson<HexTerrainFile>(TERRAIN_URLS[size]).then(t => {
      if (t.meta?.format !== 'rome-hex-terrain/1') throw new Error(`map: terrain-${size}mi.json has format ${String(t.meta?.format)}`);
      return t;
    });
    terrains.set(size, p);
  }
  return p;
}

/** The heightmap: JSON header plus the 16-bit PNG, decoded from its own bytes (never through a canvas). */
export async function loadHeightfield(exaggeration: number): Promise<Heightfield> {
  const [meta, png] = await Promise.all([
    getJson<HeightmapMeta>(heightmapMetaUrl),
    fetch(heightmapPngUrl).then(r => { if (!r.ok) throw new Error(`map: heightmap.png returned ${r.status}`); return r.arrayBuffer(); }),
  ]);
  if (meta.format !== 'rome-heightmap/1') throw new Error(`map: heightmap.json has format ${String(meta.format)}`);
  return new Heightfield(meta, await decodeGreyPng(png), exaggeration);
}

/** Lake shorelines (spiral 1b): modern lakes and drained lakes restored to their pre-1850 extent. */
export async function loadLakes(): Promise<LakesFile> {
  const f = await getJson<LakesFile>(lakesUrl);
  if (f.meta?.format !== 'rome-lakes/1') throw new Error(`map: lakes.json has format ${String(f.meta?.format)}`);
  return f;
}

/** The hex size that has regions and roads: the campaign's (spiral 2). Other sizes show terrain only. */
export const NETWORK_SIZE = HEX_MILES;

export interface Network { regions: RegionsFile; roads: RoadsFile; peaks: PeaksFile; rivers: RiversFile; riverHexes: RiverHexesFile }

/** Regions, roads and landmark peaks (spiral 2, issue #189), rivers and crossings (spiral 3, issue #204). */
export async function loadNetwork(): Promise<Network> {
  const [regions, roads, peaks, rivers, riverHexes] = await Promise.all([getJson<RegionsFile>(regionsUrl), getJson<RoadsFile>(roadsUrl), getJson<PeaksFile>(peaksUrl), getJson<RiversFile>(riversUrl), getJson<RiverHexesFile>(riverHexesUrl)]);
  if (regions.meta?.format !== 'rome-regions/1' || roads.meta?.format !== 'rome-roads/1' || peaks.meta?.format !== 'rome-peaks/1') throw new Error('map: regions, roads or peaks have an unknown format');
  if (regions.meta.hexMiles !== NETWORK_SIZE) throw new Error(`map: regions are for ${regions.meta.hexMiles}-mile hexes, expected ${NETWORK_SIZE}`);
  if (rivers.meta?.format !== 'rome-rivers/1' || riverHexes.meta?.format !== 'rome-river-hexes/1') throw new Error('map: rivers have an unknown format');
  return { regions, roads, peaks, rivers, riverHexes };
}

/** Movement costs (spiral 5, issue #217), or undefined while the build has no such file; the map then marches by the interim rules. */
export async function loadMovement(): Promise<MovementFile | undefined> {
  const url = Object.values(import.meta.glob<string>('../../../data/hex/movement-10mi.json', { query: '?url', import: 'default', eager: true }))[0];
  if (!url) return undefined;
  const f = await getJson<MovementFile>(url);
  if (f.meta?.format !== 'rome-movement/1') throw new Error(`map: movement-10mi.json has format ${String(f.meta?.format)}`);
  return f;
}

/** Capitals' sizes, towns and villages (issue #232), or undefined while the build has no such file; the map then draws no buildings. */
export async function loadSettlements(): Promise<SettlementsFile | undefined> {
  const url = Object.values(import.meta.glob<string>('../../../data/hex/settlements-10mi.json', { query: '?url', import: 'default', eager: true }))[0];
  if (!url) return undefined;
  const f = await getJson<SettlementsFile>(url);
  if (f.meta?.format !== 'rome-settlements/1') throw new Error(`map: settlements-10mi.json has format ${String(f.meta?.format)}`);
  return f;
}

export interface Boundaries {
  /** US states, us-atlas 10m (U.S. Census cartographic boundaries). */
  states: Topology;
  /** Countries, Natural Earth 1:110m via sane-topojson; only Canada and Mexico are drawn, as context. */
  northAmerica: Topology;
}

export async function loadBoundaries(): Promise<Boundaries> {
  const [states, northAmerica] = await Promise.all([getJson<Topology>(statesUrl), getJson<Topology>(northAmericaUrl)]);
  return { states, northAmerica };
}

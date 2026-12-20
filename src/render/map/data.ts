// Loads the map's data: the three committed hex grids (data/hex/, written by the pipeline) and the
// boundary files the pipeline used. Everything is fetched as a static asset, so none of it is in the
// battle's bundle and a grid is only downloaded when its size is picked.
import type { HexGridFile } from '../../shared/hexmap';
import type { Topology } from './topo';
import grid15Url from '../../../data/hex/grid-15mi.json?url';
import grid20Url from '../../../data/hex/grid-20mi.json?url';
import grid30Url from '../../../data/hex/grid-30mi.json?url';
import grid40Url from '../../../data/hex/grid-40mi.json?url';
import statesUrl from 'us-atlas/states-10m.json?url';
import northAmericaUrl from 'sane-topojson/dist/north-america_110m.json?url';

export type HexSize = 15 | 20 | 30 | 40;
/** Sizes on the toggle. 15 was added for Eric's review (Dec 20); src/shared/hexmap.ts still lists the pipeline's original three. */
export const MAP_HEX_SIZES: readonly HexSize[] = [15, 20, 30, 40];
const GRID_URLS: Record<HexSize, string> = { 15: grid15Url, 20: grid20Url, 30: grid30Url, 40: grid40Url };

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

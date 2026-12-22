// What every map layer shares. Each layer is its own module and owns its meshes, so later spirals
// (battlefields, rivers, resources) add a file here instead of growing one.
import type { Material } from '@babylonjs/core/Materials/material';
import type { Scene } from '@babylonjs/core/scene';
import type { Rect } from '../camera';

/** Draw order. Babylon clears depth between rendering groups, so a higher group always draws on top. */
export const GROUP = { ground: 0, hexFill: 1, lines: 2, highlight: 3 } as const;

/**
 * Buildings leave a mark in the stencil buffer (a spare number the graphics card keeps for every
 * pixel), and lines and washes drawn later skip the marked pixels, so none crosses a roof.
 */
export const markBuildings = (m: Material): void => { m.stencil.enabled = true; };
export const skipBuildings = (m: Material | null): void => {
  if (!m) return;
  m.stencil.enabled = true; m.stencil.funcMask = 1;
  m.stencil.func = m.stencil.backFunc = 0x0205; // draw where the mark is not there
  m.stencil.opStencilDepthPass = m.stencil.backOpStencilDepthPass = 0x1e00; // and leave the mark alone
};

export interface MapContext {
  scene: Scene;
  /** Longitude and latitude (degrees) to world x, z (km east and north of 40N 118W). */
  toWorld: (lon: number, lat: number) => [number, number];
  /** The ground plane's extent in world km. */
  rect: Rect;
  /** Phone-sized screen: smaller textures and a coarser relief mesh. */
  small: boolean;
  /** Drawn ground height (world km, exaggerated) at world x, z, so lines and labels lie on the relief. */
  groundY: (x: number, z: number) => number;
  /** Real height, metres above sea level, at world x, z. */
  metresAt: (x: number, z: number) => number;
  isSea: (x: number, z: number) => boolean;
}

export interface MapLayer {
  setVisible(on: boolean): void;
  dispose(): void;
}

/** US state FIPS codes for the five map states. */
export const FIVE_FIPS: Record<string, string> = { '06': 'CA', '41': 'OR', '53': 'WA', '32': 'NV', '16': 'ID' };

/**
 * Playable land outside the five states (Eric, Dec 21, issue #179): Vancouver Island and the Gulf
 * Islands south of the 49th parallel, region code VI in the grid files. The lon/lat box matches
 * pipeline/grid.py; on the relief it is cut to land by the heightmap's own coastline, and every
 * land pixel in it that is not one of the five states is British Columbia.
 */
export const VI_BOX = { west: -126.5, south: 48.0, east: -123.0, north: 49.0 } as const;

/** Share of a hex in the playable regions (the grid's optional `regions` field, issue #179). */
export const regionShare = (h: { regions?: Record<string, number> } | object): number =>
  Object.values((h as { regions?: Record<string, number> }).regions ?? {}).reduce((a, b) => a + b, 0);

/** Plain draft colors (art direction comes later). */
export const COLORS = {
  sea: '#34495a',
  land: '#b3a684',
  otherLand: '#8a8574',
  stateLine: '#4a3a26',
  coastLine: '#22303b',
  label: 'rgba(58,44,26,0.7)',
};

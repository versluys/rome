// Where the fire is in a foundry and a forge, and where its smoke comes out (#359). The buildings themselves (crafts.ts) are
// dark inside. While one of his works, the map lights these (layers/hearths.ts), and when it stands still nothing burns.
// No Babylon here, so tests can run it.
import type { CraftPart } from './kit';
import type { P3 } from './solid';

/** A chimney's mouth. `k`: how thick its smoke is. `sooty`: the dark smoke of charcoal and ore, or the pale one of a smith's hearth. */
export interface Flue { readonly at: P3; readonly k: number; readonly sooty: boolean }
/** Something that glows: an opening that faces south, or what lies open to the sky (`up`). Half its width and half its height. `soft`: only the light it throws, with no bright heart. */
export interface Ember { readonly at: P3; readonly w: number; readonly h: number; readonly up?: true; readonly soft?: true }
export interface Hearth { readonly flues: readonly Flue[]; readonly embers: readonly Ember[] }

/** The furnaces of a foundry: middle, radius, height. The third is what the second level adds. */
export const FURNACES = [[0.5, 0.34, 0.39, 1.14], [-0.3, -0.02, 0.3, 0.86]] as const, THIRD = [0.84, -0.3, 0.23, 0.72] as const;
/** The great stack of a larger foundry, and the chimneys of a forge. */
export const STACK = [0.98, 0.64, 0.13, 1.72] as const, CHIMNEY = [0.49, 0.42, 1.2] as const, CHIMNEY2 = [-0.6, 0.44, 1.5] as const;
/** Molds in the casting floor of a larger foundry, filled with metal. */
export const MOLDS: readonly (readonly [number, number])[] = [[-0.16, -0.66], [0.02, -0.66], [0.2, -0.66], [-0.16, -0.48], [0.02, -0.48], [0.2, -0.48]];

const furnace = ([x, z, r, h]: readonly [number, number, number, number]): Ember[] => [
  { at: [x, 0.02 + h * 0.17, z - r * 1.09], w: r * 0.36, h: h * 0.16 }, { at: [x, h + 0.035, z], w: r * 0.42, h: r * 0.42, up: true },
  { at: [x, 0.065, z - r * 1.75], w: r * 1.15, h: r * 0.8, up: true, soft: true },
];
export const HEARTHS: Readonly<Partial<Record<CraftPart, Hearth>>> = {
  foundry: { embers: FURNACES.flatMap(furnace), flues: [{ at: [0.5, 1.14, 0.34], k: 1, sooty: true }, { at: [-0.3, 0.86, -0.02], k: 0.66, sooty: true }] },
  foundry2: { embers: [...furnace(THIRD), ...MOLDS.map(([x, z]): Ember => ({ at: [x, 0.082, z], w: 0.062, h: 0.055, up: true })), { at: [0.02, 0.075, -0.57], w: 0.42, h: 0.3, up: true, soft: true }], flues: [{ at: [STACK[0], STACK[3], STACK[1]], k: 1.15, sooty: true }] },
  forge: { embers: [{ at: [-0.22, 0.17, 0.065], w: 0.17, h: 0.11 }, { at: [-0.22, 0.06, -0.1], w: 0.42, h: 0.22, up: true, soft: true }], flues: [{ at: [CHIMNEY[0], CHIMNEY[2], CHIMNEY[1]], k: 0.6, sooty: false }] },
  forge2: { embers: [{ at: [-0.63, 0.17, -0.235], w: 0.1, h: 0.1 }, { at: [-0.63, 0.06, -0.38], w: 0.26, h: 0.18, up: true, soft: true }], flues: [{ at: [CHIMNEY2[0], CHIMNEY2[2], CHIMNEY2[1]], k: 0.72, sooty: false }] },
};

/** One billow of smoke at a moment of its way, 0 to 1: where it is from the mouth, how large it is, and how pale it has become. The west wind takes it. */
export function billow(t: number, k: number, sway: number): { readonly x: number; readonly y: number; readonly z: number; readonly r: number; readonly pale: number } {
  const q = t * t, out = Math.min(1, t / 0.1), end = Math.min(1, (1 - t) / 0.28);
  return { x: k * (0.02 + 0.22 * t + 0.62 * q), y: k * (0.04 + 1.65 * t), z: k * 0.07 * Math.sin(t * 9 + sway), r: k * (0.14 + 0.29 * t) * (0.35 + 0.65 * out) * end * (2 - end), pale: t };
}

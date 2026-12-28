// The people on the ships (#379), near and far. A man near by is put together from his tunic, which has the color of his navy, his
// bare parts with helmet or cap, and his arms, which move. Far off he is one simple shape.
import type { Scene } from '@babylonjs/core/scene';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { chain, Geo, rotY, surface, TAU, translate, type V3 } from '../style/hero/geom';
import { box, disc, hx, lit, spar, spike, type C } from '../style/ships/build';
import { plainSkin, skinned } from '../style/ships/skin';

const SKIN = hx('#b58566'), BRONZE = hx('#c98f3c'), HELM = hx('#a98a55'), STEEL = hx('#ccd0d6'), LEATHER = hx('#5b3d28'), PINE = hx('#b98e5c'), HAIR = hx('#33241a'), WHITE: V3 = [1, 1, 1];
type Ring = readonly [rx: number, y: number, rz: number, light?: number];
/** A round body from rings, each its half width, height and half depth. */
const body = (g: Geo, rings: readonly Ring[], n: number, c: readonly [number, number, number], at: V3 = [0, 0, 0]): void => {
  const k = rings.length - 1; surface(g, n, k, (u, v) => { const r = rings[Math.round(v * k)]!, a = u * TAU; return [at[0] + Math.cos(a) * r[0], at[1] + r[1], at[2] + Math.sin(a) * r[2]]; }, { closedU: true, col: (_u, v) => lit(c, rings[Math.round(v * k)]![3] ?? 1) });
};
function legs(g: Geo): void { for (const e of [1, -1]) { spar(g, [e * 0.11, 0.05, 0.02 * e], [e * 0.10, 0.70, 0], 0.055, 0.085, SKIN, 5); box(g, 0.11, 0.09, 0.24, translate(e * 0.11, 0.05, 0.05), LEATHER); } }
const head = (g: Geo): void => { body(g, [[0.055, 1.42, 0.055, 0.8], [0.06, 1.50, 0.065, 0.85], [0.105, 1.56, 0.12], [0.115, 1.66, 0.13, 1.05], [0.09, 1.76, 0.10], [0.02, 1.80, 0.02]], 7, SKIN); };

export interface Figures { /** Colored for each man. */ readonly tunic: Mesh; readonly shield: Mesh; readonly far: Mesh; /** With their own colors. */ readonly marine: Mesh; readonly sailor: Mesh; /** From the right shoulder: a sword held out, and a spear at rest. */ readonly sword: Mesh; readonly spear: Mesh; /** From between the shoulders: both arms on a rope. */ readonly pull: Mesh; /** On his bench, both hands on the oar; he sits at the origin and looks along +z. */ readonly rowers: readonly Mesh[] }
/** Where the arms turn. */
export const SHOULDER: V3 = [0.25, 1.34, 0], CHEST: V3 = [0, 1.32, 0];
/** `rowers`: the color of the tunics of each side's rowers. */
export function figures(scene: Scene, rowers: readonly C[]): Figures {
  const make = (name: string, light: number, f: (g: Geo) => void): Mesh => { const g = new Geo(); f(g); const m = skinned(scene, name, g); m.material = plainSkin(scene, name, 0.75, 0, light * 0.12); m.receiveShadows = true; return m; };
  return {
    tunic: make('man-tunic', 0.12, g => { body(g, [[0.25, 0.52, 0.20, 0.72], [0.22, 0.72, 0.17, 0.85], [0.18, 0.95, 0.13, 0.8], [0.23, 1.20, 0.16], [0.25, 1.36, 0.14, 1.05], [0.08, 1.45, 0.08, 1.05]], 8, WHITE); for (const e of [1, -1]) spar(g, [e * 0.22, 1.36, 0], [e * 0.31, 1.13, 0.03], 0.085, 0.075, WHITE, 5); }),
    shield: make('man-shield', 0.14, g => { disc(g, [-0.24, 1.05, 0.30], [1, 0, 0], [0, 1, 0], [0, 0, 1], () => 0.42, 0.09, WHITE, [0.55, 0.55, 0.55], 14); surface(g, 10, 1, (u, v) => [-0.24 + Math.cos(u * TAU) * 0.4 * v, 1.05 + Math.sin(u * TAU) * 0.4 * v, 0.28], { closedU: true, inside: [-0.24, 1.05, 1], col: () => [0.5, 0.42, 0.34] }); }),
    marine: make('man-marine', 0.10, g => { legs(g); head(g); body(g, [[0.145, 1.695, 0.16, 0.7], [0.135, 1.72, 0.15], [0.11, 1.81, 0.12, 1.05], [0.02, 1.87, 0.02, 1.15]], 9, HELM); for (const e of [1, -1]) box(g, 0.02, 0.17, 0.09, translate(e * 0.118, 1.60, 0.035), HELM); box(g, 0.22, 0.12, 0.03, translate(0, 1.62, -0.125), HELM); box(g, 0.035, 0.13, 0.30, translate(0, 1.89, -0.02), hx('#a8342a')); body(g, [[0.205, 0.90, 0.16], [0.20, 0.99, 0.15]], 9, LEATHER); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; box(g, 0.07, 0.24, 0.02, chain(rotY(a), translate(Math.sin(a) * 0.215, 0.80, Math.cos(a) * 0.19)), LEATHER); } for (const e of [1, -1]) { spar(g, [e * 0.105, 0.14, 0.02], [e * 0.10, 0.46, 0.015], 0.066, 0.078, HELM, 6); spar(g, [e * 0.20, 1.40, 0.02], [e * 0.29, 1.33, 0.02], 0.085, 0.07, LEATHER, 6); } spar(g, [-0.29, 1.15, 0.03], [-0.24, 1.05, 0.26], 0.05, 0.04, SKIN, 4); }),
    sailor: make('man-sailor', 0.10, g => { legs(g); head(g); body(g, [[0.12, 1.66, 0.135], [0.125, 1.74, 0.14], [0.07, 1.82, 0.08], [0.01, 1.84, 0.01]], 7, HAIR); body(g, [[0.19, 0.92, 0.145], [0.19, 0.97, 0.145]], 7, LEATHER); }),
    sword: make('man-sword', 0.14, g => { spar(g, [0, 0, 0], [0.05, -0.12, 0.28], 0.06, 0.05, SKIN, 5); spar(g, [0.05, -0.12, 0.28], [0.02, 0, 0.52], 0.05, 0.04, SKIN, 5); box(g, 0.16, 0.04, 0.05, translate(0.02, 0.05, 0.54), BRONZE); spike(g, [0.02, 0.03, 0.54], [0.0, 0.62, 0.86], 0.04, STEEL, 4); }),
    spear: make('man-spear', 0.10, g => { spar(g, [0, 0, 0], [0.10, -0.26, 0.10], 0.06, 0.05, SKIN, 5); spar(g, [0.10, -0.26, 0.10], [0.08, -0.12, 0.30], 0.05, 0.04, SKIN, 5); spar(g, [0.08, -1.30, 0.30], [0.08, 0.95, 0.30], 0.02, 0.018, PINE, 4); spike(g, [0.08, 0.93, 0.30], [0.08, 1.22, 0.30], 0.045, STEEL, 4); }),
    pull: make('man-pull', 0.10, g => { for (const e of [1, -1]) { spar(g, [e * 0.24, 0.02, 0], [e * 0.20, -0.14, 0.26], 0.06, 0.05, SKIN, 5); spar(g, [e * 0.20, -0.14, 0.26], [e * 0.04, -0.04, 0.44 + 0.08 * e], 0.05, 0.04, SKIN, 5); } }),
    rowers: rowers.map((c, side) => make(`man-rower-${side}`, 0.10, g => {
      const up = -0.62; for (const e of [1, -1]) { spar(g, [e * 0.11, 0.05, 0], [e * 0.13, 0.10, 0.42], 0.09, 0.07, SKIN, 6); spar(g, [e * 0.13, 0.10, 0.42], [e * 0.12, -0.32, 0.52], 0.065, 0.05, SKIN, 6); spar(g, [e * 0.23, 0.68, 0.02], [e * 0.24, 0.48, 0.28], 0.065, 0.05, SKIN, 6); spar(g, [e * 0.24, 0.48, 0.28], [e * 0.10, 0.52, 0.58], 0.05, 0.04, SKIN, 6); }
      body(g, [[0.19, -0.02, 0.17, 0.75], [0.18, 0.22, 0.14, 0.9], [0.23, 0.52, 0.16], [0.24, 0.70, 0.14, 1.05], [0.08, 0.79, 0.08]], 9, c); body(g, [[0.055, 1.42 + up, 0.055, 0.8], [0.06, 1.50 + up, 0.065, 0.85], [0.105, 1.56 + up, 0.12], [0.115, 1.66 + up, 0.13, 1.05], [0.09, 1.76 + up, 0.10], [0.02, 1.80 + up, 0.02]], 8, SKIN); body(g, [[0.12, 1.66 + up, 0.135], [0.125, 1.74 + up, 0.14], [0.07, 1.82 + up, 0.08], [0.01, 1.84 + up, 0.01]], 8, HAIR);
    })),
    far: make('man-far', 0.16, g => { body(g, [[0.24, 0, 0.18, 0.6], [0.22, 0.7, 0.16, 0.75], [0.3, 1.3, 0.2], [0.09, 1.48, 0.09, 0.9]], 5, WHITE); body(g, [[0.11, 1.48, 0.12, 0.85], [0.15, 1.66, 0.15, 1.1], [0.06, 1.84, 0.06, 1.1]], 5, [0.95, 0.86, 0.72]); }),
  };
}

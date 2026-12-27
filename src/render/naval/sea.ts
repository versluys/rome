// The open water (#379): one plane whose ripples run with the wind, so that he sees where it blows without reading a word.
import type { Scene } from '@babylonjs/core/scene';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import type { Wind } from '../../naval';

/** Metres of water, and metres of one tile of ripples. */
const WIDE = 9000, TILE = 210;
/** Ripples across the wind, as a picture that repeats: `to` is where the wind blows to. */
export function ripples(size: number, to: number, force: number): Uint8Array {
  // Whole waves on a tile, so that the edges meet. Those that lie across the wind count most.
  const waves: [number, number, number, number][] = [];
  let roll = 7; const dice = (): number => { roll = (roll * 16807) % 2147483647; return roll / 2147483647; }; // every wave begins somewhere else, or they would all pile up in one place
  for (let u = -16; u <= 16; u++) for (let v = 0; v <= 16; v++) { const n = Math.hypot(u, v); if (n < 3 || n > 16 || (!v && u < 0)) continue; const k = Math.abs(Math.sin(to) * u / n + Math.cos(to) * v / n); waves.push([u, v, Math.pow(k, 4) / n * (0.4 + 0.6 * dice()), dice() * Math.PI * 2]); }
  const h = new Float32Array(size * size); let top = 1e-6;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { let s = 0; for (const [u, v, a, p] of waves) s += a * Math.sin((u * x + v * y) / size * Math.PI * 2 + p); h[y * size + x] = s; top = Math.max(top, Math.abs(s)); }
  const out = new Uint8Array(size * size * 4), strong = 0.10 + 0.16 * force;
  for (let i = 0; i < h.length; i++) { const t = h[i]! / top, crest = Math.max(0, t - 0.55) * 1.5 * force, l = 0.80 + strong * t + crest * 0.5; out[i * 4] = Math.min(255, 255 * (l + crest * 0.25)); out[i * 4 + 1] = Math.min(255, 255 * l); out[i * 4 + 2] = Math.min(255, 255 * l); out[i * 4 + 3] = 255; }
  return out;
}
export function createSea(scene: Scene, wind: Wind): (seconds: number) => void {
  const g = CreateGround('sea', { width: WIDE, height: WIDE }, scene), m = new StandardMaterial('sea', scene), size = 256;
  const t = RawTexture.CreateRGBATexture(ripples(size, wind.to, wind.force), size, size, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE; t.uScale = t.vScale = WIDE / TILE; t.anisotropicFilteringLevel = 4;
  m.diffuseTexture = t; m.diffuseColor = new Color3(0.20, 0.42, 0.52); m.specularColor = new Color3(0.08, 0.08, 0.08); m.specularPower = 40;
  g.material = m; g.isPickable = false;
  const pace = (1.5 + 5 * wind.force) / WIDE;
  return s => { t.uOffset = -Math.sin(wind.to) * pace * s; t.vOffset = -Math.cos(wind.to) * pace * s; };
}

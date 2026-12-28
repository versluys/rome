// What the warships of the naval battle are made of (#379): planks, decks, painted and plain timber, bronze and linen, each with its
// grain, its relief and its shine. Eric, Dec 27: "I want to see much better renderings of the ships. Even if it means we are
// redesigning the ships overall." The pictures are worked out in code, like those of the hero soldiers; nothing is downloaded. They are
// gray: the color of a piece sits in its vertices, so one picture serves every navy. U runs along the grain, V across, both in metres.
import type { Scene } from '@babylonjs/core/scene';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Constants } from '@babylonjs/core/Engines/constants';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import type { Geo } from '../hero/geom';
import type { FactionId } from '../types';
import { fbm, metalTex, normalMap, paint, type MatTex, type Tex } from '../hero/textures';
import { sailPicture } from './sail';
import type { Skin } from './shapes';

const roll = (a: number, b: number): number => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const step = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Noise drawn out along U, as grain is. */
function grain(size: number, across: number, long: number, oct: number, seed: number): Float32Array {
  const n = fbm(size, across, oct, seed, long), out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) out[y * size + x] = n[x * size + y]!;
  return out;
}
/** Boards side by side: `rows` of them in a tile, with their seams, the joints between two boards, and the heads of the nails. */
export function boards(size: number, rows: number, seed: number, worn: number): MatTex {
  const fine = grain(size, 64, 20, 3, seed), broad = grain(size, 16, 8, 3, seed + 7), blot = fbm(size, 5, 4, seed + 13), h = new Float32Array(size * size), lum = new Float32Array(size * size), low = new Float32Array(size * size), FRAMES = 5;
  for (let y = 0; y < size; y++) {
    const r = Math.floor(y / size * rows), f = y / size * rows - r, seam = Math.min(f, 1 - f) * size / rows, off = Math.floor(roll(r, seed) * size), tone = roll(r, seed + 3), joint = Math.floor(roll(r, seed + 5) * size);
    for (let x = 0; x < size; x++) {
      const i = y * size + x, x2 = (x + off) % size, g = fine[y * size + x2]!, b = broad[y * size + x2]!, dj = Math.min((x - joint + size) % size, (joint - x + size) % size);
      const px = size / 512, gap = 1 - step(0.4 * px, 2.0 * px, Math.min(seam, dj * 1.6)), round = step(0, 7 * px, Math.min(seam, dj));
      const nx = (x / size * FRAMES) % 1 - 0.5, dy = Math.min(Math.abs(f - 0.2), Math.abs(f - 0.8)) * size / rows, dn = Math.hypot(nx * size / FRAMES, dy), nail = 1 - step(1.2 * px, 2.4 * px, dn), rust = 1 - step(2 * px, 9 * px, Math.hypot(nx * size / FRAMES * 1.6, dy * 0.8));
      h[i] = round * 1.1 - gap * 1.6 + (g - 0.5) * 1.0 + (b - 0.5) * 0.8 + nail * 0.5; low[i] = gap;
      lum[i] = (0.80 + 0.20 * (tone - 0.5) + 0.42 * (g - 0.5) + 0.34 * (b - 0.5) + worn * 0.5 * (blot[i]! - 0.5)) * (1 - 0.5 * gap) * (1 - 0.22 * rust) * (1 - 0.35 * nail);
    }
  }
  return {
    albedo: paint(size, (_x, y, i) => { const w = (roll(Math.floor(y / size * rows), seed + 9) - 0.5) * 0.06, l = lum[i]!; return [l * (1 + w), l, l * (1 - w)]; }), normal: normalMap(h, size, 1.5 * size / 512),
    orm: paint(size, (_x, _y, i) => [1 - 0.6 * low[i]!, Math.min(1, 0.60 + 0.30 * (1 - lum[i]!) + 0.16 * blot[i]!), 0]),
  };
}
/** One balk of timber, or a painted one: fine grain, a few cracks, corners rubbed bare. */
export function timber(size: number, seed: number): MatTex {
  const fine = grain(size, 48, 16, 3, seed), broad = grain(size, 7, 5, 3, seed + 3), blot = fbm(size, 6, 4, seed + 11), h = new Float32Array(size * size);
  for (let i = 0; i < h.length; i++) h[i] = (fine[i]! - 0.5) * 1.3 + (broad[i]! - 0.5) * 0.8 - 1.8 * step(0.70, 0.78, fine[i]!) * step(0.52, 0.62, broad[i]!);
  return { albedo: paint(size, (_x, _y, i) => { const l = 0.86 + 0.40 * (fine[i]! - 0.5) + 0.26 * (broad[i]! - 0.5) + 0.20 * (blot[i]! - 0.5) - 0.3 * step(0.70, 0.78, fine[i]!) * step(0.52, 0.62, broad[i]!); return [l, l * 0.99, l * 0.97]; }), normal: normalMap(h, size, 1.6 * size / 512), orm: paint(size, (_x, _y, i) => [1, 0.58 + 0.34 * blot[i]!, 0]) };
}
/** Woven cloth with soft creases. */
export function linen(size: number, seed: number): MatTex {
  const crease = fbm(size, 4, 4, seed), blot = fbm(size, 3, 3, seed + 5), n = size / 4, h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const u = x / size * n, v = y / size * n, over = (Math.floor(u) + Math.floor(v)) % 2; h[y * size + x] = 0.10 * (over ? Math.sin(Math.PI * (u % 1)) : Math.sin(Math.PI * (v % 1))) + 3.2 * crease[y * size + x]!; }
  return { albedo: paint(size, (_x, _y, i) => { const l = 0.92 + 0.10 * (crease[i]! - 0.5) - 0.12 * blot[i]! + 0.05 * h[i]! / 3; return [l, l * 0.99, l * 0.96]; }), normal: normalMap(h, size, 1.3), orm: paint(size, () => [1, 0.88, 0]) };
}

/** Metres a tile covers. */
const TILE: Readonly<Record<Skin, number>> = { plank: 2.2, deck: 2.0, timber: 1.1, metal: 0.9, linen: 0.8 };
const made = new Map<string, MatTex>();
const texOf = (k: Skin, size: number): MatTex => { const id = `${k}${size}`; let t = made.get(id); if (!t) { t = k === 'plank' ? boards(size, 8, 5, 0.55) : k === 'deck' ? boards(size, 9, 31, 0.35) : k === 'timber' ? timber(size / 2, 17) : k === 'metal' ? metalTex(size / 2, [0.96, 0.96, 0.96], [0.42, 0.36, 0.30], [0.22, 0.5], 1, 25, 0.35) : linen(size / 2, 43); made.set(id, t); } return t; };
function raw(scene: Scene, t: Tex, color: boolean, tile: number): RawTexture {
  const r = RawTexture.CreateRGBATexture(t.data, t.size, t.size, scene, true, false, Constants.TEXTURE_TRILINEAR_SAMPLINGMODE);
  r.gammaSpace = color; r.anisotropicFilteringLevel = 8; r.wrapU = r.wrapV = Constants.TEXTURE_WRAP_ADDRESSMODE; r.uScale = r.vScale = 1 / tile; return r;
}
function wears(m: PBRMaterial, scene: Scene, t: MatTex, tile: number): PBRMaterial {
  m.albedoTexture = raw(scene, t.albedo, true, tile); m.bumpTexture = raw(scene, t.normal, false, tile); m.metallicTexture = raw(scene, t.orm, false, tile);
  m.useAmbientOcclusionFromMetallicTextureRed = m.useRoughnessFromMetallicTextureGreen = m.useMetallnessFromMetallicTextureBlue = true; m.useRoughnessFromMetallicTextureAlpha = false; m.metallic = 1; m.roughness = 1; return m;
}
/** The material of a kind of stuff, one for the whole fleet. `size`: pixels of its pictures, 256 on a phone and 512 elsewhere. */
export function skinOf(scene: Scene, k: Skin, size: number): PBRMaterial {
  const name = `skin-${k}`, had = scene.getMaterialByName(name) as PBRMaterial | null; if (had) return had;
  const m = wears(new PBRMaterial(name, scene), scene, texOf(k, size), TILE[k]); if (k === 'linen') lets(m);
  return m;
}
/** Cloth is seen from both sides, and the sun shines through it a little. */
function lets(m: PBRMaterial): void { m.backFaceCulling = false; m.twoSidedLighting = true; m.subSurface.isTranslucencyEnabled = true; m.subSurface.translucencyIntensity = 0.38; m.subSurface.legacyTranslucency = true; /* the light that comes through has the color of the cloth */ m.subSurface.tintColor = new Color3(1, 0.94, 0.82); }
/** The sail as it hangs there: sewn from breadths of cloth, strengthened where the bands of the reefs run, and stained by weather. */
export function weathered(t: Tex): Tex {
  const n = t.size, data = new Uint8Array(t.data), blot = fbm(n, 5, 4, 61), run = grain(n, 40, 3, 3, 67), WIDE = 9;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const f = x / n * WIDE, seam = Math.min(f % 1, 1 - f % 1) * n / WIDE, r = y / n * 5, reef = Math.abs((r % 1) - 0.5) * n / 5, breadth = roll(Math.floor(f), 71) - 0.5, i = (y * n + x) * 4, drip = run[x * n + y]!;
    const k = (1 + 0.07 * breadth) * (0.86 + 0.22 * blot[i / 4]!) * (1 - 0.16 * Math.max(0, drip - 0.5) * 2) * (seam < 1.2 ? 0.74 : seam < 3 ? 1.05 : 1) * (Math.abs(reef - n * 0.011) < 0.8 ? 0.78 : reef < n * 0.011 ? 1.04 : 1) * (1 - 0.18 * step(0.82, 1, y / n));
    for (let c = 0; c < 3; c++) data[i + c] = Math.max(0, Math.min(255, data[i + c]! * k * (c === 2 ? 0.97 : 1)));
  }
  return { ...t, data };
}
/** A faction's sail: linen with its device. */
export function sailSkin(scene: Scene, faction: FactionId, size: number): PBRMaterial {
  const name = `skin-sail-${faction}`, had = scene.getMaterialByName(name) as PBRMaterial | null; if (had) return had;
  const m = new PBRMaterial(name, scene), pic = raw(scene, weathered(sailPicture('span_galley', size, faction)), true, 1), cloth = texOf('linen', size); pic.wrapU = pic.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
  m.albedoTexture = pic; m.bumpTexture = raw(scene, cloth.normal, false, 0.12); m.metallic = 0; m.roughness = 0.9; lets(m); return m;
}
/** Plain color with a shine, for what is too small to have a grain: people, arms, ropes, hooks. */
export function plainSkin(scene: Scene, name: string, rough = 0.8, metal = 0, glow = 0): PBRMaterial { const m = new PBRMaterial(name, scene); m.metallic = metal; m.roughness = rough; if (glow) m.emissiveColor = new Color3(glow, glow, glow); return m; }

/** One mesh from a shape. The colors were chosen by eye, and the light is worked out with true ones. */
export function skinned(scene: Scene, name: string, g: Geo): Mesh {
  const m = new Mesh(name, scene), vd = new VertexData(), col = new Float32Array(g.verts * 4);
  for (let i = 0; i < g.verts; i++) { for (let k = 0; k < 3; k++) col[i * 4 + k] = Math.pow(g.col[i * 3 + k]!, 2.2); col[i * 4 + 3] = 1; }
  vd.positions = g.pos; vd.normals = g.nrm; vd.colors = col; vd.uvs = g.uv; vd.indices = g.idx; vd.applyToMesh(m);
  m.hasVertexAlpha = false; m.isPickable = false; m.alwaysSelectAsActiveMesh = true; return m;
}

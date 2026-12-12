// PBR materials for the hero soldiers (issue #73). Owned by the Art agent.
// Each material slot gets procedural albedo, normal and ORM maps from textures.ts. UVs are in metres,
// so `tile` (metres per texture repeat) sets the texture density on every part alike.
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Constants } from '@babylonjs/core/Engines/constants';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import type { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { Scene } from '@babylonjs/core/scene';
import type { MatKey } from './model';
import { clothTex, eyeTex, hairTex, hexc, leatherTex, mailTex, metalTex, shieldClans, shieldRiver, skinTex, woodTex } from './textures';
import type { C3, MatTex, Tex } from './textures';

export type Faction = 'rr' | 'hc';

// Faction identities from palettes.ts (River Republic: cobalt, linen, bronze; Highland Clans: saffron,
// bone, oxblood), taken a little deeper and less saturated for physically based lighting.
export const HERO_COLORS = {
  rr: { tunic: '#2a4cb0', linen: '#e6dfcc', crest: '#2546a8', skin: '#b67a58', hair: '#2e2018', iris: '#4a3322', leather: '#5a3a22', cloak: '#1e3576' },
  hc: { tunic: '#e0a028', linen: '#e9dcb8', crest: '#b8401c', skin: '#d29a76', hair: '#9a4a1e', iris: '#5d7a8c', leather: '#6a4426', cloak: '#d99a22' },
} as const;

interface Spec { tex: () => MatTex; tile: number; setup?: (m: PBRMaterial) => void }

function specs(f: Faction, size: number): Record<MatKey, Spec> {
  const C = HERO_COLORS[f], s = size, half = Math.max(128, size / 2);
  const ox = hexc('#6e1f18'), sa = hexc('#e2a32a'), moss = hexc('#3d4a2a'), dk = hexc('#2a2118');
  const cloth = (m: PBRMaterial, sheen: C3) => { m.sheen.isEnabled = true; m.sheen.color = new Color3(...sheen); m.sheen.intensity = 0.18; m.sheen.roughness = 0.6; };
  return {
    skin: { tex: () => skinTex(s, hexc(C.skin), 11), tile: 0.12, setup: m => { m.subSurface.isTranslucencyEnabled = true; m.subSurface.translucencyIntensity = 0.12; m.subSurface.tintColor = new Color3(1, 0.35, 0.25); } },
    eye: { tex: () => eyeTex(256, hexc(C.iris), 5), tile: 1, setup: m => { m.clearCoat.isEnabled = true; m.clearCoat.intensity = 1; m.clearCoat.roughness = 0.02; } },
    iron: { tex: () => metalTex(s, hexc('#9a9ca2'), hexc('#4a4640'), [0.28, 0.5], 1, 21, 0.6), tile: 0.3 },
    steel: { tex: () => metalTex(s, hexc('#b8bcc4'), hexc('#6b6e74'), [0.16, 0.34], 1, 23, 0.25), tile: 0.5 },
    bronze: { tex: () => metalTex(s, hexc('#e6b46c'), hexc('#7a5228'), [0.16, 0.38], 1, 25, 0.5), tile: 0.25 },
    gold: { tex: () => metalTex(half, hexc('#f2c45a'), hexc('#a8782c'), [0.14, 0.3], 1, 27, 0.5), tile: 0.15 },
    scale: { tex: () => metalTex(half, hexc('#e2b066'), hexc('#6e4a22'), [0.18, 0.4], 1, 29, 0.4), tile: 0.05 },
    mail: { tex: () => mailTex(s, 31), tile: 0.11 },
    leather: { tex: () => leatherTex(s, hexc(C.leather), 33), tile: 0.2 },
    leatherDark: { tex: () => leatherTex(half, hexc('#2e2016'), 35), tile: 0.2 },
    wood: { tex: () => woodTex(s, hexc('#7a5634'), 37), tile: 0.4 },
    shaft: { tex: () => woodTex(half, hexc('#8c6a44'), 39), tile: 0.3 },
    bone: { tex: () => woodTex(half, hexc('#d8cdb0'), 41), tile: 0.15 },
    tunic: { tex: () => clothTex(s, hexc(C.tunic), 43), tile: 0.09, setup: m => cloth(m, [0.5, 0.6, 1]) },
    linen: { tex: () => clothTex(half, hexc(C.linen), 45), tile: 0.06, setup: m => cloth(m, [1, 1, 1]) },
    cloak: f === 'hc'
      ? { tex: () => clothTex(s, sa, 47, { sett: [[sa, 10], [ox, 3], [sa, 2], [dk, 1], [sa, 6], [moss, 4]], scale: 2 }), tile: 0.42, setup: m => cloth(m, [1, 0.8, 0.5]) }
      : { tex: () => clothTex(s, hexc(C.cloak), 49), tile: 0.12, setup: m => cloth(m, [0.6, 0.7, 1]) },
    trousers: { tex: () => clothTex(s, ox, 51, { sett: [[ox, 8], [dk, 2], [ox, 3], [sa, 1], [ox, 3], [moss, 3]], scale: 2 }), tile: 0.3, setup: m => cloth(m, [1, 0.6, 0.5]) },
    hair: { tex: () => hairTex(half, hexc(C.hair), hexc(f === 'hc' ? '#d08a48' : '#4a3426'), 53), tile: 0.08, setup: m => { m.sheen.isEnabled = true; m.sheen.intensity = 0.25; } },
    crest: { tex: () => hairTex(half, hexc(C.crest), hexc(f === 'hc' ? '#e07a3a' : '#5a7ae0'), 55), tile: 0.12, setup: m => { m.sheen.isEnabled = true; m.sheen.intensity = 0.3; } },
    cord: { tex: () => leatherTex(half, hexc('#8a6a42'), 57), tile: 0.05 },
    shieldFace: { tex: () => (f === 'rr' ? shieldRiver(Math.max(512, s * 2), 1.7, 59) : shieldClans(Math.max(512, s * 2), 1.95, 61)), tile: 1 },
    shieldBack: { tex: () => leatherTex(s, hexc('#5c4630'), 63), tile: 0.35 },
  };
}

const texCache = new WeakMap<Scene, Map<string, RawTexture>>();
function raw(scene: Scene, key: string, t: Tex, srgb: boolean, tile: number): Texture {
  let c = texCache.get(scene);
  if (!c) { c = new Map(); texCache.set(scene, c); }
  let r = c.get(key);
  if (!r) {
    r = RawTexture.CreateRGBATexture(t.data, t.size, t.size, scene, true, false, Constants.TEXTURE_TRILINEAR_SAMPLINGMODE);
    r.gammaSpace = srgb;
    r.anisotropicFilteringLevel = 8;
    r.wrapU = r.wrapV = Constants.TEXTURE_WRAP_ADDRESSMODE;
    c.set(key, r);
  }
  const k = r.clone(); // per-material tiling
  k.uScale = k.vScale = 1 / tile;
  return k;
}

/** Build the PBR material for one slot. `size` is the texture size (512 on phones, 1024 on desktop). */
export function heroMaterial(scene: Scene, f: Faction, key: MatKey, size: number): PBRMaterial {
  const sp = specs(f, size)[key];
  const shared = ['iron', 'steel', 'bronze', 'gold', 'scale', 'mail', 'leatherDark', 'wood', 'shaft', 'bone', 'trousers', 'cord', 'shieldBack'].includes(key);
  const id = (shared ? 'x' : f) + ':' + key + ':' + size;
  const memo = texMemo.get(id) ?? sp.tex();
  texMemo.set(id, memo);
  const m = new PBRMaterial(`hero-${f}-${key}`, scene);
  m.albedoTexture = raw(scene, id + ':a', memo.albedo, true, sp.tile);
  m.bumpTexture = raw(scene, id + ':n', memo.normal, false, sp.tile);
  m.metallicTexture = raw(scene, id + ':o', memo.orm, false, sp.tile);
  m.useAmbientOcclusionFromMetallicTextureRed = true;
  m.useRoughnessFromMetallicTextureAlpha = false; // Babylon defaults to alpha, which would override green
  m.useRoughnessFromMetallicTextureGreen = true;
  m.useMetallnessFromMetallicTextureBlue = true;
  m.metallic = 1; m.roughness = 1;
  m.useRadianceOverAlpha = false;
  m.backFaceCulling = true;
  if (key === 'cloak' || key === 'tunic' || key === 'crest' || key === 'hair' || key === 'linen') { m.backFaceCulling = false; m.twoSidedLighting = true; }
  sp.setup?.(m);
  return m;
}
const texMemo = new Map<string, MatTex>();

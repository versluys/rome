// Loads the baked troop figures and turns them into Babylon meshes that move (#201, #207).
// Owned by the Art agent. Render calls loadTroops() with the figures it is going to draw, then troopMesh() per
// figure and level, and gives every man four numbers for his pose (`anim`) and four for his dirt (`dirt`).
import type { Scene } from '@babylonjs/core/scene';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Constants } from '@babylonjs/core/Engines/constants';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import { decode } from './format';
import type { LodMesh } from './format';
import { motionTable } from './motion';
import type { MotionTable } from './motion';
import { CREW_BONES } from './rig';
import { FIGURES, troop } from './roster';
import type { FigureId } from './roster';

/** Where each figure's file is. Only the addresses are in the program. */
const URLS = import.meta.glob<string>('../../../../assets/troops/troop-*.bin', { query: '?url', import: 'default', eager: true });
const data = new Map<string, LodMesh[]>(), coming = new Map<FigureId, Promise<boolean>>();

/** Two tries: one lost answer on a phone should not put a whole army in boxes. */
async function fetched(url: string): Promise<ArrayBuffer> {
  for (let left = 1; ; left--) try { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} for ${url}`); return await r.arrayBuffer(); } catch (e) { if (!left) throw e; }
}
/** Fetch one figure, and the figure whose shape it shares. Whoever asks again gets the same answer, and one that failed is tried again. */
function load(id: FigureId): Promise<boolean> {
  let p = coming.get(id);
  if (!p) {
    const like = troop(id).like as FigureId | undefined, shape = like ? load(like) : true;
    p = (async () => {
      const buf = await fetched(URLS[`../../../../assets/troops/troop-${id}.bin`]!);
      if (!await shape) return false;
      data.set(id, decode(buf, k => data.get(k))[id]!); return true;
    })().catch(e => { console.warn(`the figure ${id} did not load`, e); return false; }).then(ok => { if (!ok) coming.delete(id); return ok; });
    coming.set(id, p);
  }
  return p;
}
/**
 * Fetch these figures, or all of them. One that is here already is not fetched again. Returns false if any of
 * them cannot be loaded; the caller then keeps the box figures.
 */
export async function loadTroops(ids: readonly FigureId[] = FIGURES): Promise<boolean> { return (await Promise.all(ids.map(load))).every(Boolean); }
export const LODS = 3;

const tables = new Map<FigureId, MotionTable>();
/** Every motion of a figure, worked out the first time it is asked for. */
export function motionOf(id: FigureId): MotionTable { let t = tables.get(id); if (!t) { t = motionTable(id); tables.set(id, t); } return t; }

/**
 * Bends the figure. The motion table is a texture: one row per frame, three texels per bone (a 3 by 4
 * matrix). `anim` holds two rows and how far to blend from the first to the second, for the upper body
 * and for the legs, so a man can strike while he walks. Each point follows up to three bones.
 */
class MotionPlugin extends MaterialPluginBase {
  tex: RawTexture | null = null;
  /** `crew`: the bones past a man's own are his machine, and go with his upper body (#359). A horse's go with the legs. */
  constructor(m: StandardMaterial, private readonly crew = false) { super(m, 'TroopMotion', 190, { TROOPMOTION: false, TROOPCREW: false }); this._enable(true); }
  override getClassName(): string { return 'MotionPlugin'; }
  override prepareDefines(d: Record<string, unknown>): void { d.TROOPMOTION = true; d.TROOPCREW = this.crew; }
  override getAttributes(a: string[]): void { a.push('bone', 'wgt', 'anim', 'dirt'); }
  override getSamplers(s: string[]): void { s.push('motion'); }
  override bindForSubMesh(u: UniformBuffer): void { if (this.tex) u.setTexture('motion', this.tex); }
  override hasTexture(t: unknown): boolean { return this.tex === t; }
  override getCustomCode(type: string): { [k: string]: string } | null {
    if (type === 'vertex') return {
      CUSTOM_VERTEX_DEFINITIONS: `
attribute vec4 bone; attribute vec4 wgt; attribute vec4 anim; attribute vec4 dirt;
uniform highp sampler2D motion;
varying vec3 vRest; varying vec4 vDirt;
void addBone(float b, float w, inout vec4 r0, inout vec4 r1, inout vec4 r2) {
  if (w <= 0.0) return;
  bool up = (b > 0.5 && b < 8.5) || (b > 14.5 && b < 16.5);
#ifdef TROOPCREW
  up = up || b > 16.5;
#else
  up = up || b > 33.5;
#endif
  float k = up ? anim.z : anim.w; int x = int(b + 0.5) * 3, ra = int(anim.x + 0.5), rb = int(anim.y + 0.5);
  if (k < 0.999) { float q = w * (1.0 - k); r0 += q * texelFetch(motion, ivec2(x, ra), 0); r1 += q * texelFetch(motion, ivec2(x + 1, ra), 0); r2 += q * texelFetch(motion, ivec2(x + 2, ra), 0); }
  if (k > 0.001) { float q = w * k; r0 += q * texelFetch(motion, ivec2(x, rb), 0); r1 += q * texelFetch(motion, ivec2(x + 1, rb), 0); r2 += q * texelFetch(motion, ivec2(x + 2, rb), 0); }
}
`,
      CUSTOM_VERTEX_UPDATE_POSITION: `
vRest = position; vDirt = dirt;
vec4 mr0 = vec4(0.0), mr1 = vec4(0.0), mr2 = vec4(0.0);
addBone(bone.x, wgt.x, mr0, mr1, mr2); addBone(bone.y, wgt.y, mr0, mr1, mr2); addBone(bone.z, wgt.z, mr0, mr1, mr2);
positionUpdated = vec3(dot(mr0, vec4(position, 1.0)), dot(mr1, vec4(position, 1.0)), dot(mr2, vec4(position, 1.0)));
`,
      CUSTOM_VERTEX_UPDATE_NORMAL: `
#ifdef NORMAL
normalUpdated = vec3(dot(mr0.xyz, normal), dot(mr1.xyz, normal), dot(mr2.xyz, normal)) + normal * 1e-5;
#endif
`,
    };
    return null;
  }
}

/**
 * Mud, blood and shine. The vertex alpha is gloss: polished surfaces reflect a simple sky (pale above,
 * earth below) tinted by their own color, and catch the sun. `dirt` is mud (0 to 1, climbing from the
 * feet), blood (0 to 1, spattered over him), a number that differs per man, so no two are stained alike,
 * and the size of his wound (0 while he lives). The stains are drawn on the model at rest, so they move with him.
 */
class SurfacePlugin extends MaterialPluginBase {
  /** `mirror`: burnished iron, that throws back the sky and the sun harder than any other unit's (the Sealed Men, #359). */
  constructor(m: StandardMaterial, private readonly mirror = false) { super(m, 'TroopSurface', 210, { TROOPSURFACE: false, TROOPMIRROR: false }); this._enable(true); }
  override getClassName(): string { return 'SurfacePlugin'; }
  override prepareDefines(d: Record<string, unknown>): void { d.TROOPSURFACE = true; d.TROOPMIRROR = this.mirror; }
  override getCustomCode(type: string): { [k: string]: string } | null {
    if (type !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `
varying vec3 vRest; varying vec4 vDirt;
float dHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float dNoise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(dHash(i), dHash(i + vec3(1,0,0)), f.x), mix(dHash(i + vec3(0,1,0)), dHash(i + vec3(1,1,0)), f.x), f.y), mix(mix(dHash(i + vec3(0,0,1)), dHash(i + vec3(1,0,1)), f.x), mix(dHash(i + vec3(0,1,1)), dHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
float troopGloss = 1.0;
`,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: `
if (vDirt.x + vDirt.y > 0.01) {
  vec3 dp = vRest + vDirt.z * vec3(3.1, 7.7, 5.3);
  float n1 = dNoise(dp * 9.0), n2 = dNoise(dp * 34.0), n = n1 * 0.62 + n2 * 0.38;
  float mud = smoothstep(0.0, 0.16, vDirt.x * 1.25 + (n - 0.55) * 0.75 - vRest.y * 0.62);
  mud = max(mud, smoothstep(0.80 - vDirt.x * 0.22, 0.86, n2 * 0.7 + n1 * 0.3) * vDirt.x);
  vec3 wet = mix(vec3(0.21, 0.150, 0.095), vec3(0.33, 0.25, 0.165), n2);
  baseColor.rgb = mix(baseColor.rgb, wet, mud * 0.90); troopGloss *= 1.0 - 0.85 * mud;
  // spatter: fine drops, thicker on the front of him
  float front = 0.45 + 0.55 * smoothstep(-0.12, 0.28, vRest.z), b1 = dNoise(dp * 21.0 + 11.0), b2 = dNoise(dp * 64.0 + 5.0);
  float drops = smoothstep(0.0, 0.05, b2 * 0.62 + b1 * 0.46 - (1.02 - vDirt.y * 0.34 * front));
  // the wound of a fallen man: soaked at the middle, run down in streaks below it
  vec3 wd = vRest - vec3(fract(vDirt.z * 3.7) * 0.24 - 0.12, 1.12 + 0.24 * fract(vDirt.z * 7.3), 0.12);
  float run = dNoise(vec3(vRest.x * 38.0, vRest.y * 3.0, vRest.z * 38.0) + vDirt.z), wr = length(wd * vec3(1.0, wd.y < 0.0 ? 0.42 : 1.1, 1.3)) + (run - 0.5) * 0.16 + (b1 - 0.5) * 0.10;
  float bl = max(drops, smoothstep(0.30 * vDirt.w + 0.02, 0.17 * vDirt.w, wr) * step(0.01, vDirt.w));
  baseColor.rgb = mix(baseColor.rgb, mix(vec3(0.20, 0.012, 0.010), vec3(0.36, 0.022, 0.016), b2), bl * 0.92); troopGloss = mix(troopGloss, 1.0, bl * 0.5);
}
`,
      CUSTOM_FRAGMENT_BEFORE_FOG: `
{
  float g = clamp(vColor.a, 0.0, 1.0) * troopGloss * ${this._material.name.startsWith('troop-dead') ? '0.4' : '1.0'};
  vec3 R = reflect(-viewDirectionW, normalW);
  float up = smoothstep(-0.12, 0.42, R.y);
  vec3 sky = mix(vec3(0.20, 0.17, 0.10), mix(vec3(1.12, 1.10, 1.02), vec3(0.72, 0.84, 1.0), smoothstep(0.3, 1.0, R.y)), up);
  float sun = pow(max(dot(R, normalize(vec3(0.42, 0.84, -0.34))), 0.0), mix(6.0, 42.0, g));
  float rim = pow(1.0 - max(dot(normalW, viewDirectionW), 0.0), 4.0) * 0.12;
  vec3 tint = mix(vec3(1.0), baseColor.rgb * 1.25, 0.94);
#ifdef TROOPMIRROR
  // a hard horizon: earth, a dark line, then a bright sky that deepens overhead; and the sun breaks on it in points
  // (seen from high up a real mirror would show only grass: the horizon is lifted with the camera, so they stay bright pillars)
  float ry = R.y + 0.62 * max(viewDirectionW.y - 0.15, 0.0);
  sky = mix(vec3(0.32, 0.31, 0.22), vec3(0.15, 0.16, 0.19), smoothstep(-0.55, -0.04, ry));
  sky = mix(sky, mix(vec3(1.46, 1.46, 1.42), vec3(0.56, 0.72, 0.98), smoothstep(0.25, 0.95, ry)), smoothstep(-0.06, 0.14, ry));
  float sd = max(dot(R, normalize(vec3(0.42, 0.84, -0.34))), 0.0);
  color.rgb = mix(color.rgb, color.rgb * 0.30 + sky * tint * 0.86, smoothstep(0.55, 0.95, g) * 0.86) + vec3(1.0, 0.97, 0.88) * g * (0.42 * pow(sd, 9.0) + 1.6 * pow(sd, 90.0));
#else
  color.rgb = mix(color.rgb, color.rgb * 0.38 + sky * tint * 0.80, g * 0.72) + tint * sun * g * 0.9 + sky * rim * (0.3 + g);
#endif
}
`,
    };
  }
}

/** Material of one figure: vertex colors, a little ambient light, its motions, dirt and shine. `dead` is dulled for corpses. */
export function troopMaterial(scene: Scene, id: FigureId, dead = false): StandardMaterial {
  const m = new StandardMaterial(`${dead ? 'troop-dead' : 'troop'}-${id}`, scene), t = motionOf(id);
  m.diffuseColor = dead ? new Color3(0.62, 0.58, 0.55) : new Color3(1, 1, 1);
  m.specularColor = Color3.Black();
  const name = `motion-${id}`, had = scene.getTextureByName(name) as RawTexture | null;
  const tex = had ?? new RawTexture(t.data, t.bones * 3, t.rows, Constants.TEXTUREFORMAT_RGBA, scene, false, false, Texture.NEAREST_SAMPLINGMODE, Constants.TEXTURETYPE_FLOAT);
  tex.name = name;
  new MotionPlugin(m, t.bones === CREW_BONES).tex = tex; new SurfacePlugin(m, !!troop(id).mirror);
  return m;
}

/** One figure at one level of detail (0 near, 2 far), facing +z with feet at y = 0, ready for thin instances. */
export function troopMesh(scene: Scene, id: FigureId, lod: number): Mesh {
  const d = data.get(id)?.[lod];
  if (!d) throw new Error(`troop figure ${id} level ${lod} is not loaded`);
  const m = new Mesh(`troop-${id}-${lod}`, scene), vd = new VertexData();
  vd.positions = d.pos; vd.normals = d.nrm; vd.colors = d.col; vd.indices = d.idx;
  vd.applyToMesh(m);
  m.setVerticesData('bone', Float32Array.from(d.bone), false, 4); m.setVerticesData('wgt', Float32Array.from(d.wgt, x => x / 255), false, 4);
  m.hasVertexAlpha = false; m.isPickable = false; m.alwaysSelectAsActiveMesh = true;
  return m;
}

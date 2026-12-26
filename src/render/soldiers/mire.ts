// The ground remembers the battle (#207): grass trodden to mud where men march and fight, and blood
// where they die. A map of the field, 1.25 m a cell, is filled from the soldiers' positions and drawn
// into the ground's own material. Noise in the shader breaks up the cells into ruts, puddles and tufts.
import type { Scene } from '@babylonjs/core/scene';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Constants } from '@babylonjs/core/Engines/constants';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';

const CELL = 1.25;
/** Seconds of sim time between uploads of the map to the graphics chip. */
const EVERY = 0.5;

class MirePlugin extends MaterialPluginBase {
  constructor(m: StandardMaterial, private readonly tex: RawTexture) { super(m, 'Mire', 215, { MIRE: false }); this._enable(true); }
  override getClassName(): string { return 'MirePlugin'; }
  override prepareDefines(d: Record<string, unknown>): void { d.MIRE = true; }
  override getSamplers(s: string[]): void { s.push('mireMap'); }
  override bindForSubMesh(u: UniformBuffer): void { u.setTexture('mireMap', this.tex); }
  override hasTexture(t: unknown): boolean { return this.tex === t; }
  override getCustomCode(type: string): { [k: string]: string } | null {
    if (type !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `
uniform sampler2D mireMap;
float mHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float mNoise(vec2 x) { vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mHash(i), mHash(i + vec2(1, 0)), f.x), mix(mHash(i + vec2(0, 1)), mHash(i + vec2(1, 1)), f.x), f.y); }
float mireWet = 0.0;
`,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: `
{
  vec2 mw = vPositionW.xz; vec4 mm = texture2D(mireMap, mw / (vec2(textureSize(mireMap, 0)) * ${CELL.toFixed(2)}) + 0.5);
  if (mm.r + mm.g > 0.004) {
    float far = clamp(1.0 - length(vEyePosition.xyz - vPositionW) / 160.0, 0.0, 1.0);
    float a = mNoise(mw * 0.9), b = mNoise(mw * 3.7 + 9.0), c = mix(0.5, mNoise(mw * 13.0 + 3.0), far), n = a * 0.42 + b * 0.36 + c * 0.22;
    float mud = smoothstep(0.30, 0.62, mm.r * 1.15 + (n - 0.5) * 0.85);
    vec3 earth = mix(vec3(0.185, 0.132, 0.085), vec3(0.36, 0.275, 0.18), clamp(n * 1.5 - 0.28 + (1.0 - mm.r) * 0.25, 0.0, 1.0));
    baseColor.rgb = mix(baseColor.rgb, earth, mud * 0.94);
    mireWet = smoothstep(0.62, 0.95, mm.r) * smoothstep(0.50, 0.36, n) * mud; // water stands in the lowest ruts
    baseColor.rgb *= 1.0 - 0.35 * mireWet;
    float bl = smoothstep(0.40, 0.66, mm.g * 1.1 + (b * 0.55 + c * 0.45 - 0.5) * 0.75);
    baseColor.rgb = mix(baseColor.rgb, mix(vec3(0.17, 0.018, 0.012), vec3(0.27, 0.035, 0.022), c), bl * 0.82);
  }
}
`,
      CUSTOM_FRAGMENT_BEFORE_FOG: `
if (mireWet > 0.01) { float f = pow(1.0 - max(dot(normalW, viewDirectionW), 0.0), 3.0); color.rgb = mix(color.rgb, vec3(0.62, 0.70, 0.78), mireWet * (0.18 + 0.55 * f)); }
`,
    };
  }
}

export class Mire {
  /** Red is how churned the ground is, green how bloody, 0 to 1. */
  private readonly val: Float32Array; private readonly px: Uint8Array; private readonly n: number;
  private readonly tex: RawTexture; private last = -1; private dirty = false;
  /** `half`: half the width of the field, metres. */
  constructor(scene: Scene, half = 320) {
    const N = this.n = Math.ceil(2 * half / CELL); this.val = new Float32Array(N * N * 2); this.px = new Uint8Array(N * N * 4);
    this.tex = new RawTexture(this.px, N, N, Constants.TEXTUREFORMAT_RGBA, scene, false, false, Texture.BILINEAR_SAMPLINGMODE, Constants.TEXTURETYPE_UNSIGNED_BYTE);
    this.tex.wrapU = this.tex.wrapV = Texture.CLAMP_ADDRESSMODE;
    const g = scene.getMaterialByName('gm') as StandardMaterial | null; if (g) new MirePlugin(g, this.tex);
  }
  private cell(x: number, z: number): number { const N = this.n, i = Math.floor(x / CELL + N / 2), j = Math.floor(z / CELL + N / 2); return i < 1 || j < 1 || i >= N - 1 || j >= N - 1 ? -1 : (j * N + i) * 2; }
  private put(o: number): void { const p = o * 2; this.px[p] = this.val[o]! * 255; this.px[p + 1] = this.val[o + 1]! * 255; this.dirty = true; }
  /** How churned the ground is at (x, z). */
  at(x: number, z: number): number { const o = this.cell(x, z); return o < 0 ? 0 : this.val[o]!; }
  /** Feet or hooves working the ground at (x, z). */
  tread(x: number, z: number, k: number): void { const o = this.cell(x, z); if (o < 0) return; this.val[o] = Math.min(1, this.val[o]! + k * (1 - 0.6 * this.val[o]!)); this.put(o); }
  /** Blood spilled around (x, z). */
  bleed(x: number, z: number, k: number): void {
    const c = this.cell(x, z); if (c < 0) return;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const o = c + (j * this.n + i) * 2, w = i || j ? 0.32 : 1; this.val[o + 1] = Math.min(1, this.val[o + 1]! + k * w); this.put(o); }
  }
  clear(): void { this.val.fill(0); this.px.fill(0); this.dirty = true; this.last = -1; }
  frame(t: number): void { if (!this.dirty || (t >= this.last && t < this.last + EVERY)) return; this.last = t; this.dirty = false; this.tex.update(this.px); }
}

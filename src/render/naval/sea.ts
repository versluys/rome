// The open water (#379). A swell that runs with the wind and lifts the surface, and over it ripples in four sizes that slide through each
// other, so that no pattern repeats before his eyes. It takes the light, the shadows and the haze like everything else, mirrors the sky,
// and shows the white water of the ships (foam.ts) and, in a fresh wind, its own.
import { Constants } from '@babylonjs/core/Engines/constants';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { Wind } from '../../naval';
import { fbm } from '../style/hero/textures';
import type { Foam } from './foam';

/** The long waves: metres from crest to crest, height as a share of the swell, and how far off the wind each runs. */
const SWELL = [[41, 1, 0.12], [27, 0.62, -0.42], [17, 0.36, 0.55], [10.5, 0.22, -0.16]] as const;
/** Metres the swell stands over still water in a full wind. */
const HIGH = 0.17;
/** Slopes of small waves, as a picture that repeats: red and green the slope, blue the height. */
export function ripples(size: number, to: number): Uint8Array {
  const waves: { u: number; v: number; a: number; p: number }[] = [];
  let roll = 7; const dice = (): number => { roll = (roll * 16807) % 2147483647; return roll / 2147483647; }; // every wave begins somewhere else, or they would all pile up in one place
  for (let i = 0; i < 90; i++) { const n = 2 + 16 * dice() ** 1.6, a = to + (dice() + dice() + dice() - 1.5) * 1.9, u = Math.round(Math.sin(a) * n), v = Math.round(Math.cos(a) * n), k = Math.hypot(u, v); if (k >= 1.5) waves.push({ u, v, a: (0.4 + 0.6 * dice()) / Math.pow(k, 1.25), p: dice() * Math.PI * 2 }); }
  // Each wave is a sum of angles, so its sines along the two edges are enough.
  const h = new Float32Array(size * size), S = 2 * Math.PI / size;
  for (const w of waves) { const sx = new Float32Array(size), cx = new Float32Array(size); for (let x = 0; x < size; x++) { sx[x] = Math.sin(w.u * x * S + w.p); cx[x] = Math.cos(w.u * x * S + w.p); } for (let y = 0; y < size; y++) { const s = Math.sin(w.v * y * S), c = Math.cos(w.v * y * S); for (let x = 0; x < size; x++) h[y * size + x]! += w.a * (sx[x]! * c + cx[x]! * s); } }
  let top = 1e-6; for (const x of h) top = Math.max(top, Math.abs(x));
  // Crests are sharp and troughs are round.
  for (let i = 0; i < h.length; i++) { const t = 0.5 + 0.5 * h[i]! / top; h[i] = Math.pow(t, 1.7); }
  const out = new Uint8Array(size * size * 4), at = (x: number, y: number): number => h[((y + size) % size) * size + (x + size) % size]!, k = size / 11;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const o = (y * size + x) * 4; out[o] = 127.5 + 127.5 * Math.max(-1, Math.min(1, (at(x + 1, y) - at(x - 1, y)) * k)); out[o + 1] = 127.5 + 127.5 * Math.max(-1, Math.min(1, (at(x, y + 1) - at(x, y - 1)) * k)); out[o + 2] = 255 * h[y * size + x]!; out[o + 3] = 255; }
  return out;
}
/** Froth: cells of bubbles in red, and big loose patches in green. */
function froth(size: number): Uint8Array {
  const a = fbm(size, 10, 4, 5), b = fbm(size, 26, 3, 9), c = fbm(size, 4, 4, 23), out = new Uint8Array(size * size * 4);
  for (let i = 0; i < a.length; i++) { const web = 1 - Math.min(1, Math.min(Math.abs(a[i]! - 0.5), Math.abs(b[i]! - 0.5)) * 11); out[i * 4] = 255 * Math.max(0, Math.min(1, 0.72 * web + 0.5 * (b[i]! - 0.2))); out[i * 4 + 1] = 255 * Math.max(0, Math.min(1, (c[i]! - 0.25) * 2)); out[i * 4 + 3] = 255; }
  return out;
}
const WAVES = `
vec3 seaSwell(vec2 p) {
  vec3 s = vec3(0.0);
  vec4 w[4]; w[0] = seaW0; w[1] = seaW1; w[2] = seaW2; w[3] = seaW3;
  for (int i = 0; i < 4; i++) { float a = dot(p, w[i].xy) - w[i].w * seaNow.x; s.x += w[i].z * sin(a); s.yz += w[i].z * cos(a) * w[i].xy; }
  return s;
}
`;
class SeaPlugin extends MaterialPluginBase {
  time = 0; private readonly w: number[][];
  constructor(m: PBRMaterial, private readonly wind: Wind, private readonly foam: Foam, private readonly tile: RawTexture, private readonly froth: RawTexture) {
    super(m, 'NavalSea', 210, { NAVALSEA: false }); this._enable(true);
    this.w = SWELL.map(([long, high, off]) => { const k = 2 * Math.PI / long, a = wind.to + off; return [Math.sin(a) * k, Math.cos(a) * k, HIGH * high / 1.6 * (0.25 + 0.75 * wind.force), Math.sqrt(9.8 * k)]; });
  }
  override getClassName(): string { return 'SeaPlugin'; }
  override prepareDefines(d: Record<string, unknown>): void { d.NAVALSEA = true; }
  override getSamplers(s: string[]): void { s.push('seaTile', 'seaFroth', 'seaFoam'); }
  override getUniforms(): { ubo: { name: string; size: number; type: string }[]; vertex: string; fragment: string } {
    const all = ['seaW0', 'seaW1', 'seaW2', 'seaW3', 'seaNow', 'seaFrame'], text = all.map(n => `uniform vec4 ${n};`).join('\n'); return { ubo: all.map(name => ({ name, size: 4, type: 'vec4' })), vertex: text, fragment: text };
  }
  override bindForSubMesh(u: UniformBuffer): void {
    this.w.forEach((w, i) => u.updateFloat4(`seaW${i}`, w[0]!, w[1]!, w[2]!, w[3]!)); u.updateFloat4('seaNow', this.time, this.wind.force, Math.sin(this.wind.to), Math.cos(this.wind.to)); const f = this.foam.frame; u.updateFloat4('seaFrame', f.x, f.z, 0.5 / f.half, 0);
    u.setTexture('seaTile', this.tile); u.setTexture('seaFroth', this.froth); u.setTexture('seaFoam', this.foam.picture);
  }
  override getCustomCode(type: string): { [k: string]: string } | null {
    if (type === 'vertex') return { CUSTOM_VERTEX_DEFINITIONS: WAVES, CUSTOM_VERTEX_UPDATE_WORLDPOS: `
{ float far = length(position.xz); worldPos.y += seaSwell(worldPos.xz).x * (1.0 - smoothstep(90.0, 420.0, far)); vPositionW = worldPos.xyz; }
` };
    if (type !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `
uniform sampler2D seaTile;
uniform sampler2D seaFroth;
uniform sampler2D seaFoam;
float seaRough = 0.1;
${WAVES}
vec3 seaRipple(vec2 p, float size, float turn, float pace) {
  float c = cos(turn), s = sin(turn); vec2 q = vec2(p.x * c - p.y * s, p.x * s + p.y * c), go = vec2(seaNow.z * c - seaNow.w * s, seaNow.z * s + seaNow.w * c);
  vec3 t = texture2D(seaTile, q / size - go * seaNow.x * pace / size).xyz; vec2 g = t.xy * 2.0 - 1.0; return vec3(g.x * c + g.y * s, -g.x * s + g.y * c, t.z);
}
`,
      CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS: `metallicRoughness = vec2(0.0, seaRough);`,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: `
{
  vec2 p = vPositionW.xz; float away = length(vEyePosition.xyz - vPositionW), t = seaNow.x, wind = seaNow.y;
  vec3 swell = seaSwell(p), a = seaRipple(p, 71.0, 0.35, 3.1), b = seaRipple(p, 23.0, -0.5, 1.9), c = seaRipple(p, 8.3, 0.9, 1.2), d = seaRipple(p, 2.9, -0.2, 0.7);
  float blow = 0.30 + 0.70 * wind;
  vec2 slope = swell.yz * 1.5 + blow * (a.xy * 0.105 + b.xy * 0.120 + c.xy * 0.115 + d.xy * 0.085 * (1.0 - smoothstep(60.0, 260.0, away)));
  // Far off, only the faces of the waves that lean toward him are seen, and they look flatter.
  slope *= mix(1.0, 0.40, smoothstep(40.0, 600.0, away));
  float high = a.z * 0.5 + b.z * 0.35 + c.z * 0.15 + swell.x * 1.2;
  vec2 uv = (p - seaFrame.xy) * seaFrame.z + 0.5; vec4 ship = texture2D(seaFoam, uv);
  float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0); ship *= inside;
  vec4 f1 = texture2D(seaFroth, p / 9.0 + slope * 0.05 - vec2(seaNow.z, seaNow.w) * t * 0.02), f2 = texture2D(seaFroth, p / 3.7 - vec2(seaNow.w, -seaNow.z) * t * 0.012), f3 = texture2D(seaFroth, p / 160.0 + vec2(seaNow.z, seaNow.w) * t * 0.004);
  float web = clamp(f1.r * 0.65 + f2.r * 0.5, 0.0, 1.0);
  // Where the wind is fresh the highest crests break.
  float crest = smoothstep(0.53, 0.68, a.z * 0.55 + b.z * 0.45) * smoothstep(0.35, 0.8, wind) * smoothstep(0.45, 0.75, f3.g);
  float white = clamp(max(ship.r * 1.35 - (1.0 - web) * 0.85, 0.0) + smoothstep(0.75, 1.1, ship.r) * 0.35 + max(crest - (1.0 - web) * 0.9, 0.0) * mix(0.8, 0.35, smoothstep(120.0, 500.0, away)), 0.0, 1.0);
  // Broken water is rough.
  slope += (vec2(f2.r, f1.r) - 0.5) * 0.5 * ship.r;
  normalW = normalize(vec3(-slope.x, 1.0, -slope.y));
  vec3 eye = normalize(vEyePosition.xyz - vPositionW); float through = pow(1.0 - clamp(eye.y, 0.0, 1.0), 2.0);
  vec3 deep = vec3(0.004, 0.036, 0.062), thin = vec3(0.012, 0.135, 0.150);
  vec3 body = mix(deep, thin, clamp(0.18 + (high - 0.42) * mix(1.15, 0.35, smoothstep(80.0, 420.0, away)) + 0.15 * through, 0.0, 1.0));
  body = mix(body, vec3(0.05, 0.24, 0.25), clamp(ship.r, 0.0, 1.0) * 0.45); // air in the water makes it pale
  body *= 1.0 - 0.72 * ship.g;
  surfaceAlbedo = mix(body, vec3(0.80, 0.86, 0.88), white);
  seaRough = mix(0.10 + 0.22 * smoothstep(80.0, 1200.0, away) + 0.25 * ship.g, 0.95, white);
}
`,
    };
  }
}
/** Rings round the middle, close together there and far apart toward the horizon. */
function disc(scene: Scene): Mesh {
  const SIDES = 120, r = [0]; for (let i = 1; i < 60; i++) r.push(i * 1.0); while (r[r.length - 1]! < 9000) r.push(r[r.length - 1]! * 1.075);
  const pos: number[] = [], idx: number[] = []; for (const q of r) for (let i = 0; i < SIDES; i++) { const a = i / SIDES * Math.PI * 2; pos.push(Math.cos(a) * q, 0, Math.sin(a) * q); }
  for (let k = 0; k + 1 < r.length; k++) for (let i = 0; i < SIDES; i++) { const a = k * SIDES + i, b = k * SIDES + (i + 1) % SIDES; idx.push(a, a + SIDES, b, b, a + SIDES, b + SIDES); }
  const m = new Mesh('sea', scene), v = new VertexData(); v.positions = pos; v.indices = idx; v.normals = pos.map((_, i) => (i % 3 === 1 ? 1 : 0)); v.applyToMesh(m); return m;
}
export function createSea(scene: Scene, wind: Wind, foam: Foam, small: boolean): (seconds: number, x: number, z: number) => void {
  const size = small ? 256 : 512, raw = (d: Uint8Array, n: number): RawTexture => { const t = RawTexture.CreateRGBATexture(d, n, n, scene, true, false, Constants.TEXTURE_TRILINEAR_SAMPLINGMODE); t.wrapU = t.wrapV = Constants.TEXTURE_WRAP_ADDRESSMODE; t.anisotropicFilteringLevel = small ? 4 : 8; t.gammaSpace = false; return t; };
  const g = disc(scene), m = new PBRMaterial('sea', scene); m.metallic = 0; m.roughness = 0.1; m.indexOfRefraction = 1.33; m.albedoColor = Color3.White(); m.backFaceCulling = false; const p = new SeaPlugin(m, wind, foam, raw(ripples(size, wind.to), size), raw(froth(256), 256));
  g.material = m; g.isPickable = false; g.receiveShadows = true; g.alwaysSelectAsActiveMesh = true;
  return (s, x, z) => { p.time = s; g.position.set(Math.round(x), 0, Math.round(z)); };
}

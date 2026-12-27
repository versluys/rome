// Smoke, dust and fire (#373): soft cards that face the camera, all of them in one draw call. Each knows when it began and where it
// is going, so they run on battle time: they stand still in a pause and run fast at 4x.
import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import '@babylonjs/core/Engines/Extensions/engine.alpha';
import { Effect } from '@babylonjs/core/Materials/effect';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { Vector4 } from '@babylonjs/core/Maths/math.vector';
import { Constants } from '@babylonjs/core/Engines/constants';
import type { Col } from './shape';

// The sixteen numbers of an instance's matrix are used as they are: place and width, color, turn, glow, ground and how far it is eaten away, height and tile.
Effect.ShadersStore['siegeAirVertexShader'] = `
precision highp float;
attribute vec3 position; attribute vec4 world0; attribute vec4 world1; attribute vec4 world2; attribute vec4 world3;
uniform mat4 view; uniform mat4 viewProjection;
varying vec2 vUV; varying vec4 vTone; varying vec4 vHow; varying float vUp; varying float vFar;
void main(void) {
  vec3 R = vec3(view[0].x, view[1].x, view[2].x), U = vec3(view[0].y, view[1].y, view[2].y);
  float c = cos(world2.x), s = sin(world2.x);
  vec2 q = vec2(position.x * c - position.y * s, position.x * s + position.y * c) * vec2(world0.w, world3.x);
  vec3 p = world0.xyz + R * q.x + U * q.y;
  float t = world3.y;
  vUV = (position.xy * 0.48 + 0.5) * 0.5 + vec2(mod(t, 2.0), floor(t * 0.5)) * 0.5;
  vTone = world1; vHow = vec4(world2.y, world2.w, position.y, 1.0); vUp = (p.y - world2.z) / max(0.4, world0.w * 0.55);
  vec4 e = view * vec4(p, 1.0); vFar = length(e.xyz);
  gl_Position = viewProjection * vec4(p, 1.0);
}`;
Effect.ShadersStore['siegeAirFragmentShader'] = `
precision highp float;
uniform sampler2D cloud; uniform vec4 haze;
varying vec2 vUV; varying vec4 vTone; varying vec4 vHow; varying float vUp; varying float vFar;
void main(void) {
  float n = texture2D(cloud, vUV).r;
  float a = smoothstep(vHow.y, vHow.y + 0.62, n) * vTone.a * clamp(vUp, 0.0, 1.0) * smoothstep(1.5, 9.0, vFar);
  if (a < 0.004) discard;
  vec3 lit = vTone.rgb * mix(0.72 + 0.34 * (0.5 + 0.5 * vHow.z) + 0.2 * (n - 0.5), 0.75 + 0.9 * n, vHow.x);
  float d = vFar * haze.a, fog = exp(-d * d);
  lit = mix(haze.rgb, lit, mix(fog, 1.0, vHow.x));
  gl_FragColor = vec4(lit * a, a * (1.0 - 0.72 * vHow.x));
}`;

/** Four soft clouds in one picture, 128 pixels wide. */
function cloudPixels(): Uint8Array {
  const N = 128, half = N / 2, px = new Uint8Array(N * N * 4), grid = (x: number, y: number, s: number): number => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
  const noise = (x: number, y: number, s: number): number => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, f = (t: number): number => t * t * (3 - 2 * t), a = grid(i, j, s), b = grid(i + 1, j, s), c = grid(i, j + 1, s), d = grid(i + 1, j + 1, s); return a + (b - a) * f(u) + (c - a) * f(v) + (a - b - c + d) * f(u) * f(v); };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const tile = (x >= half ? 1 : 0) + (y >= half ? 2 : 0), u = ((x % half) + 0.5) / half * 2 - 1, v = ((y % half) + 0.5) / half * 2 - 1, r = Math.hypot(u, v);
    const cloud = 0.5 * noise(u * 2.2 + 9, v * 2.2 + 9, tile) + 0.3 * noise(u * 4.6 + 19, v * 4.6 + 3, tile + 5) + 0.2 * noise(u * 9 + 2, v * 9 + 31, tile + 9), k = Math.max(0, 1 - r * r), a = Math.max(0, Math.min(1, k ** 0.75 * (2.3 * cloud - 0.32))), o = (y * N + x) * 4;
    px[o] = px[o + 1] = px[o + 2] = Math.round(a * 255); px[o + 3] = 255;
  }
  return px;
}

/** One puff: where from, which way (metres a second, soon slowed by the air), how long, how wide at first and at the end. */
export interface Puff { readonly x: number; readonly y: number; readonly z: number; readonly vx?: number; readonly vy?: number; readonly vz?: number; readonly life: number; readonly from: number; readonly to: number; readonly col: Col; readonly a: number; /** 1 burns, 0 is smoke or dust. */ readonly glow?: number; /** Height over width. */ readonly tall?: number; /** How fast the air stops it. */ readonly drag?: number; /** Height of the ground, where it fades out. */ readonly ground: number }

/** Wind, metres a second. */
const WIND = [0.75, 0.25] as const, F = 20;
/** What a flame turns through as it burns out. */
const HOT: readonly Col[] = [[1, 0.86, 0.42], [1, 0.58, 0.14], [0.93, 0.27, 0.05], [0.34, 0.09, 0.04]];
const heat = (k: number): Col => { const q = Math.min(2.999, k * 3), i = Math.floor(q), f = q - i, a = HOT[i]!, b = HOT[i + 1]!; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; };

export class Air {
  private readonly mesh: Mesh; private readonly mat: ShaderMaterial; private readonly buf: Float32Array; private readonly d: Float32Array; private next = 0; private seq = 0; private last = 0; private live = 0;
  private readonly order: Int32Array; private readonly depth: Float32Array;
  constructor(private readonly scene: Scene, private readonly cap: number) {
    const m = new Mesh('air', scene), vd = new VertexData(); vd.positions = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]; vd.indices = [0, 1, 2, 0, 2, 3]; vd.applyToMesh(m);
    const mat = this.mat = new ShaderMaterial('air', scene, 'siegeAir', { attributes: ['position', 'world0', 'world1', 'world2', 'world3'], uniforms: ['view', 'viewProjection', 'haze'], samplers: ['cloud'], needAlphaBlending: true });
    mat.setTexture('cloud', RawTexture.CreateRGBATexture(cloudPixels(), 128, 128, scene, false, false, Texture.BILINEAR_SAMPLINGMODE)); mat.setVector4('haze', { x: scene.fogColor.r, y: scene.fogColor.g, z: scene.fogColor.b, w: scene.fogDensity } as Vector4);
    mat.backFaceCulling = false; mat.disableDepthWrite = true; mat.alphaMode = Constants.ALPHA_PREMULTIPLIED; m.material = mat;
    m.isPickable = false; m.alwaysSelectAsActiveMesh = true; m.alphaIndex = Infinity; this.mesh = m;
    this.buf = new Float32Array(cap * 16); this.d = new Float32Array(cap * F); this.order = new Int32Array(cap); this.depth = new Float32Array(cap);
    m.thinInstanceSetBuffer('matrix', this.buf, 16, false); this.clear();
  }
  clear(): void { for (let i = 0; i < this.cap; i++) this.d[i * F + 7] = 0; this.mesh.thinInstanceCount = 0; this.mesh.isVisible = false; this.live = 0; }
  rand(): number { const s = Math.sin(this.seq++ * 12.9898) * 43758.5453; return s - Math.floor(s); }
  get count(): number { return this.live; }
  /** Begin a puff at battle time t. */
  puff(p: Puff, t: number): void {
    const o = this.next * F, d = this.d; this.next = (this.next + 1) % this.cap;
    d[o] = p.x; d[o + 1] = p.y; d[o + 2] = p.z; d[o + 3] = p.vx ?? 0; d[o + 4] = p.vy ?? 0; d[o + 5] = p.vz ?? 0; d[o + 6] = t; d[o + 7] = p.life; d[o + 8] = p.from; d[o + 9] = p.to;
    d[o + 10] = p.col[0]; d[o + 11] = p.col[1]; d[o + 12] = p.col[2]; d[o + 13] = p.a; d[o + 14] = p.glow ?? 0; d[o + 15] = p.tall ?? 1; d[o + 16] = p.drag ?? 1.2; d[o + 17] = p.ground; d[o + 18] = this.rand() * 6.283; d[o + 19] = Math.floor(this.rand() * 4);
  }
  frame(t: number): void {
    if (t < this.last - 0.5) this.clear(); this.last = t;
    const d = this.d, cam = this.scene.activeCamera, c = cam?.globalPosition, f = cam?.getForwardRay(1).direction; let n = 0;
    if (!c || !f) return;
    for (let i = 0; i < this.cap; i++) {
      const o = i * F, life = d[o + 7]!; if (!life) continue; const e = t - d[o + 6]!; if (e >= life) { d[o + 7] = 0; continue; } if (e < 0) continue;
      this.order[n] = i; this.depth[i] = (d[o]! - c.x) * f.x + (d[o + 1]! - c.y) * f.y + (d[o + 2]! - c.z) * f.z; n++;
    }
    const list = this.order.subarray(0, n).sort((a, b) => this.depth[b]! - this.depth[a]!), b = this.buf;
    for (let q = 0; q < n; q++) {
      const o = list[q]! * F, w = q * 16, e = t - d[o + 6]!, k = e / d[o + 7]!, drag = d[o + 16]!, go = (1 - Math.exp(-drag * e)) / drag, glow = d[o + 14]!, drift = glow ? 0.4 : Math.min(1, e / 2), grow = 1 - (1 - k) ** 2, size = d[o + 8]! + (d[o + 9]! - d[o + 8]!) * (glow ? k : grow);
      b[w] = d[o]! + d[o + 3]! * go + WIND[0] * e * drift; b[w + 1] = d[o + 1]! + d[o + 4]! * go; b[w + 2] = d[o + 2]! + d[o + 5]! * go + WIND[1] * e * drift; b[w + 3] = size;
      const hot = glow ? heat(k) : null; b[w + 4] = hot ? hot[0] : d[o + 10]!; b[w + 5] = hot ? hot[1] : d[o + 11]!; b[w + 6] = hot ? hot[2] : d[o + 12]!;
      b[w + 7] = d[o + 13]! * Math.min(1, k * (glow ? 8 : 10)) * (glow ? 1 - k ** 3 : (1 - k) ** 1.15);
      b[w + 8] = glow ? Math.sin(d[o + 18]! + e * 3) * 0.25 : d[o + 18]! + e * 0.12 * (d[o + 19]! - 1.5); b[w + 9] = glow; b[w + 10] = d[o + 17]!; b[w + 11] = 0.02 + 0.42 * k * (glow ? 1.1 : 0.55);
      b[w + 12] = size * d[o + 15]!; b[w + 13] = d[o + 19]!; b[w + 14] = 0; b[w + 15] = 1;
    }
    this.live = n; this.mesh.thinInstanceCount = n; this.mesh.isVisible = n > 0; if (n) this.mesh.thinInstanceBufferUpdated('matrix');
  }
  dispose(): void { this.mesh.dispose(false, true); }
}

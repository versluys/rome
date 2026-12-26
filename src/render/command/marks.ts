// What lies on the ground in the grand battle (#369): burning arrows, the line round an army, the strip of color under a
// unit. Real meshes in the scene, so the men stand in front of them. One small shader draws all of it: a flat color, or a
// fire that runs along a band. Nothing here knows what an order is; index.ts says what to draw.
import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Constants } from '@babylonjs/core/Engines/constants';
import { around, chord, even, len, smooth, type P } from './geometry';

export type Rgba = readonly [number, number, number, number];
type HeightFn = (x: number, z: number) => number;

const VERTEX = `precision highp float;
attribute vec3 position; attribute vec2 uv; attribute vec4 color; attribute vec2 uv2;
uniform mat4 worldViewProjection; varying vec2 vAt; varying vec4 vC; varying float vFire;
void main(){ gl_Position=worldViewProjection*vec4(position,1.0); vAt=uv; vC=color; vFire=uv2.x; }`;
// The colors are last light, struck gold and ember, from the design guide. Premultiplied, so that a glow only adds light.
const FRAGMENT = `precision highp float;
varying vec2 vAt; varying vec4 vC; varying float vFire; uniform float time; uniform float fade;
float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1.0,0.0)),f.x),mix(h(i+vec2(0.0,1.0)),h(i+vec2(1.0,1.0)),f.x),f.y); }
void main(){
  if(vFire<0.5){ float a=vC.a*fade; gl_FragColor=vec4(vC.rgb*a,a); return; }
  float s=abs(vAt.y), w=n(vec2(vAt.x*1.1-time*2.2,vAt.y*2.5+time*0.4))*0.65+n(vec2(vAt.x*2.7-time*4.0,vAt.y*5.0))*0.35;
  float e=s+(w-0.5)*0.5, body=1.0-smoothstep(0.38,0.58,e), core=1.0-smoothstep(0.05,0.38,e);
  vec3 c=mix(vec3(0.93,0.36,0.10),vec3(1.0,0.72,0.27),clamp(body*0.45+w*0.45,0.0,1.0)); c=mix(c,vec3(1.0,0.93,0.74),core*vC.r);
  float glow=pow(max(0.0,1.0-s),2.0)*0.55, soot=(1.0-smoothstep(0.45,1.0,s))*0.34;
  gl_FragColor=vec4(c*body+vec3(0.95,0.33,0.08)*glow*(1.0-body),body+(1.0-body)*soot)*vC.a*fade;
}`;

/** The material of everything on the ground. `lift`: which of two things in the same place lies on top. */
export function groundInk(scene: Scene, name: string, lift: number): ShaderMaterial {
  const m = new ShaderMaterial(name, scene, { vertexSource: VERTEX, fragmentSource: FRAGMENT }, { attributes: ['position', 'uv', 'color', 'uv2'], uniforms: ['worldViewProjection', 'time', 'fade'], needAlphaBlending: true });
  m.backFaceCulling = false; m.disableDepthWrite = true; m.zOffset = -2 - lift; m.alphaMode = Constants.ALPHA_PREMULTIPLIED;
  m.setFloat('time', 0); m.setFloat('fade', 1); return m;
}

export const LAST: Rgba = [1, 0.83, 0.45, 1], LIGHT: Rgba = [1, 0.91, 0.72, 1], EMBER: Rgba = [0.93, 0.42, 0.17, 1];
const with_ = (c: Rgba, a: number): Rgba => [c[0], c[1], c[2], a];

/** Builds one mesh out of bands and shapes. What is drawn later lies on top. */
export class Ink {
  readonly pos: number[] = []; readonly idx: number[] = []; readonly uv: number[] = []; readonly col: number[] = []; readonly uv2: number[] = [];
  constructor(private readonly H: HeightFn) {}
  private point(x: number, z: number, u: number, v: number, c: Rgba, fire: number): void { this.pos.push(x, this.H(x, z) + 0.35, z); this.uv.push(u, v); this.col.push(c[0], c[1], c[2], c[3]); this.uv2.push(fire, 0); }

  /** A band along `line`, `w(i)` metres to each side at point i, with `c(i, s)` its color at s from -1 to 1. `fire`: it burns, and `scale` metres are one flame long. */
  band(line: readonly P[], w: (i: number) => number, c: (i: number, s: number) => Rgba, fire = 0, scale = 1, across = 2): this {
    const n = line.length, first = this.pos.length / 3; if (n < 2) return this;
    let run = 0; const closed = len(line[0]!, line[n - 1]!) < 0.5 && n > 4;
    for (let i = 0; i < n; i++) {
      const a = line[i ? i - 1 : closed ? n - 2 : 0]!, b = line[i < n - 1 ? i + 1 : closed ? 1 : n - 1]!, d = len(a, b) || 1, nx = (b[1] - a[1]) / d, nz = -(b[0] - a[0]) / d, hw = w(i), p = line[i]!;
      if (i) run += len(line[i - 1]!, p);
      for (let k = 0; k <= across; k++) { const s = k / across * 2 - 1; this.point(p[0] + nx * hw * s, p[1] + nz * hw * s, run / scale, s, c(i, s), fire); }
      if (i) for (let k = 0; k < across; k++) { const q = first + i * (across + 1) + k, o = q - across - 1; this.idx.push(o, o + 1, q, o + 1, q + 1, q); }
    }
    return this;
  }
  /** A burning line, `w` metres to each side with its glow. `heat`: how white it is inside. */
  fire(line: readonly P[], w: number, heat = 0.7, alpha = 1): this { return this.band(line, () => w, () => [heat, 0, 0, alpha], 1, w * 2.4, 4); }
  /** A plain line. */
  line(line: readonly P[], w: number, c: Rgba): this { return this.band(line, () => w, () => c); }
  /** The inside of a convex shape. */
  fill(h: readonly P[], c: Rgba): this {
    const l = around(h, 9), m = l.length, R = 8, first = this.pos.length / 3, cx = h.reduce((a, p) => a + p[0], 0) / h.length, cz = h.reduce((a, p) => a + p[1], 0) / h.length;
    for (let r = 0; r <= R; r++) for (const p of l) this.point(cx + (p[0] - cx) * r / R, cz + (p[1] - cz) * r / R, 0, 0, c, 0);
    for (let r = 0; r < R; r++) for (let k = 0; k + 1 < m; k++) { const a = first + r * m + k, b = a + m; this.idx.push(a, a + 1, b, a + 1, b + 1, b); }
    return this;
  }

  // ---- the marks of the design ----

  /** An order that burns from the army to where it leads, with a head. `w`: metres to each side. */
  arrow(path: readonly P[], w: number, alpha = 1): this {
    const l = smooth(path, Math.max(1.5, w * 0.4)), n = l.length, head = w * 4.4; let left = 0; const rest = new Array<number>(n).fill(0);
    for (let i = n - 2; i >= 0; i--) rest[i] = left += len(l[i]!, l[i + 1]!);
    const hw = (i: number): number => rest[i]! < head ? w * 4.6 * rest[i]! / head + 0.1 : w * (1.2 + 0.9 * Math.min(1, (left - rest[i]!) / (left * 0.6 || 1)));
    return this.band(l, hw, i => [0.35 + 0.65 * (1 - rest[i]! / (left || 1)), 0, 0, alpha * Math.min(1, 0.15 + (left - rest[i]!) / (w * 7))], 1, w * 4, 6);
  }
  /** Embers from one army to the one it supports. */
  embers(path: readonly P[], w: number, alpha = 1): this { let run = 0; const l = even(path, w * 4.2); for (let i = 0; i + 1 < l.length; i++) { const a = l[i]!, b = l[i + 1]!, d = len(a, b) || 1, k = w * 2.2 / d; run++; this.band([a, [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]], () => w, () => [0.8, run, 0, alpha], 1, w * 2, 4); } return this; }
  /** The line of fire in front of an army that holds: `wide` metres to each side of (x, z), looking along `a`, bent back at its ends. */
  front(x: number, z: number, a: number, wide: number, w: number, alpha = 1): this {
    const s = Math.sin(a), c = Math.cos(a), at = (r: number, f: number): P => [x + r * c + f * s, z - r * s + f * c];
    return this.band(smooth([at(-wide, -wide * 0.13), at(-wide / 2, -wide * 0.03), at(0, 0), at(wide / 2, -wide * 0.03), at(wide, -wide * 0.13)], w * 1.2), () => w, i => [0.9, i, 0, alpha], 1, w * 2.4, 4);
  }
  /** A line that stands like a wall, for an army that is set: whole and steady, with studs to the front. Same place as `front`. */
  wall(x: number, z: number, a: number, wide: number, w: number, c: Rgba): this {
    const s = Math.sin(a), o = Math.cos(a), at = (r: number, f: number): P => [x + r * o + f * s, z - r * s + f * o], bow = (r: number): number => -0.13 * wide * (r / wide) ** 2, ends: P[] = [], line: P[] = []; for (let i = 0; i <= 16; i++) { const r = (i / 8 - 1) * wide; line.push(at(r, bow(r))); }
    this.line(line, w * 1.7, [0.06, 0.05, 0.04, 0.5 * c[3]]).line(line, w, c); const n = Math.max(4, Math.round(wide * 2 / (w * 9)));
    for (let i = 0; i <= n; i++) { const r = (i / n * 2 - 1) * wide, k = w * 1.5, f = bow(r) + w * 0.6; ends.length = 0; ends.push(at(r, f), at(r, f + w * 3.2)); this.band(ends, j => k * (1 - j * 0.75), () => c); } return this;
  }
  /** The friend behind it: a gold arc that holds its rear, open to the front. */
  brace(x: number, z: number, a: number, wide: number, w: number, c: Rgba): this {
    const s = Math.sin(a), o = Math.cos(a), line: P[] = []; for (let i = 0; i <= 16; i++) { const r = (i / 8 - 1) * wide, f = 0.3 * wide * (r / wide) ** 2; line.push([x + r * o + f * s, z - r * s + f * o]); }
    return this.band(line, () => w * 1.7, i => [0.06, 0.05, 0.04, 0.5 * c[3] * Math.min(1, Math.min(i, 16 - i) / 3)]).band(line, () => w, i => with_(c, c[3] * Math.min(1, Math.min(i, 16 - i) / 3)));
  }
  /** The army he has picked. */
  picked(h: readonly P[], w: number): this { return this.fill(h, [1, 0.72, 0.3, 0.07]).fire(around(h, 4), w, 0.95); }
  /** An enemy army an order may go to. */
  target(h: readonly P[], w: number): this { return this.fire(around(h, 5), w * 0.7, 0.25, 0.9); }
  /** An army that cannot hold: its ground is striped and burns at the edge. */
  trouble(h: readonly P[], w: number): this {
    this.fill(h, [0.93, 0.35, 0.12, 0.16]);
    let lo = Infinity, hi = -Infinity; for (const p of h) { lo = Math.min(lo, p[0] + p[1]); hi = Math.max(hi, p[0] + p[1]); }
    for (let v = Math.ceil(lo / 16) * 16; v < hi; v += 16) { const c = chord(h, v); if (c && len(c[0], c[1]) > 6) this.line(even(c, 8), 1.9, [0.95, 0.38, 0.12, 0.42]); }
    return this.fire(around(h, 4), w * 1.25, 0.4);
  }
  /** Where an army would stand if he let go. */
  ghost(h: readonly P[], w: number): this { const l = around(h, 3); return this.fill(h, [1, 0.83, 0.45, 0.16]).band(l, () => w * 0.3, i => with_(LAST, i % 4 < 2 ? 0.95 : 0)); }
  /** A ring round a unit: gold for one in his hand, bright and glowing when his next order goes to it. */
  ring(h: readonly P[], w: number, hot: boolean): this { const l = around(h, 2.5); if (hot) this.fire(l, w * 3.2, 1, 0.8); return this.line(l, w * 1.5, [0.08, 0.06, 0.04, 0.5]).line(l, w, hot ? LIGHT : LAST); }

  get data(): VertexData { const d = new VertexData(); d.positions = this.pos; d.indices = this.idx; d.uvs = this.uv; d.uvs2 = this.uv2; d.colors = this.col; return d; }
}

interface Layer { mesh: Mesh | null; at: number; all: number }
/** Named drawings on the ground. Each is one mesh, thrown away when it is drawn anew. */
export class Marks {
  private readonly layers = new Map<string, Layer>();
  private readonly ink: ShaderMaterial; private t = 0;
  constructor(private readonly scene: Scene, private readonly H: HeightFn) { this.ink = groundInk(scene, 'orders', 1); }

  has(name: string): boolean { return !!this.layers.get(name)?.mesh; }
  /** `grow`: it runs out from its beginning in half a second. */
  draw(name: string, make: ((i: Ink) => void) | null, grow = false): void {
    const old = this.layers.get(name); old?.mesh?.dispose(); if (!make) { this.layers.delete(name); return; }
    const i = new Ink(this.H); make(i); if (!i.idx.length) { this.layers.delete(name); return; }
    const mesh = new Mesh('order ' + name, this.scene); i.data.applyToMesh(mesh); mesh.material = this.ink; mesh.isPickable = false; mesh.alphaIndex = 2; // under the shadows of the men, over the strips
    mesh.subMeshes[0]!.setBoundingInfo(mesh.getBoundingInfo()); // it has none of its own once only part of it is drawn
    this.layers.set(name, { mesh, at: grow ? this.t : -9, all: i.idx.length });
  }
  frame(dt: number): void {
    this.t += dt; this.ink.setFloat('time', this.t);
    for (const l of this.layers.values()) { const k = Math.min(1, (this.t - l.at) / 0.5), sub = l.mesh?.subMeshes?.[0]; if (sub) sub.indexCount = Math.floor(l.all * k / 6) * 6; }
  }
  clear(): void { for (const l of this.layers.values()) l.mesh?.dispose(); this.layers.clear(); }
}

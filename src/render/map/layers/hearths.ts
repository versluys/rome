// The fire and the smoke of foundries and forges that work (#359): furnace mouths and molds that glow and flicker, and billows
// that rise from the chimneys and drift off with the west wind. All smoke is one mesh drawn many times and so is all glow, so a
// view full of smiths costs two draws, and none without them. Where the fires are is in settlements/hearths.ts.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Light } from '@babylonjs/core/Lights/light';
import { billow, HEARTHS, type Ember, type Flue } from '../settlements/hearths';
import { floorY, stream, type Item } from '../settlements/layout';
import { rgb, Solid, type Rgb } from '../settlements/solid';
import { puff } from '../settlements/works';
import { isCraft } from '../settlements/crafts';
import { GROUP, markBuildings, type MapContext } from './layer';

/** Billows on their way from one chimney, and how long one takes, seconds. */
const BILLOWS = 8, WAY_S = 8;
const SMOKE: Readonly<Record<'sooty' | 'pale', readonly [Rgb, Rgb]>> = { sooty: [rgb('#4b423c'), rgb('#aaa198')], pale: [rgb('#857d75'), rgb('#dcd7d0')] };
/** A fire comes up and goes out in about this time, seconds. */
const KINDLE_S = 1.6;

interface Place { readonly x: number; readonly y: number; readonly z: number; readonly c: number; readonly s: number; readonly k: number; readonly phase: number }
interface Fire { readonly on: Place; readonly flues: readonly Flue[]; readonly embers: readonly Ember[]; /** 0 cold, 1 at work. */ heat: number; burns: boolean }

/** A round of light: yellow at its heart, orange, and gone at its rim. */
function round(): VertexData {
  const rings: readonly (readonly [number, number, number, number, number])[] = [[0, 1, 0.93, 0.62, 1], [0.55, 1, 0.72, 0.26, 1], [0.95, 1, 0.45, 0.1, 0.8], [1.3, 0.95, 0.32, 0.06, 0.28], [1.95, 0.9, 0.28, 0.05, 0]], n = 16;
  const positions: number[] = [], colors: number[] = [], indices: number[] = [], normals: number[] = [];
  for (const [r, ...c] of rings) for (let i = 0; i < n; i++) { const a = (2 * Math.PI * i) / n; positions.push(r * Math.cos(a), r * Math.sin(a), 0); colors.push(...c); normals.push(0, 0, -1); }
  for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < n; i++) { const a = k * n + i, b = k * n + ((i + 1) % n); indices.push(a, b, a + n, b, b + n, a + n); }
  const vd = new VertexData(); vd.positions = positions; vd.colors = colors; vd.indices = indices; vd.normals = normals;
  return vd;
}

export class Hearths {
  private readonly fires = new Map<string, Fire>();
  private smoke: Mesh | null = null; private glow: Mesh | null = null; private glowMat: StandardMaterial | null = null;
  private smokeN = -1; private glowN = -1;
  private m = new Float32Array(0); private c = new Float32Array(0); private gm = new Float32Array(0); private gc = new Float32Array(0);
  private t = 0;

  constructor(private readonly ctx: MapContext, private readonly solid: StandardMaterial, private readonly lights: readonly Light[]) {}

  /** The foundries and forges that are drawn and work now, by a name of their own. `calm`: nothing moves on this screen. */
  set(list: ReadonlyMap<string, Item>, calm: boolean): void {
    for (const [k, f] of this.fires) if (!list.has(k)) f.burns = false;
    for (const [k, i] of list) {
      const h = isCraft(i.part) ? HEARTHS[i.part] : undefined, had = this.fires.get(k);
      if (!h) continue;
      const on: Place = { x: i.x, y: floorY(i, this.ctx.groundY), z: i.z, c: Math.cos(i.turn) * i.scale, s: Math.sin(i.turn) * i.scale, k: i.scale, phase: stream(k)() };
      this.fires.set(k, { on, flues: h.flues, embers: h.embers, heat: calm ? 1 : had?.heat ?? 0, burns: true });
    }
    if (calm) for (const [k, f] of this.fires) if (!f.burns) this.fires.delete(k);
  }
  get any(): boolean { return this.fires.size > 0; }
  /** Where they stand, for whether one is in the window. */
  *spots(): Generator<readonly [number, number]> { for (const f of this.fires.values()) yield [f.on.x, f.on.z]; }

  /** Some time passes, and what burns is drawn anew. `bright`: how much the buildings gain in this view. */
  tick(dt: number, bright: number): void {
    this.t += dt;
    for (const [k, f] of this.fires) { f.heat = Math.min(1, Math.max(0, f.heat + (f.burns ? dt : -dt) / KINDLE_S)); if (!f.burns && !f.heat) this.fires.delete(k); }
    if (!this.any) { this.smoke?.setEnabled(false); this.glow?.setEnabled(false); return; }
    let n = 0, e = 0;
    for (const f of this.fires.values()) { n += f.flues.length * BILLOWS; e += f.embers.length; }
    if (this.m.length !== n * 16) { this.m = new Float32Array(n * 16); this.c = new Float32Array(n * 4); }
    if (this.gm.length !== e * 16) { this.gm = new Float32Array(e * 16); this.gc = new Float32Array(e * 4); }
    n = e = 0;
    for (const { on, flues, embers, heat } of this.fires.values()) {
      const at = (x: number, z: number): [number, number] => [on.x + x * on.c - z * on.s, on.z + x * on.s + z * on.c];
      flues.forEach((q, j) => {
        const [x, z] = at(q.at[0], q.at[2]), y = on.y + q.at[1] * on.k, [from, to] = SMOKE[q.sooty ? 'sooty' : 'pale'];
        for (let i = 0; i < BILLOWS; i++, n++) {
          const seed = on.phase * 7 + j * 2.3, w = this.t / WAY_S + seed + i / BILLOWS, b = billow(w - Math.floor(w), q.k * on.k, seed * 5 + i), r = b.r * heat, a = i * 1.7 + seed, c = Math.cos(a) * r, s = Math.sin(a) * r;
          // The wind blows to the east, however the building is turned.
          this.m.set([c, 0, s, 0, 0, r, 0, 0, -s, 0, c, 0, x + b.x, y + b.y, z + b.z, 1], n * 16);
          const l = bright * (i % 2 ? 0.95 : 1.04);
          this.c.set([l * (from[0] + (to[0] - from[0]) * b.pale), l * (from[1] + (to[1] - from[1]) * b.pale), l * (from[2] + (to[2] - from[2]) * b.pale), 1], n * 4);
        }
      });
      embers.forEach((q, j) => {
        const [x, z] = at(q.at[0], q.at[2] - (q.up ? 0 : 0.035)), y = on.y + (q.at[1] + (q.up ? 0.012 : 0)) * on.k, w = q.w, h = q.h * on.k, p = on.phase * 40 + j * 2.1;
        const flick = 0.9 + 0.07 * Math.sin(this.t * 5.3 + p) + 0.05 * Math.sin(this.t * 11.7 + p * 1.7);
        this.gm.set([w * on.c, 0, w * on.s, 0, ...(q.up ? [-q.h * on.s, 0, q.h * on.c] : [0, h, 0]), 0, 0, on.k, 0, 0, x, y, z, 1], e * 16);
        this.gc.set([flick, flick * (q.soft ? 0.8 : 1), flick * (q.soft ? 0.55 : 1), heat * (q.soft ? 0.42 * flick : 1)], e * 4);
        e++;
      });
    }
    this.smokeN = this.put(this.smoke ??= this.makeSmoke(), this.m, this.c, this.smokeN);
    this.glowN = this.put(this.glow ??= this.makeGlow(), this.gm, this.gc, this.glowN);
  }
  private put(mesh: Mesh, m: Float32Array, c: Float32Array, had: number): number {
    if (had !== m.length) { mesh.thinInstanceSetBuffer('matrix', m, 16, false); mesh.thinInstanceSetBuffer('color', c, 4, false); } else { mesh.thinInstanceBufferUpdated('matrix'); mesh.thinInstanceBufferUpdated('color'); }
    mesh.setEnabled(true);
    return m.length;
  }
  private made(m: Mesh, mat: StandardMaterial): Mesh { m.material = mat; m.isPickable = false; m.renderingGroupId = GROUP.ground; m.alwaysSelectAsActiveMesh = true; return m; }
  private makeSmoke(): Mesh {
    // Made high up, because feet are painted darker, and then brought down.
    const s = new Solid(), vd = new VertexData(); puff(s, 0, 9, 0, 1, [1, 1, 1]);
    vd.positions = s.out.positions.map((v, i) => (i % 3 === 1 ? v - 9 : v)); vd.normals = s.out.normals; vd.colors = s.out.colors; vd.indices = s.out.indices;
    const m = new Mesh('mapTown:smoke', this.ctx.scene); vd.applyToMesh(m);
    for (const l of this.lights) l.includedOnlyMeshes.push(m);
    return this.made(m, this.solid);
  }
  private makeGlow(): Mesh {
    const mat = this.glowMat = new StandardMaterial('mapGlowMat', this.ctx.scene), m = new Mesh('mapTown:glow', this.ctx.scene);
    mat.disableLighting = true; mat.emissiveColor = Color3.White(); mat.diffuseColor = Color3.Black(); mat.specularColor = Color3.Black(); mat.backFaceCulling = false; mat.zOffset = -3;
    markBuildings(mat);
    round().applyToMesh(m); m.hasVertexAlpha = true; m.alphaIndex = 9;
    return this.made(m, mat);
  }
  clear(): void { this.fires.clear(); this.smoke?.setEnabled(false); this.glow?.setEnabled(false); }
  dispose(): void { this.fires.clear(); this.smoke?.dispose(); this.glow?.dispose(); this.glowMat?.dispose(); this.smoke = this.glow = this.glowMat = null; this.smokeN = this.glowN = -1; }
}

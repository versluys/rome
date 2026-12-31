// The caravans on the map (#257): a driver on foot and two laden pack animals behind him, about a sixth as big as the man of
// an army. All of them together are a handful of meshes drawn as instances, so twenty cost as many draw calls as one.
// The animals and the man are Art's figures (../../style/troops) without the rider and the shield. They bring their own
// stride. What they carry is in caravan-model.ts. The files are fetched when the first caravan is to be drawn.
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { SideId } from '../../../shared/campaign';
import { loadTroops, LODS, motionOf, troopMaterial, troopMesh } from '../../style/troops/load';
import { STEPS, type MotionTable } from '../../style/troops/motion';
import { B, MAN_BONES, rigOf } from '../../style/troops/rig';
import type { Shape } from '../settlements/solid';
import { packShape, PACKS, trimShape, type Pack } from './caravan-model';
import { GROUP, type MapContext } from './layer';
import { mapColorOf } from './regions';

const PONY = 'ta_dust', MAN = 'ta_levy';
/** A metre of a caravan beside a metre of an army's man. */
export const CARAVAN_SIZE = 0.17; // a third of what it was (Eric, Dec 25)
/** Along the string, metres of its own: from the first animal to the driver, and to the second animal. */
export const DRIVER_M = 1.75, NEXT_M = 2.5;
/** Its two ends from the first animal. */
export const HEAD_M = 2.15, TAIL_M = 3.5;
/** Sizes of a man of the caravan on the screen, device pixels, from which the finer shapes are drawn. */
const FINE = 46, FINEST = 150;
/** The pony's coat is as pale as the desert. Darker, it stands out there and on snow. */
const COAT = [0.6, 0.47, 0.38] as const;

/** One caravan as it is drawn. Whoever moves it writes in here, and nothing is made anew for a frame. */
export interface Train {
  /** The first animal, km. */ x: number; z: number;
  /** Where the first animal and the driver look, radians from north toward east. */ face: number;
  /** From the first animal to the second, length 1. */ tx: number; tz: number;
  /** Km a second over the ground. */ speed: number;
  /** 1 full size, 0 gone. */ grow: number;
  /** How much of it is on land: less than 1 while it goes aboard a ship or comes ashore, 0 at sea. Left out, all of it. */ ashore?: number;
  readonly faction: SideId;
  packs: readonly [Pack, Pack];
  selected: boolean;
  /** How far each stride is, 0 to 1. */ pony: number; man: number;
}

/** A mesh that is drawn many times, and its buffers. The trade ships (traders.ts) are drawn with it too. */
export class Many {
  private readonly bufs: { readonly kind: string; readonly size: number; data: Float32Array }[];
  n = 0;
  constructor(readonly mesh: Mesh, kinds: readonly (readonly [string, number])[]) { this.bufs = [['matrix', 16] as const, ...kinds].map(([kind, size]) => ({ kind, size, data: new Float32Array(0) })); mesh.setEnabled(false); }
  data(k: number): Float32Array { return this.bufs[k]!.data; }
  /** Room for so many. */
  room(n: number): void {
    if (this.bufs[0]!.data.length >= n * 16) return;
    const most = Math.max(8, 2 ** Math.ceil(Math.log2(n)));
    for (const b of this.bufs) { b.data = new Float32Array(most * b.size); if (b.kind === 'dirt') for (let i = 0; i < most; i++) b.data.set([0.05, 0, (i * 0.37) % 1, 0], i * 4); this.mesh.thinInstanceSetBuffer(b.kind, b.data, b.size, false); }
  }
  done(on: boolean): void {
    const show = on && this.n > 0;
    if (this.mesh.isEnabled(false) !== show) this.mesh.setEnabled(show);
    if (!show) return;
    this.mesh.thinInstanceCount = this.n;
    for (const b of this.bufs) if (b.kind !== 'dirt') this.mesh.thinInstanceBufferUpdated(b.kind);
  }
}
/** Turned by `a` from north toward east, `s` as big, at x, y, z. */
function place(m: Float32Array, i: number, x: number, y: number, z: number, a: number, s: number, along = 1): void {
  const o = i * 16, c = Math.cos(a) * s, n = Math.sin(a) * s;
  m[o] = c; m[o + 1] = 0; m[o + 2] = -n; m[o + 3] = 0; m[o + 4] = 0; m[o + 5] = s; m[o + 6] = 0; m[o + 7] = 0;
  m[o + 8] = n * along; m[o + 9] = 0; m[o + 10] = c * along; m[o + 11] = 0; m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
}
/** Which row of its motions a figure shows, and how far toward the next. */
function pose(a: Float32Array, i: number, level: number, phase: number): void {
  const at = phase * STEPS, step = Math.floor(at) % STEPS, o = i * 4;
  a[o] = level * STEPS + step; a[o + 1] = level * STEPS + ((step + 1) % STEPS); a[o + 2] = a[o + 3] = at - Math.floor(at);
}
const levelOf = (t: MotionTable, v: number): number => { let near = 0; for (let k = 1; k < t.speeds.length; k++) if (Math.abs(t.speeds[k]! - v) < Math.abs(t.speeds[near]! - v)) near = k; return near; };
/** Standing still an animal shifts its weight this often a second. */
const REST = 0.2;

/** Part of a figure: only the triangles that `keep` lets through, with other colors. */
function part(m: Mesh, name: string, keep: (a: number, b: number, c: number) => boolean, paint: (c: Float32Array, v: number) => void): Mesh {
  const idx = m.getIndices()!, col = Float32Array.from(m.getVerticesData('color')!), out: number[] = [];
  for (let i = 0; i < idx.length; i += 3) if (keep(idx[i]!, idx[i + 1]!, idx[i + 2]!)) out.push(idx[i]!, idx[i + 1]!, idx[i + 2]!);
  for (let v = 0; v < col.length / 4; v++) paint(col, v);
  const c = m.clone(name, null)!;
  c.makeGeometryUnique();
  c.setVerticesData('color', col, false, 4); c.setIndices(out);
  return c;
}

export class CaravanLayer {
  /** By level of detail. Empty when the figures could not be loaded: the loads then stand on the ground by themselves. */
  private readonly ponies: Many[] = []; private readonly men: Many[] = []; private readonly tunics: Many[] = [];
  private readonly trim: Many; private readonly packs: ReadonlyMap<Pack, Many>;
  private readonly shadow: Many; private readonly ring: Many;
  private readonly pt = motionOf(PONY); private readonly mt = motionOf(MAN);
  private readonly tint = new Map<SideId, readonly [number, number, number]>();
  private colorOf(f: SideId): readonly [number, number, number] { let c = this.tint.get(f); if (!c) { const n = parseInt(mapColorOf(f).slice(1), 16); this.tint.set(f, c = [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]); } return c; }
  private readonly sink: number;
  visible = true;

  constructor(private readonly ctx: MapContext, lit: (m: Mesh) => void, flat: StandardMaterial, figures: boolean) {
    const { scene } = ctx, pony = troopMaterial(scene, PONY), anim = ['anim', 4] as const, dirt = ['dirt', 4] as const, color = ['color', 4] as const;
    this.sink = figures ? 0 : -0.72;
    const dress = (m: Mesh, mat: StandardMaterial): Mesh => { m.material = mat; m.hasVertexAlpha = false; lit(m); return m; };
    if (figures) {
      const man = troopMaterial(scene, MAN), hand = rigOf(MAN).handL.c;
      for (let k = 0; k < LODS; k++) {
        const p = troopMesh(scene, PONY, k), pb = p.getVerticesData('bone')!;
        this.ponies.push(new Many(dress(part(p, `caravanPony${k}`, v => pb[v * 4]! >= MAN_BONES, (c, v) => { for (let i = 0; i < 3; i++) c[v * 4 + i]! *= COAT[i]!; c[v * 4 + 3]! *= 0.4; }), pony), [anim, dirt]));
        p.dispose();
        const m = troopMesh(scene, MAN, k), mb = m.getVerticesData('bone')!, at = m.getVerticesData('position')!, c = m.getVerticesData('color')!;
        // His shield stays at home. What is black or turquoise on him, but not his hair, takes the color of his faction.
        const shield = (v: number): boolean => mb[v * 4] === B.handL && Math.hypot(at[v * 3]! - hand[0], at[v * 3 + 1]! - hand[1], at[v * 3 + 2]! - hand[2]) > 0.13;
        const cloth = (v: number): boolean => { const r = c[v * 4]!, g = c[v * 4 + 1]!, b = c[v * 4 + 2]!; return (b > r * 1.35 && g > r * 1.2) || (mb[v * 4] !== B.head && mb[v * 4] !== B.prop1 && Math.max(r, g, b) < 0.3 && b >= r * 0.92); };
        const held = (...v: number[]): boolean => v.some(shield), worn = (...v: number[]): boolean => v.every(cloth);
        this.men.push(new Many(dress(part(m, `caravanMan${k}`, (...v) => !held(...v) && !worn(...v), () => undefined), man), [anim, dirt]));
        this.tunics.push(new Many(dress(part(m, `caravanTunic${k}`, (...v) => !held(...v) && worn(...v), (col, v) => { const l = Math.max(col[v * 4]!, col[v * 4 + 1]!, col[v * 4 + 2]!); col[v * 4] = col[v * 4 + 1] = col[v * 4 + 2] = l > 0.35 ? 0.55 : 1; col[v * 4 + 3] = 0.05; }), man), [anim, dirt, color]));
        m.dispose();
      }
    }
    const pack = (name: string, s: Shape): Mesh => {
      const m = new Mesh(name, scene), vd = new VertexData(), n = s.positions.length / 3, bone = new Float32Array(n * 4), wgt = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { bone[i * 4] = B.hBody; wgt[i * 4] = 1; } // it rides on the animal's back
      vd.positions = s.positions; vd.normals = s.normals; vd.colors = s.colors; vd.indices = s.indices;
      vd.applyToMesh(m);
      m.setVerticesData('bone', bone, false, 4); m.setVerticesData('wgt', wgt, false, 4);
      return dress(m, pony);
    };
    this.trim = new Many(pack('caravanTrim', trimShape()), [anim, dirt, color]);
    this.packs = new Map(PACKS.map(p => [p, new Many(pack(`caravanPack-${p}`, packShape(p)), [anim, dirt])]));
    const lying = (name: string, rows: readonly (readonly [number, readonly [number, number, number, number]])[], order: number): Many => {
      const pos: number[] = [], col: number[] = [], idx: number[] = [], n = 28, w = rows.length;
      for (let i = 0; i <= n; i++) for (const [r, c] of rows) { const a = (2 * Math.PI * i) / n; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); col.push(...c); }
      for (let i = 0; i < n; i++) for (let k = 0; k < w - 1; k++) { const a = i * w + k, c = a + w; idx.push(a, a + 1, c, a + 1, c + 1, c); }
      const m = new Mesh(name, scene), vd = new VertexData();
      vd.positions = pos; vd.colors = col; vd.indices = idx; vd.applyToMesh(m);
      m.hasVertexAlpha = true; m.material = flat; m.isPickable = false; m.alwaysSelectAsActiveMesh = true; m.renderingGroupId = GROUP.highlight; m.alphaIndex = order;
      return new Many(m, []);
    };
    const dark = (a: number) => [0.03, 0.02, 0.01, a] as const, gold = (a: number) => [1, 0.88, 0.5, a] as const;
    this.shadow = lying('caravanShadow', [[0, dark(0.6)], [0.42, dark(0.5)], [0.74, dark(0.18)], [1, dark(0)]], 1);
    this.ring = lying('caravanRing', [[0.86, gold(0)], [0.92, gold(0.95)], [0.98, gold(0.95)], [1.06, gold(0)]], 2);
  }

  /** Draw them all. `k`: km for a metre of an army's man. `px`: how big a man of a caravan is on the screen, device pixels. */
  draw(trains: readonly Train[], k: number, px: number, dt: number): void {
    const s = k * CARAVAN_SIZE, lod = px > FINEST ? 0 : px > FINE ? 1 : 2, { trim, packs, shadow, ring, pt, mt } = this, N = trains.length, y = this.ctx.groundY;
    const pony = this.ponies[lod], man = this.men[lod], tunic = this.tunics[lod];
    trim.room(N * 2); shadow.room(N * 3); ring.room(N); pony?.room(N * 2); man?.room(N); tunic?.room(N);
    for (const p of packs.values()) { p.room(N * 2); p.n = 0; }
    let a = 0, b = 0, r = 0, w = 0;
    for (const t of trains) {
      const all = t.grow * (t.ashore ?? 1);
      if (all <= 0) continue;
      const g = s * all, v = t.speed / s, pl = levelOf(pt, v), ml = levelOf(mt, v), c = this.colorOf(t.faction);
      // The stride goes on with the ground they cover, so a hoof stays where it is put down.
      t.pony += pl ? (v * dt) / pt.strides[pl]! : dt * REST; t.pony -= Math.floor(t.pony);
      t.man += ml ? (v * dt) / mt.strides[ml]! : dt * REST; t.man -= Math.floor(t.man);
      const fx = Math.sin(t.face), fz = Math.cos(t.face), back = Math.atan2(-t.tx, -t.tz);
      for (let i = 0; i < 2; i++) {
        const x = t.x + (i ? t.tx * NEXT_M * s : 0), z = t.z + (i ? t.tz * NEXT_M * s : 0), at = y(x, z) + this.sink * g, face = i ? back : t.face, ph = i ? (t.pony + 0.37) % 1 : t.pony, p = packs.get(t.packs[i]!)!;
        if (pony) { place(pony.data(0), a, x, at, z, face, g); pose(pony.data(1), a, pl, ph); }
        place(trim.data(0), a, x, at, z, face, g); pose(trim.data(1), a, pl, ph); { const o = trim.data(3), j = a * 4; o[j] = c[0]; o[j + 1] = c[1]; o[j + 2] = c[2]; o[j + 3] = 1; }
        place(p.data(0), p.n, x, at, z, face, g); pose(p.data(1), p.n, pl, ph); p.n++;
        // The light comes from the west, so the shadow reaches a little to the east.
        place(shadow.data(0), w++, x + 0.22 * g, y(x, z) + 0.03 * g, z - 0.05 * g, face, g * 0.72, 1.75);
        a++;
      }
      const mx = t.x + fx * DRIVER_M * s, mz = t.z + fz * DRIVER_M * s, my = y(mx, mz);
      if (man && tunic) {
        place(man.data(0), b, mx, my, mz, t.face, g); pose(man.data(1), b, ml, t.man);
        place(tunic.data(0), b, mx, my, mz, t.face, g); pose(tunic.data(1), b, ml, t.man); { const o = tunic.data(3), j = b * 4; o[j] = c[0]; o[j + 1] = c[1]; o[j + 2] = c[2]; o[j + 3] = 1; }
        place(shadow.data(0), w++, mx + 0.15 * g, my + 0.03 * g, mz, t.face, g * 0.5);
        b++;
      }
      if (t.selected) {
        // Round all of them: from the driver's end to the tail of the last.
        const hx = t.x + fx * HEAD_M * s, hz = t.z + fz * HEAD_M * s, ex = t.x + t.tx * TAIL_M * s, ez = t.z + t.tz * TAIL_M * s, len = Math.hypot(hx - ex, hz - ez) / 2;
        place(ring.data(0), r++, (hx + ex) / 2, y((hx + ex) / 2, (hz + ez) / 2) + 0.05 * g, (hz + ez) / 2, Math.atan2(hx - ex, hz - ez), 1.35 * g, (len + 0.35 * s) / (1.35 * s));
      }
    }
    trim.n = a; shadow.n = w; ring.n = r;
    trim.done(this.visible); shadow.done(this.visible); ring.done(this.visible);
    for (const p of packs.values()) p.done(this.visible);
    this.ponies.forEach((m, i) => { m.n = i === lod ? a : 0; m.done(this.visible); });
    this.men.forEach((m, i) => { m.n = i === lod ? b : 0; m.done(this.visible); });
    this.tunics.forEach((m, i) => { m.n = i === lod ? b : 0; m.done(this.visible); });
  }
}

/** Fetch the figures and make the layer. */
export async function caravanLayer(ctx: MapContext, lit: (m: Mesh) => void, flat: StandardMaterial): Promise<CaravanLayer> {
  const figures = await loadTroops([PONY, MAN]);
  return new CaravanLayer(ctx, lit, flat, figures);
}

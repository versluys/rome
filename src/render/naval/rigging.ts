// The rigs of all ships (#379): masts that stand on the hulls, and yards and sails that the crews swing to the wind, furl against it, and
// lose when the mast goes or the sail burns. The shapes and the rules are in style/ships/rig.ts.
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { fit, holders, type SeaBattle, type Wind } from '../../naval';
import { chain } from '../style/hero/geom';
import { buildRig, haul, onShip, RIGS, sailPose, trim, type Trim } from '../style/ships/rig';
import { SKINS, type Bag, type Skin } from '../style/ships/shapes';
import { sailSkin, skinned, skinOf } from '../style/ships/skin';
import type { Geo } from '../style/hero/geom';
import { Lines, matrixAt, put, write } from './lines';
import { Many } from './many';
import { fleets, kindOf, MODEL, type Owners } from './models';
import type { Spot } from './places';

interface Sheet { readonly yard: Many; readonly furl: Many; readonly cloth: Readonly<Record<'right' | 'left' | 'tornRight' | 'tornLeft', Many | null>> }
interface Pieces { readonly stand: readonly Many[]; readonly wreck: readonly Many[]; readonly flag: Many | null; readonly sails: readonly Sheet[] }
/** With less hull than this the mast has gone (MAST in the rules). */
const STANDS = 50;
export class Rigging {
  private readonly kinds = new Map<string, Pieces>(); private readonly ropes: Lines; private readonly one = new Float32Array(16); private readonly burnt = new Set<number>();
  /** How the sails of each ship stand now. */
  readonly trims: Trim[][]; /** What throws a shadow. */ readonly meshes: Mesh[] = [];
  constructor(scene: Scene, private readonly b: SeaBattle, owners: Owners, size: number) {
    this.trims = b.ships.map(s => RIGS[MODEL[s.navy]].sails.map(x => { const t = trim(x.kind, s.heading, b.wind.to, b.wind.force); return { ...t }; }));
    for (const { side, navy, key: kind, count: most } of fleets(b.ships)) for (const near of [true, false]) {
      const r = buildRig(MODEL[navy], near ? 0 : 2, owners[side]), key = `${kind} ${near}`, many = (name: string, g: Geo, stuff: Skin | 'sail'): Many => { const m = skinned(scene, `rig-${key}-${name}`, g); m.material = stuff === 'sail' ? sailSkin(scene, owners[side], size) : skinOf(scene, stuff, size); m.receiveShadows = true; this.meshes.push(m); return new Many(m, most); }, all = (name: string, b: Bag): Many[] => SKINS.filter(q => b[q].verts).map(q => many(`${name}-${q}`, b[q], q));
      this.kinds.set(key, { stand: all('stand', r.stand), wreck: all('wreck', r.wreck), flag: near ? many('flag', r.flag, 'linen') : null, sails: r.sails.map((x, i) => ({ yard: many(`yard${i}`, x.yard, 'timber'), furl: many(`furl${i}`, x.furl, 'linen'), cloth: { right: many(`r${i}`, x.right, 'sail'), left: x.left.verts ? many(`l${i}`, x.left, 'sail') : null, tornRight: many(`tr${i}`, x.tornRight, 'sail'), tornLeft: x.tornLeft.verts ? many(`tl${i}`, x.tornLeft, 'sail') : null } })) });
    }
    this.ropes = new Lines(scene, 'rig-ropes', 700, [0.62, 0.52, 0.36], 0);
  }
  /** Men are at work on the ropes of this ship: from 0, at rest, to 1. */
  busy(id: number): number { return this.trims[id]!.reduce((n, t) => Math.max(n, 1 - Math.abs(2 * t.set - 1)), 0); }
  /** `near`: the ships he sees close by. `dt`: seconds of the battle that have gone by. */
  draw(hulls: Float32Array, near: Uint8Array, time: number, wind: Wind, dt: number): void {
    for (const k of this.kinds.values()) { for (const m of [...k.stand, ...k.wreck]) m.begin(); k.flag?.begin(); for (const s of k.sails) { s.yard.begin(); s.furl.begin(); for (const c of Object.values(s.cloth)) c?.begin(); } }
    this.ropes.begin();
    for (const s of this.b.ships) {
      if (s.gone || s.sink >= 1) continue;
      const rig = RIGS[MODEL[s.navy]], close = near[s.id]! > 0, k = this.kinds.get(`${kindOf(s)} ${close}`)!, o = s.id * 16, hull = matrixAt(hulls, o);
      if (s.hull <= STANDS) { for (const m of k.wreck) m.add(hulls, o); continue; }
      for (const m of k.stand) m.add(hulls, o); if (s.fire > 0.42) this.burnt.add(s.id);
      const down = !fit(s) || s.grip !== null || holders(this.b, s).length > 0, cloth = !this.burnt.has(s.id), torn = s.hull < 90;
      if (k.flag && s.taken === null) { const p = put(hulls, o, rig.flag), a = wind.to + 0.14 * Math.sin(time * 2.6 + s.id), c = Math.cos(a), n = Math.sin(a), l = 0.55 + 0.45 * Math.min(1, wind.force * 1.6); this.one.set([c, 0, -n, 0, 0, 1, 0, 0, n * l, -0.35 * (1 - l), c * l, 0, p[0], p[1], p[2], 1]); k.flag.add(this.one, 0); }
      rig.sails.forEach((sail, i) => {
        const t = this.trims[s.id]![i]!, want = trim(sail.kind, s.heading, wind.to, wind.force, t.swing), piece = k.sails[i]!; if (down) want.set = 0;
        haul(t, want, sail.kind, dt);
        const pose = sailPose(sail, t, (0.05 + 0.05 * wind.force) * Math.sin(time * 1.9 + s.id * 1.3 + i) + 0.03 * Math.sin(time * 5.3 + s.id)), yard = chain(pose.yard, hull);
        piece.yard.add(write(yard, this.one), 0);
        if (cloth && t.set < 0.12) piece.furl.add(this.one, 0);
        else if (cloth) piece.cloth[t.fill < 0 ? (torn ? 'tornLeft' : 'left') : torn ? 'tornRight' : 'right']?.add(write(chain(pose.cloth, hull), this.one), 0);
        if (!close) return;
        // Sheets from the corners of the sail and braces from the ends of the yard, to where the men hold them. They go wherever the wind has the sail.
        const side = sail.kind === 'square' ? 0 : t.swing <= 0 ? 1 : -1, w = chain(pose.cloth, hull);
        const held = (p: Spot, e: number): Spot => put(hulls, o, [Math.abs(p[0]) * e, p[1], p[2]]);
        if (cloth) sail.clews.forEach(c => this.ropes.rope(onShip(w, c as [number, number, number]), held(sail.sheet, side || Math.sign(c[0])), 0.15 + 0.4 * (1 - t.set), 3));
        if (side) this.ropes.rope(onShip(yard, sail.yard[0]), held(sail.brace, -side), 0.12, 2, 0.03); else for (const e of [0, 1] as const) this.ropes.rope(onShip(yard, sail.yard[e]), held(sail.brace, e ? 1 : -1), 0.35, 3, 0.03);
      });
    }
    for (const k of this.kinds.values()) { for (const m of [...k.stand, ...k.wreck]) m.end(); k.flag?.end(); for (const s of k.sails) { s.yard.end(); s.furl.end(); for (const c of Object.values(s.cloth)) c?.end(); } }
    this.ropes.end();
  }
}

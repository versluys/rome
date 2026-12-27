// The marines on the decks, the arrows between the ships and the bolts of the machines (#379). Simple figures, for they are seen from
// far above: a tunic in the colors of their navy and a shield in the color of their side.
import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { CRAFT, fit, holders, type SeaBattle, type SeaEvent } from '../../naval';
import { FACTION_COLORS } from '../style/palettes';
import { SHIPS } from '../style/ships/fleet';
import { Many } from './many';
import { cross, DECKS, flight, over, post, stand, type Spot } from './places';
import { MODEL } from './models';

const rgb = (hex: string): number[] => { const c = Color3.FromHexString(hex).toLinearSpace(); return [c.r ** 0.4545, c.g ** 0.4545, c.b ** 0.4545, 1]; };
/** The place of a point of a ship in the world. */
const put = (m: Float32Array, o: number, p: Spot): Spot => [0, 1, 2].map(k => m[o + k]! * p[0] + m[o + 4 + k]! * p[1] + m[o + 8 + k]! * p[2] + m[o + 12 + k]!) as unknown as Spot;
interface Fall { readonly at: Spot; readonly face: number; readonly body: number[]; readonly shield: number[]; ago: number }
interface Shot { readonly from: Spot; readonly to: Spot; readonly high: number; readonly takes: number; readonly long: number; ago: number }

export class Crew {
  private readonly body: Many; private readonly shield: Many; private readonly shots: Many; private readonly one = new Float32Array(16);
  private readonly had: number[]; private falls: Fall[] = []; private flying: Shot[] = []; private seed = 7;
  constructor(scene: Scene, private readonly b: SeaBattle, private readonly colors: readonly [string, string]) {
    const most = b.ships.reduce((n, s) => n + CRAFT[s.navy].men, 0) + 60;
    this.body = new Many(figure(scene), most, true); this.shield = new Many(disc(scene), most, true); this.shots = new Many(shaft(scene), 700);
    this.had = b.ships.map(s => s.men);
  }
  private chance(): number { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  /** Arrows fly to where she is now: the ships are slow and the way is short. */
  hear(e: SeaEvent): void {
    if (e.kind !== 'arrows' && e.kind !== 'bolt') return;
    const a = this.b.ships[e.by]!, x = this.b.ships[e.ship]!, far = Math.hypot(a.x - x.x, a.z - x.z), spread = (m: number): number => (this.chance() - 0.5) * m, ya = 3.6, bolt = e.kind === 'bolt';
    for (let i = 0; i < e.shots; i++) {
      const long = CRAFT[x.navy].length * 0.6, k = spread(long), n = Math.sin(x.heading), c = Math.cos(x.heading), wide = bolt && e.hit ? 0 : spread(9);
      this.flying.push({ from: [a.x + spread(4), ya, a.z + spread(4)], to: [x.x + n * k + c * wide, e.hit || Math.abs(wide) < 2.5 ? 2 : -0.5, x.z + c * k - n * wide], high: bolt ? far * 0.03 : far * 0.2, takes: far / (bolt ? 75 : 32) + 0.1, long: bolt ? 2.6 : 1.3, ago: -this.chance() * (bolt ? 0 : 1.1) });
    }
    if (this.flying.length > 700) this.flying.splice(0, this.flying.length - 700);
  }
  /** `hulls`: sixteen numbers for the hull of each ship, as it is drawn now. */
  draw(hulls: Float32Array, time: number, dt: number): void {
    for (const m of [this.body, this.shield, this.shots]) m.begin();
    for (const s of this.b.ships) {
      const was = this.had[s.id]!; this.had[s.id] = s.men;
      if (s.gone || s.sink > 0.25) continue;
      const foe = s.grip === null ? null : this.b.ships[s.grip]!, come = holders(this.b, s), body = rgb(FACTION_COLORS[SHIPS[MODEL[s.navy]].faction].lead), side = rgb(this.colors[s.side]);
      // A prize has a few of the victors aboard.
      if (s.taken !== null) { const v = rgb(this.colors[s.taken]); for (let i = 0; i < 4; i++) this.man(put(hulls, s.id * 16, post(s.navy, i * 2)), s.heading, 0, v, v); continue; }
      if (!fit(s)) continue;
      const place = (i: number): { at: Spot; face: number; fights: boolean } => {
        if (foe) {
          const go = over(i, s.held);
          if (go > 0) {
            const [half, along] = abeam(foe, s), a = put(hulls, s.id * 16, post(s.navy, i)), z = put(hulls, foe.id * 16, stand(foe.navy, i, half, along));
            const deck = DECKS[s.navy], bow = put(hulls, s.id * 16, [0, deck.y, deck.to + 1]);
            return { at: cross(a, bow, z, go, s.navy === 'span'), face: go < 1 ? Math.atan2(z[0] - a[0], z[2] - a[2]) : foe.heading - half * Math.PI / 2, fights: go === 1 };
          }
        } else if (come.length && come[0]!.held > 1 && i < 10) { const [half, along] = abeam(s, come[0]!); return { at: put(hulls, s.id * 16, stand(s.navy, i, half === 1 ? -1 : 1, along)), face: s.heading + half * Math.PI / 2, fights: come[0]!.held > 4 }; }
        return { at: put(hulls, s.id * 16, post(s.navy, i)), face: s.heading + ((i * 7) % 5 - 2) * 0.12, fights: false };
      };
      for (let i = 0; i < s.men; i++) {
        const p = place(i), beat = time * 5.2 + i * 2.3 + s.id, step = p.fights ? 0.28 * Math.max(0, Math.sin(beat)) : 0;
        this.man([p.at[0] + Math.sin(p.face) * step, p.at[1] + (p.fights ? 0.08 * Math.abs(Math.sin(beat)) : 0), p.at[2] + Math.cos(p.face) * step], p.face, p.fights ? 0.3 * Math.max(0, Math.sin(beat)) : 0, body, side);
      }
      for (let i = s.men; i < was; i++) { const p = place(i); this.falls.push({ at: p.at, face: p.face, body, shield: side, ago: 0 }); }
    }
    this.falls = this.falls.filter(f => (f.ago += dt) < 2.2);
    for (const f of this.falls) this.man([f.at[0], f.at[1] - Math.max(0, f.ago - 1.4) * 0.6, f.at[2]], f.face, -1.5 * Math.min(1, f.ago * 2.2), f.body, f.shield);
    this.flying = this.flying.filter(s => (s.ago += dt) < s.takes);
    for (const s of this.flying) if (s.ago > 0) this.shaftAt(flight(s.from, s.to, s.ago / s.takes, s.high), flight(s.from, s.to, Math.min(1, s.ago / s.takes + 0.02), s.high), s.long);
    for (const m of [this.body, this.shield, this.shots]) m.end();
  }
  /** One man on his feet, who leans forward by `lean`. A little larger than life, to be seen. */
  private man(p: Spot, face: number, lean: number, body: number[], shield: number[]): void {
    const c = Math.cos(face), n = Math.sin(face), l = Math.cos(lean), t = Math.sin(lean), k = 1.15;
    this.one.set([c * k, 0, -n * k, 0, n * t * k, l * k, c * t * k, 0, n * l * k, -t * k, c * l * k, 0, p[0], p[1], p[2], 1]);
    this.body.add(this.one, 0, body); this.shield.add(this.one, 0, shield);
  }
  private shaftAt(p: Spot, q: Spot, long: number): void {
    let d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]]; const len = Math.hypot(...d) || 1; d = d.map(v => v / len);
    const s = Math.hypot(d[0]!, d[2]!) || 1, r = [d[2]! / s, 0, -d[0]! / s], u = [d[1]! * r[2]! - d[2]! * r[1]!, d[2]! * r[0]! - d[0]! * r[2]!, d[0]! * r[1]! - d[1]! * r[0]!], w = long > 2 ? 0.16 : 0.07;
    this.one.set([r[0]! * w, r[1]! * w, r[2]! * w, 0, u[0]! * w, u[1]! * w, u[2]! * w, 0, d[0]! * long, d[1]! * long, d[2]! * long, 0, ...p, 1]); this.shots.add(this.one, 0);
  }
}
/** The side of `x` that the other lies at, and how far along her it is. */
function abeam(x: { x: number; z: number; heading: number }, o: { x: number; z: number; heading: number; navy: keyof typeof CRAFT; grip: number | null }): [1 | -1, number] {
  // The bow is what lies at her, not the middle of the ship.
  const l = CRAFT[o.navy].length * 0.35, dx = o.x + Math.sin(o.heading) * l - x.x, dz = o.z + Math.cos(o.heading) * l - x.z;
  return [dx * Math.cos(x.heading) - dz * Math.sin(x.heading) > 0 ? 1 : -1, dx * Math.sin(x.heading) + dz * Math.cos(x.heading)];
}
/** A round body from rings of [radius across, height, radius ahead, light], with a color for each ring. */
function turned(scene: Scene, name: string, rings: readonly (readonly [number, number, number, readonly [number, number, number]])[], n: number, light = 0.35): Mesh {
  const m = new Mesh(name, scene), v = new VertexData(), pos: number[] = [], col: number[] = [], idx: number[] = [], nrm: number[] = [];
  for (const [rx, y, rz, c] of rings) for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; pos.push(Math.cos(a) * rx, y, Math.sin(a) * rz); col.push(...c, 1); }
  for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < n; i++) { const a = r * n + i, b = r * n + (i + 1) % n; idx.push(a, a + n, b, b, a + n, b + n); }
  VertexData.ComputeNormals(pos, idx, nrm); v.positions = pos; v.colors = col; v.indices = idx; v.normals = nrm; v.applyToMesh(m);
  const mat = new StandardMaterial(name, scene); mat.specularColor = Color3.Black(); mat.emissiveColor = new Color3(light, light, light).scale(0.4); mat.backFaceCulling = false;
  m.material = mat; m.isPickable = false; m.alwaysSelectAsActiveMesh = true; return m;
}
const WHITE = [1, 1, 1] as const, SHADE = [0.62, 0.62, 0.62] as const;
const figure = (scene: Scene): Mesh => turned(scene, 'marine', [[0.24, 0, 0.18, SHADE], [0.22, 0.7, 0.16, SHADE], [0.3, 1.3, 0.2, WHITE], [0.1, 1.5, 0.1, WHITE], [0.15, 1.62, 0.15, [1.3, 1.05, 0.85]], [0.02, 1.88, 0.02, [1.5, 1.25, 0.8]]], 6);
function disc(scene: Scene): Mesh { const m = turned(scene, 'marine-shield', [[0.42, 0, 0.42, WHITE], [0.38, 0.07, 0.38, WHITE], [0.02, 0.12, 0.02, SHADE]], 8, 0.5); m.rotation.x = Math.PI / 2; m.position.set(-0.24, 1.05, 0.28); m.bakeCurrentTransformIntoVertices(); return m; }
function shaft(scene: Scene): Mesh { const m = turned(scene, 'shaft', [[1, -0.5, 1, [0.95, 0.9, 0.78]], [1, 0.5, 1, [0.95, 0.9, 0.78]]], 3, 1.6); m.rotation.x = Math.PI / 2; m.bakeCurrentTransformIntoVertices(); return m; }

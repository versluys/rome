// Ships on fire (#379): flames that lick along the deck and up the rig, and smoke that the wind carries off.
import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { RIGS } from '../style/ships/rig';
import type { SeaBattle, Vessel, Wind } from '../../naval';
import { put } from './lines';
import { Many } from './many';
import { MODEL } from './models';
import { DECKS, type Spot } from './places';

/** A number from 0 to 1 that is always the same for the same place in the list. */
const dice = (a: number, b: number): number => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
/** Where it burns on a ship: more places the more of it burns, outward from where it began, and up the mast once the sails have caught. */
export function hearths(s: Pick<Vessel, 'id' | 'navy' | 'fire' | 'hull'>): { readonly at: Spot; readonly size: number }[] {
  const d = DECKS[s.navy], n = Math.ceil(s.fire * 13), out: { at: Spot; size: number }[] = [], mid = d.from + (d.to - d.from) * (0.25 + 0.5 * dice(s.id, 1));
  for (let i = 0; i < n; i++) { const far = (i / 13) * (d.to - d.from) * 0.95 * (dice(s.id, i + 9) - 0.5) * 2; out.push({ at: [(dice(s.id, i + 30) - 0.5) * 2 * d.wide * 1.2, d.y, Math.max(d.from - 1.5, Math.min(d.to + 1.5, mid + far))], size: 1.0 + 2.6 * s.fire * (0.55 + 0.45 * dice(s.id, i + 50)) }); }
  if (s.fire > 0.3 && s.hull > 50) for (const m of RIGS[MODEL[s.navy]].masts) for (let i = 0; i < 4; i++) { const t = 0.2 + 0.2 * i; if (s.fire > 0.28 + 0.09 * i) out.push({ at: [m.foot[0] + (m.head[0] - m.foot[0]) * t, m.foot[1] + (m.head[1] - m.foot[1]) * t, m.foot[2] + (m.head[2] - m.foot[2]) * t], size: 1.5 }); }
  return out;
}

const PUFFS = 9;
export class Blaze {
  private readonly fire: Many; private readonly smoke: Many; private readonly one = new Float32Array(16);
  constructor(scene: Scene, ships: number) { this.fire = new Many(flame(scene), Math.min(1400, ships * 60), true); this.smoke = new Many(puff(scene), Math.min(1000, ships * 50), true); }
  /** `right` and `up`: those of the camera, so that the smoke always faces him. */
  draw(b: SeaBattle, hulls: Float32Array, time: number, wind: Wind, right: Spot, up: Spot): void {
    this.fire.begin(); this.smoke.begin();
    for (const s of b.ships) {
      if (s.fire <= 0 || s.gone || s.sink > 0.6) continue;
      const all = hearths(s);
      all.forEach(({ at, size }, i) => {
        const p = put(hulls, s.id * 16, at);
        for (let k = 0; k < 3; k++) { // three tongues at every place, each with a beat of its own
          const t = time * (2.1 + 0.5 * k) + dice(s.id * 7 + i, k) * 9, f = t - Math.floor(t), turn = dice(i, k + 3) * 6.28 + time * 0.7, w = size * (0.55 - 0.25 * f) * (k ? 0.8 : 1), h = size * (0.9 + 1.1 * Math.sin(Math.PI * Math.min(1, f + 0.15))) * (k ? 0.75 : 1), c = Math.cos(turn), n = Math.sin(turn), lean = wind.force * 0.55 * h;
          this.one.set([c * w, 0, -n * w, 0, Math.sin(wind.to) * lean, h, Math.cos(wind.to) * lean, 0, n * w, 0, c * w, 0, p[0] + (dice(i, k) - 0.5) * size * 0.7, p[1] - 0.1 + f * 0.25 * size, p[2] + (dice(k, i) - 0.5) * size * 0.7, 1]);
          this.fire.add(this.one, 0, [1, 1, 1, 1 - f * f * 0.8]);
        }
      });
      const n = Math.min(5, 2 + Math.floor(s.fire * 5));
      for (let j = 0; j < n; j++) { const h = all[Math.floor(j * all.length / n)]!, p = put(hulls, s.id * 16, h.at); for (let k = 0; k < PUFFS; k++) {
        const t = time / 6.5 + k / PUFFS + dice(s.id, j) , f = t - Math.floor(t), d = f * 6.5 * (1.2 + 4.2 * wind.force), r = (0.8 + 5.2 * f) * (0.5 + 0.7 * s.fire), x = p[0] + Math.sin(wind.to) * d + (dice(k, j + s.id) - 0.5) * 2 * f, y = p[1] + 1.5 + 15 * f * (1 - 0.35 * wind.force), z = p[2] + Math.cos(wind.to) * d + (dice(j, k + s.id) - 0.5) * 2 * f, shade = 0.13 + 0.42 * f;
        this.one.set([right[0] * r, right[1] * r, right[2] * r, 0, up[0] * r, up[1] * r, up[2] * r, 0, 0, 0, 1, 0, x, y, z, 1]); this.smoke.add(this.one, 0, [shade, shade, shade * 1.04, Math.min(1, f * 8) * (1 - f) * (0.65 + 0.35 * s.fire)]);
      } }
    }
    this.fire.end(); this.smoke.end();
  }
}
function lightless(scene: Scene, m: Mesh, name: string, first: boolean): Mesh {
  const mat = new StandardMaterial(name, scene); mat.disableLighting = true; mat.emissiveColor = Color3.White(); mat.backFaceCulling = false; mat.disableDepthWrite = true;
  m.material = mat; m.hasVertexAlpha = true; m.isPickable = false; m.alwaysSelectAsActiveMesh = true; m.alphaIndex = first ? 10 : 20; return m;
}
/** A tongue of fire: two crossed blades, white hot below and red at the tip. */
function flame(scene: Scene): Mesh {
  const m = new Mesh('flame', scene), v = new VertexData(), pos: number[] = [], col: number[] = [], idx: number[] = [], rows: readonly (readonly [number, number, number, number, number, number])[] = [[0.75, 0, 1, 0.80, 0.35, 0.85], [1, 0.22, 1, 0.62, 0.16, 0.85], [0.72, 0.5, 1, 0.36, 0.06, 0.6], [0.34, 0.78, 0.85, 0.18, 0.03, 0.35], [0, 1, 0.6, 0.08, 0.02, 0]];
  for (let b = 0; b < 3; b++) { const c = Math.cos(b * Math.PI / 3), n = Math.sin(b * Math.PI / 3), o = pos.length / 3; for (const [w, y, r, g, bl, a] of rows) for (const e of [-1, 0, 1]) { pos.push(e * w * c, y, e * w * n); col.push(r, e ? g * 0.7 : g, e ? bl * 0.4 : bl, e ? 0 : a); } for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < 2; j++) { const a = o + i * 3 + j; idx.push(a, a + 1, a + 3, a + 3, a + 1, a + 4); } }
  v.positions = pos; v.colors = col; v.indices = idx; v.normals = pos.map((_, i) => (i % 3 === 1 ? 1 : 0)); v.applyToMesh(m); return lightless(scene, m, 'flame', true);
}
/** A soft round puff: thick in the middle and nothing at its edge. */
function puff(scene: Scene): Mesh {
  const m = new Mesh('smoke', scene), v = new VertexData(), pos = [0, 0, 0], col = [1, 1, 1, 0.9], idx: number[] = [], N = 12;
  for (const [r, a] of [[0.45, 0.62], [0.78, 0.2], [1, 0]] as const) for (let i = 0; i < N; i++) { const t = i / N * Math.PI * 2; pos.push(Math.cos(t) * r, Math.sin(t) * r, 0); col.push(1, 1, 1, a); }
  for (let i = 0; i < N; i++) { const j = (i + 1) % N; idx.push(0, 1 + i, 1 + j); for (let k = 0; k < 2; k++) { const a = 1 + k * N + i, b = 1 + k * N + j; idx.push(a, a + N, b, b, a + N, b + N); } }
  v.positions = pos; v.colors = col; v.indices = idx; v.normals = pos.map((_, i) => (i % 3 === 2 ? -1 : 0)); v.applyToMesh(m); return lightless(scene, m, 'smoke', false);
}

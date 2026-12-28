// The oars (#379): each turns in its own port, dips and pulls. Those that broke in a scrape are stumps or gone, and where another ship
// lies alongside they are drawn in. The poses are numbers only, so they are tested headless; `Oars` draws them.
import type { Scene } from '@babylonjs/core/scene';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CRAFT, fit, rows, type Navy, type Vessel } from '../../naval';
import { SHIPS } from '../style/ships/fleet';
import { buildOar, buildStub } from '../style/ships/galley';
import { LIVERY } from '../style/ships/livery';
import { TIERS } from '../style/ships/hulls';
import { skinned, skinOf } from '../style/ships/skin';
import { Many } from './many';
import { fleets, kindOf, MODEL, type Owners } from './models';

/** How a bank of oars moves: how hard it pulls (less than 0 backs water), where in the stroke it is, how far the oars are drawn in, and how limp they hang. */
export interface Stroke { readonly pull: number; readonly phase: number; readonly inward: number; readonly limp: number }
/** The height over the water its blade should have: under it on the pull, over it on the way back, and just clear at rest. */
const blade = (k: Stroke): number => { const a = Math.min(1, Math.abs(k.pull)); return 0.22 * (1 - a) + a * (Math.sin(k.phase) * (k.pull < 0 ? -1 : 1) > 0 ? -0.30 * Math.pow(Math.abs(Math.sin(k.phase)), 0.5) : 0.75 * Math.pow(Math.abs(Math.sin(k.phase)), 0.8)) - 0.5 * k.limp; };
/** The matrix of an oar that turns at (x, y, z) of a ship whose hull is `h` (sixteen numbers from `o`). `e`: 1 right, -1 left. */
export function oarPose(h: Float32Array, o: number, e: 1 | -1, x: number, y: number, z: number, long: number, k: Stroke, out: Float32Array): Float32Array {
  const px = e * x, wy = h[o + 1]! * px + h[o + 5]! * y + h[o + 9]! * z + h[o + 13]!, tilt = Math.asin(Math.max(-1, Math.min(1, h[o + 1]! * e))), down = Math.asin(Math.max(-0.75, Math.min(0.9, (wy - blade(k)) / long))) + tilt, a = Math.min(1, Math.abs(k.pull)), sweep = 0.44 * a * Math.cos(k.phase) * (1 - k.inward) - 0.55 * k.inward;
  // The oar lies along its own x: out over the water, down to it, and swung toward the bow.
  const cd = Math.cos(down * (1 - k.inward * 0.6)), sd = Math.sin(down * (1 - k.inward * 0.6)), cs = Math.cos(sweep), ss = Math.sin(sweep), X = [e * cd * cs, -sd, cd * ss], Y = [e * sd * cs, cd, sd * ss], Z = [X[1]! * Y[2]! - X[2]! * Y[1]!, X[2]! * Y[0]! - X[0]! * Y[2]!, X[0]! * Y[1]! - X[1]! * Y[0]!], back = -long * 0.60 * k.inward;
  const p = [px + X[0]! * back, y + X[1]! * back, z + X[2]! * back];
  [X, Y, Z].forEach((v, i) => { for (let j = 0; j < 3; j++) out[i * 4 + j] = h[o + j]! * v[0]! + h[o + 4 + j]! * v[1]! + h[o + 8 + j]! * v[2]!; out[i * 4 + 3] = 0; });
  for (let j = 0; j < 3; j++) out[12 + j] = h[o + j]! * p[0]! + h[o + 4 + j]! * p[1]! + h[o + 8 + j]! * p[2]! + h[o + 12 + j]!; out[15] = 1; return out;
}
/** What has become of oar `i` when only `share` of a side is left: 0 sound, 1 a stump, 2 gone. */
export function broken(i: number, share: number): 0 | 1 | 2 { const d = ((i * 7 + 3) % 16) / 16; return d < share ? 0 : (i * 5) % 3 ? 1 : 2; }

interface Kind { readonly near: readonly Many[]; readonly far: readonly Many[]; readonly stub: readonly Many[] }
export class Oars {
  private readonly kinds = new Map<string, Kind>(); private readonly inward: number[][]; private readonly one = new Float32Array(16);
  /** Where in its stroke the crew of each ship is, for the rowers of the open boats. */ readonly strokes: Stroke[];
  constructor(scene: Scene, ships: readonly Vessel[], owners: Owners, size: number, readonly meshes: Mesh[] = []) {
    this.inward = ships.map(() => [0, 0]); this.strokes = ships.map(() => ({ pull: 0, phase: 0, inward: 0, limp: 0 }));
    for (const { side, navy, key: n, count } of fleets(ships)) {
      const id = MODEL[navy], most = count * 2, paint = LIVERY[owners[side]].blade, make = (name: string, t: number, b: ReturnType<typeof buildOar>): Many => { const m = skinned(scene, `${name}-${n}-${t}`, b.timber); m.material = skinOf(scene, 'timber', size); m.receiveShadows = true; if (name === 'oar') this.meshes.push(m); return new Many(m, most * TIERS[id][t]!.z.length); };
      this.kinds.set(n, { near: TIERS[id].map((t, i) => make('oar', i, buildOar(t.long, paint, false))), far: TIERS[id].map((t, i) => make('oar-far', i, buildOar(t.long, paint, true))), stub: TIERS[id].map((t, i) => make('stub', i, buildStub(t.long))) });
    }
  }
  /** `lies`: whether another ship lies on the right and on the left of each. */
  draw(ships: readonly Vessel[], hulls: Float32Array, near: Uint8Array, time: number, dt: number, lies: (s: Vessel) => { readonly right: boolean; readonly left: boolean }): void {
    for (const k of this.kinds.values()) for (const m of [...k.near, ...k.far, ...k.stub]) m.begin();
    for (const s of ships) {
      if (s.gone || s.sink > 0.45) continue;
      const id = MODEL[s.navy], kind = this.kinds.get(kindOf(s))!, share = s.speed / CRAFT[s.navy].speed, able = fit(s) && rows(s), pull = !able || s.grip !== null ? 0 : share < -0.05 ? -0.7 : Math.min(1, share * 1.15), phase = (time + s.id * 1.7) * SHIPS[id].beat * Math.PI * 2 * (0.75 + 0.35 * Math.abs(pull)), at = lies(s), o = s.id * 16;
      this.strokes[s.id] = { pull, phase, inward: 0, limp: 0 };
      for (const [e, i] of [[1, 0], [-1, 1]] as const) {
        const q = this.inward[s.id]!, want = (i ? at.left : at.right) ? 1 : 0; q[i] = Math.max(0, Math.min(1, q[i]! + Math.sign(want - q[i]!) * dt / 0.9)); if (s.oars[i] <= 0 && !near[s.id]) continue;
        const pose: Stroke = { pull, phase, inward: q[i]!, limp: able ? 0 : 1 }; if (id === 'fin_boat' && pose.inward > 0.95) continue;
        TIERS[id].forEach((t, k) => t.z.forEach((z, j) => { const b = broken(j + k * 5, s.oars[i]); if (b === 2 || (b === 1 && !near[s.id])) return; const lag = 0.10 * Math.sin(j * 2.3 + k); (b ? kind.stub : near[s.id] ? kind.near : kind.far)[k]!.add(oarPose(hulls, o, e, t.x(z), t.y, z, t.long, { ...pose, phase: phase + lag }, this.one), 0); }));
      }
    }
    for (const k of this.kinds.values()) for (const m of [...k.near, ...k.far, ...k.stub]) m.end();
  }
}

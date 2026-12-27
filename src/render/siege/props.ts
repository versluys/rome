// The things of a siege (#373): the ram, the sappers' roof, the timber front that shuts the gate. How they move, burn, break and fall is
// here, and what they look like is in style/siege/.
//
// The rest of the siege knows only these two interfaces and the two `make` functions at the end of their parts. An engine stands with its middle at the origin and its front toward +z. The gate stands with the middle of its gap at
// the origin, the wall along x and the city toward +z. One unit is a metre.
//   make:   makeEngine(kit, kind, cloth) and makeGate(kit, width, ground)
//   place:  engine.place(...), and gate.root, which the caller puts on its spot
//   state:  engine.show(state), gate.show(state), once a frame
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { MeshKit } from '../scene/mesh-kit';
import { Pieces, softShadow } from '../style/siege/pieces';
import { RAM, RAM_ROPES, RAM_WHEELS, ramSolid } from '../style/siege/ram';
import { ROOF, ROOF_WHEELS, roofSolid } from '../style/siege/roof';
import { hash, type Col, type Shape } from './shape';
import { SPOIL, SPREAD, spoilSolid } from '../style/siege/spoil';
import { gateSolid, type GateTimber, type Make } from '../style/siege/gate';
import { after, between, loosePose, toppled, turnAbout, type Loose, type Quat } from './tumble';

/** What flies off it: iron, and wood that has just split. */
export const IRON: Col = [0.25, 0.26, 0.30], FRESH: Col = [0.86, 0.70, 0.45];
const NONE: Quat = [0, 0, 0, 1];

export function solidMesh(kit: MeshKit, name: string, s: Shape, material: StandardMaterial): Mesh {
  const vd = new VertexData(), m = new Mesh(name, kit.scene); Object.assign(vd, s.made); vd.applyToMesh(m); m.material = material; m.isPickable = false; return m;
}

// ---------- the ram, and the roof without the trunk ----------

/** The two colors of a side's cloth. */
export interface Cloth { readonly field: Col; readonly trim: Col }
export interface EngineShow {
  /** Metres it has rolled, for the wheels. */ readonly rolled: number;
  /** The trunk, metres forward of where it hangs still. */ readonly swing: number;
  /** How black the fire has made it, 0 to 1. */ readonly char: number;
  /** It has burned down: only a black heap is left. */ readonly heap: boolean;
}
export interface EngineProp {
  place(x: number, y: number, z: number, facing: number, pitch: number): void;
  show(s: EngineShow): void;
  dispose(): void;
}

/** Half its length and width between the posts, height of the eaves and of the ridge, radius of a wheel. The crew's outer files stand 1.75 m from its middle. */
export const ENGINE = { long: 3.9, wide: 2.2, eave: 2.25, ridge: 3.75, wheel: 0.68, /** Tip of the trunk when it hangs still, and its height. */ tip: 4.65, trunk: 1.35 } as const;

class DrawnEngine implements EngineProp {
  private readonly root: TransformNode; private readonly parts: Pieces; private readonly shadow: Mesh; private readonly wheels: readonly (readonly [number, number])[]; private readonly count: number; private readonly heapAt: number;
  private rolled = NaN; private swing = NaN; private char = -1; private hot = 0; private heap = false;
  constructor(kit: MeshKit, private readonly kind: 'ram' | 'roof', cloth: Cloth) {
    const ram = kind === 'ram', p = ram ? RAM : ROOF; this.root = new TransformNode(kind, kit.scene); this.count = p.count; this.heapAt = p.heap;
    this.wheels = [-1, 1].flatMap(x => (ram ? RAM_WHEELS : ROOF_WHEELS).map(z => [x * (ENGINE.wide + 0.32), z] as const));
    this.parts = new Pieces(kit.scene, kind, ram ? ramSolid(ENGINE, cloth) : roofSolid(ENGINE, cloth), p.count, [-4.2, -0.6, -6], [4.2, 4.6, 6]); this.parts.mesh.parent = this.root;
    this.shadow = softShadow(kit.scene, ram ? 2.7 : 3.1, ram ? 4.3 : 4.8, 0.52); this.shadow.parent = this.root; this.shadow.position.y = 0.16;
    this.lay(); this.show({ rolled: 0, swing: 0, char: 0, heap: false });
  }
  /** Whole, or the heap that is left. */
  private lay(): void { for (let i = 0; i < this.count; i++) this.parts.set(i, 0, 0, 0, NONE, (i === this.heapAt) === this.heap ? 1 : 0); this.rolled = this.swing = NaN; }
  place(x: number, y: number, z: number, facing: number, pitch: number): void { this.root.position.set(x, y, z); this.root.rotation.set(pitch, facing, 0); }
  show(s: EngineShow): void {
    if (s.heap !== this.heap) { this.heap = s.heap; this.lay(); this.char = -1; }
    // the fire is still in the wood while it goes on getting blacker, and dies down afterwards. Nothing changes while the battle is paused.
    if (s.char !== this.char) {
      if (this.char >= 0) this.hot = s.char > this.char + 1e-7 ? Math.min(1, this.hot + 0.04) : Math.max(0, this.hot - 0.012);
      this.char = s.char; for (let i = 0; i < this.count; i++) { const end = i === this.heapAt; this.parts.hurt(i, end ? 1 : s.char, 0, end ? 0.5 : this.hot, 1); }
    }
    if (!s.heap && s.rolled !== this.rolled) { this.rolled = s.rolled; const q = turnAbout(1, 0, 0, s.rolled / ENGINE.wheel); this.wheels.forEach(([x, z], i) => this.parts.set(1 + i, x, ENGINE.wheel, z, q)); }
    if (!s.heap && this.kind === 'ram' && s.swing !== this.swing) {
      // It hangs on three pairs of ropes, so it rises a little at both ends of its swing.
      this.swing = s.swing; const long = ENGINE.ridge - 0.1 - ENGINE.trunk, a = Math.asin(Math.max(-0.9, Math.min(0.9, s.swing / long))), y = ENGINE.ridge - 0.1 - long * Math.cos(a), q = turnAbout(1, 0, 0, -a);
      this.parts.set(RAM.trunk, 0, y, s.swing, NONE); RAM_ROPES.forEach((z, i) => this.parts.set(RAM.ropes + i, 0, ENGINE.ridge - 0.1, z, q));
    }
    this.parts.send();
  }
  dispose(): void { this.parts.dispose(); this.shadow.material?.dispose(); this.root.dispose(false, false); }
}
export const makeEngine = (kit: MeshKit, kind: 'ram' | 'roof', cloth: Cloth): EngineProp => new DrawnEngine(kit, kind, cloth);

// ---------- the earth out of the tunnel ----------

export interface SpoilProp {
  /** Its middle on the ground, and the way the roof beside it faces. */ place(x: number, y: number, z: number, facing: number): void;
  /** How much of the tunnel is dug, 0 to 1. */ show(dug: number): void;
  dispose(): void;
}
class DrawnSpoil implements SpoilProp {
  private readonly parts: Pieces; private dug = -1;
  constructor(kit: MeshKit) { this.parts = new Pieces(kit.scene, 'earth', spoilSolid(), SPOIL.count, [-6, -0.5, -6], [6, 3, 6]); this.show(0); }
  place(x: number, y: number, z: number, facing: number): void { this.parts.mesh.position.set(x, y, z); this.parts.mesh.rotation.y = facing; }
  show(dug: number): void {
    if (dug === this.dug) return; this.dug = dug; this.parts.mesh.setEnabled(dug > 0.01); if (dug <= 0.01) return;
    // the same earth for every metre of tunnel, so its height grows with the cube root
    const high = 2.15 * Math.cbrt(dug), wide = high * SPREAD; this.parts.set(SPOIL.mound, 0, 0, 0, NONE, high);
    this.parts.set(SPOIL.shovel, wide * 0.42, high * 0.5, -wide * 0.3, turnAbout(0, 0, 1, -0.25)); this.parts.set(SPOIL.baskets, -wide * 0.2, 0, wide * 1.08, NONE); this.parts.send();
  }
  dispose(): void { this.parts.dispose(); }
}
export const makeSpoil = (kit: MeshKit): SpoilProp => new DrawnSpoil(kit);

/** The swing of the trunk, metres, at tick `tick` of the battle. The men of the crew heave one after the other from rank to rank (docs/sim-spec.md), and it strikes as the middle of them do. */
export const STROKE = 75, STRIKES_AT = 66, BACK = -1.15, FORTH = 0.42;
export function swingAt(tick: number): number {
  const k = ((((tick - STRIKES_AT) % STROKE) + STROKE) % STROKE) / STROKE, ease = (t: number): number => t * t * (3 - 2 * t);
  if (k < 0.1) return FORTH - 0.32 * ease(k / 0.1); // it springs back from the wood
  if (k < 0.62) return FORTH - 0.32 + (BACK - FORTH + 0.32) * ease((k - 0.1) / 0.52);
  if (k < 0.74) return BACK;
  return BACK + (FORTH - BACK) * ((k - 0.74) / 0.26) ** 2.1;
}
/** How often it has struck by this tick. */
export const strokes = (tick: number): number => Math.floor((tick - STRIKES_AT) / STROKE);

// ---------- the gate ----------

export interface GateShow {
  /** How much of its strength is gone, 0 to 1. */ readonly wear: number;
  /** How far the last blows push it in just now, metres at the middle of the leaves. */ readonly shake: number;
  /** The door in it, 0 shut to 1 open. */ readonly open: number;
  /** Seconds since it fell, or null while it stands. */ readonly fallen: number | null;
}
export interface GateProp { readonly root: TransformNode; show(s: GateShow): void; dispose(): void }

/** Height of the walk above it and of the timber front, metres. The leaves, which open for a sally, are 9 m wide together. */
export const GATE = { walk: 4.75, front: 5.75, leaf: 4.5, leafHigh: 4.45 } as const;

/** What a piece of the gate belongs to. `door` moves with a leaf, `front` is the timber beside and above it, `walk` stands behind and carries the men, `stub` still stands when all has fallen. */
type Part = 'door' | 'front' | 'walk' | 'stub';
/** Which end of a broken piece still holds: it bends about its foot, its head or its outer end, or it is knocked out of the gate (`none`). */
type Holds = 'foot' | 'head' | 'side' | 'none';
export interface Timber extends GateTimber {
  readonly z: number; readonly q: Quat; readonly part: Part; /** Once this much of the strength is gone it breaks, above 1 never. */ readonly weak: number; readonly holds: Holds; readonly fly: Loose | null;
  /** It topples inward about its foot, after so many seconds. */ readonly topple: number; /** The ground under it. */ readonly foot: number; /** Seconds the topple takes. */ readonly takes: number;
}
/** The two great posts of the gate stand this high and carry a beam over the heads of the watch. */
const PORTAL = 7.15;

/** Every timber of a gate `width` metres wide. Its middle is x = 0, the city lies toward +z. */
export function timbers(width: number, ground: (x: number, z: number) => number): Timber[] {
  const out: Timber[] = [], half = width / 2, leaf = GATE.leaf, top = GATE.leafHigh; let n = 0;
  const add = (part: Part, make: Make, x: number, y: number, z: number, w: number, h: number, d: number, o: { q?: Quat; weak?: number; holds?: Holds; low?: number; high?: number; ends?: 'left' | 'right'; tone?: number; loose?: boolean } = {}): void => {
    const i = n++, r = (k: number): number => hash(i, k), g = ground(x, z), size = Math.max(w, h); let q = o.q ?? NONE;
    if (w > 1.2) q = after(q, turnAbout(0, 0, 1, Math.atan2(ground(x + w / 2, z) - ground(x - w / 2, z), w))); // long pieces lie along the slope
    let fly: Loose | null = null;
    // What the ram has knocked loose flies in, splinters far and heavy boards near, and the walk comes down where it stood.
    if (o.loose || part === 'walk') {
      const far = part === 'door' ? 1.4 + 8 * r(1) ** 1.6 : 0.6 + 3 * r(1), ex = x * 1.05 + (r(2) - 0.5) * (part === 'door' ? 5 : 2), ez = z + far * (r(8) < 0.14 ? -0.6 : 1), a = r(3) * Math.PI * 2;
      const flat = after(h > w ? turnAbout(1, 0, 0, Math.PI / 2 + (r(4) - 0.5) * 0.16) : turnAbout(0, 0, 1, (r(4) - 0.5) * 0.14), turnAbout(0, 1, 0, size > 2 ? (r(3) - 0.5) * 1.5 : a));
      fly = { x, y: g + y, z, q, ex: Math.max(-half + 0.8, Math.min(half - 0.8, ex)), ey: ground(ex, ez) + 0.06 + 0.1 * r(5), ez, eq: flat, wait: part === 'door' ? 0.05 * r(6) : 0.5 + 0.045 * Math.abs(x) + 0.25 * r(6), up: part === 'door' ? 1.2 + 3.4 * r(7) : 0.4 * r(7), turns: part === 'door' && size < 2.6 ? Math.round(r(9) * 2) : 0, axis: [r(10) - 0.5, 0.3, r(11) - 0.5] };
    }
    const near = Math.abs(x) < leaf + 0.6; // the portal comes down as one, over the leaves
    out.push({ make, x, y: g + y, z, q, w, h, d, tone: (o.tone ?? 1) * (0.86 + 0.26 * r(12)), low: o.low ?? 0, high: o.high ?? 0, ...(o.ends && { ends: o.ends }), part, weak: o.weak ?? 2, holds: o.holds ?? 'foot', fly, foot: ground(x, 0), topple: part === 'door' ? (x < 0 ? 0.02 : 0.11) : near ? 0.42 : 0.3 + Math.abs(x) * 0.055 + 0.08 * r(13), takes: part === 'door' ? 0.66 : near ? 1.2 : 1.15 + 0.12 * hash(Math.round(x), 3) });
  };
  for (const s of [-1, 1]) {
    // the front beside the gate: planks from tower to tower, each in two lengths, so that they break
    const from = leaf + 0.56, count = Math.round((half - from) / 0.5), step = (half - from) / count, stubs = half - 1.35;
    for (let i = 0; i < count; i++) {
      const x = s * (from + (i + 0.5) * step), stub = Math.abs(x) > stubs, high = GATE.front + 0.1 * hash(i, s), low = (stub ? 1.6 : 1.7) + 1.3 * hash(i, 5 + s), seed = 100 + i * 2 + (s > 0 ? 1 : 0);
      add(stub ? 'stub' : 'front', 'plank', x, low / 2 - 0.3, 0, step - 0.004, low + 0.6, 0.2, { high: seed }); add('front', 'plank', x, (low + high) / 2, 0, step - 0.004, high - low, 0.2, { low: seed, holds: 'head', weak: i < 3 ? 0.7 + 0.3 * hash(i, 7 + s) : 2 });
    }
    // boards on top for the men above to stand behind, a gap between each two
    for (let i = 0; i < Math.floor((half - from) / 1.55); i++) add('front', 'tooth', s * (from + 0.72 + i * 1.55), GATE.front + 0.42, -0.02, 0.98, 0.95, 0.15);
    // posts, and three beams across, bolted on
    const posts = [from, from + (half - from) / 3, from + ((half - from) * 2) / 3, half - 0.02];
    for (const x of posts.slice(1, 3)) add('front', 'post', s * x, 2.75, -0.12, 0.36, 6.1, 0.46);
    add('stub', 'post', s * (half - 0.2), 0.85, 0, 0.42, 2.3, 0.46); add('front', 'post', s * (half - 0.2), 3.9, 0, 0.42, 3.8, 0.46);
    for (const y of [0.95, 2.85, 4.75]) for (let i = 0; i < 3; i++) add('front', 'beam', s * ((posts[i]! + posts[i + 1]!) / 2), y, -0.2, posts[i + 1]! - posts[i]! - 0.3, 0.3, 0.24);
    // the portal: two great posts with a beam high over the watch
    add('front', 'post', s * (leaf + 0.29), PORTAL / 2 + 0.1, -0.05, 0.56, PORTAL + 0.9, 0.6); add('front', 'beam', s * 2.26, PORTAL, -0.05, 4.52, 0.5, 0.46, { tone: 1.15 });
    for (const [x, y] of [[3.75, 6.7]] as const) add('front', 'beam', s * x, y, -0.05, 1.7, 0.2, 0.24, { q: turnAbout(0, 0, 1, s * -0.72) });
    add('front', 'beam', s * 2.3, top + 0.26, -0.04, 4.5, 0.46, 0.5); for (let i = 0; i < 9; i++) add('front', 'plank', s * (i + 0.5) * 0.5, 5.28, 0, 0.49, 1.15, 0.18); for (const x of [0.75, 2.25, 3.75]) add('front', 'tooth', s * x, GATE.front + 0.42, -0.02, 0.98, 0.95, 0.15);

    // the leaves: boards that the ram breaks from the middle outward, iron across them, and the hinges
    for (let i = 0; i < 9; i++) {
      const x = s * (i + 0.5) * 0.5, seed = 300 + i * 4 + (s > 0 ? 2 : 0), r = (k: number): number => hash(i, k + s), w = 0.496;
      if (i < 4) {
        const c1 = 0.6 + 0.12 * i + 0.25 * r(20), c2 = 2.35 - 0.16 * i + 0.4 * r(21), weak = 0.24 + 0.17 * i + 0.1 * r(22);
        add('door', 'leaf', x, c1 / 2, 0, w, c1, 0.21, { high: seed, weak: weak + 0.12, holds: 'foot', loose: i < 2 }); add('door', 'leaf', x, (c1 + c2) / 2, 0, w, c2 - c1, 0.21, { low: seed, high: seed + 1, weak, holds: 'none', loose: true }); add('door', 'leaf', x, (c2 + top) / 2, 0, w, top - c2, 0.21, { low: seed + 1, weak: 0.42 + 0.13 * i + 0.1 * r(24), holds: 'head', loose: i === 0 });
      } else { const c = 1.6 + 1.2 * r(20); add('door', 'leaf', x, c / 2, 0, w, c, 0.21, { high: seed, weak: 0.55 + 0.07 * i + 0.1 * r(22), holds: 'foot' }); add('door', 'leaf', x, (c + top) / 2, 0, w, top - c, 0.21, { low: seed, weak: 0.5 + 0.07 * i + 0.1 * r(23), holds: 'head' }); }
    }
    for (const [j, y] of [0.5, 2.1, 3.8].entries()) { add('door', 'band', s * 0.98, y, -0.15, 1.5, 0.25, 0.08, { weak: [0.62, 0.3, 0.6][j]!, holds: 'side' }); add('door', 'band', s * 2.3, y, -0.15, 1.1, 0.25, 0.08, { weak: [0.9, 0.72, 2][j]!, holds: 'side' }); add('door', 'hinge', s * 3.66, y, -0.16, 1.66, 0.24, 0.08); }
    add('door', 'plate', s * 0.12, 1.12, -0.14, 0.22, 2.2, 0.09, { weak: 0.4 + 0.06 * s, holds: 'none', loose: true }); add('door', 'plate', s * 0.12, 3.35, -0.14, 0.22, 2.1, 0.09, { weak: 0.66 + 0.05 * s, holds: 'head' });
    add('door', 'ring', s * 1.75, 2.95, -0.11, 0.5, 0.5, 0.16);
    add('door', 'beam', s * 2.3, 1.3, 0.18, 4.3, 0.24, 0.15, { q: turnAbout(0, 0, 1, s * -0.42) }); add('door', 'beam', s * 2.3, 3.0, 0.18, 4.3, 0.24, 0.15, { q: turnAbout(0, 0, 1, s * -0.42) });
    // two bars across the back
    for (const [y, weak] of [[1.7, 0.55], [3.3, 0.86]] as const) add('door', 'bar', s * 2.52, y, 0.42, 5.02, 0.32, 0.28, { weak, holds: 'side', ends: s > 0 ? 'left' : 'right' });
    for (const y of [1.7, 3.3]) add('front', 'post', s * (leaf + 0.42), y - 0.05, 0.42, 0.26, 0.6, 0.5);
    add('walk', 'beam', s * 2.6, GATE.walk - 0.3, 2.05, 5.2, 0.3, 0.24);
  }
  add('front', 'boss', 0, PORTAL + 0.02, -0.42, 1.5, 1.5, 0.3);
  // the walk behind it, on posts, joins the two towers
  for (let x = -half + 1.25; x < half; x += 2.5) { add('walk', 'deck', x, GATE.walk - 0.08, 1.2, 2.49, 0.12, 2.1); if (Math.abs(x) > leaf + 0.4) { add('walk', 'post', x, GATE.walk / 2 - 0.2, 2.05, 0.24, GATE.walk, 0.24); add('walk', 'beam', x, GATE.walk - 0.24, 1.1, 0.2, 0.2, 2.1); add('walk', 'beam', x, GATE.walk - 0.24, 2.05, 2.5, 0.2, 0.22); } }
  return out;
}

/** Where a piece is, and how. */
interface At { x: number; y: number; z: number; q: Quat }
/** Turned by `a` about a line along x (or y) through a point `off` away from its middle. */
const bend = (p: At, off: readonly [number, number, number], axis: readonly [number, number, number], a: number): At => { const t = turnAbout(...axis, a), [x, y, z] = turned(t, off); return { x: p.x + off[0] - x, y: p.y + off[1] - y, z: p.z + off[2] - z, q: after(p.q, t) }; };
const turned = (q: Quat, v: readonly [number, number, number]): [number, number, number] => { const [a, b, c, w] = q, tx = 2 * (b * v[2] - c * v[1]), ty = 2 * (c * v[0] - a * v[2]), tz = 2 * (a * v[1] - b * v[0]); return [v[0] + w * tx + b * tz - c * ty, v[1] + w * ty + c * tx - a * tz, v[2] + w * tz + a * ty - b * tx]; };

class DrawnGate implements GateProp {
  readonly root: TransformNode; private readonly parts: Pieces; private readonly all: Timber[]; private key = '';
  constructor(kit: MeshKit, width: number, private readonly ground: (x: number, z: number) => number) {
    this.root = new TransformNode('gate', kit.scene); this.all = timbers(width, ground);
    this.parts = new Pieces(kit.scene, 'gate', gateSolid(this.all), this.all.length, [-width / 2 - 2, -4, -9], [width / 2 + 2, 10, 14]); this.parts.mesh.parent = this.root;
  }
  show(s: GateShow): void {
    const key = s.fallen === null ? `${Math.round(s.wear * 200)} ${s.shake.toFixed(3)} ${s.open.toFixed(3)}` : `down ${Math.min(6, s.fallen).toFixed(3)}`;
    if (key === this.key) return; this.key = key; const wear = s.fallen === null ? s.wear : 1;
    this.all.forEach((t, i) => {
      const p = this.standing(t, i, s.fallen === null ? s : LAST), e = s.fallen === null ? p : this.falling(t, i, s.fallen, p), away = Math.hypot(t.x, (t.y - 1.4) * 0.8);
      this.parts.set(i, e.x, e.y, e.z, e.q);
      // pale scars where the ram and the axes have been at it, most around the place it strikes
      this.parts.hurt(i, 0, t.part === 'door' ? Math.max(0, Math.min(0.85, wear * 1.2 - away * 0.13)) : t.part === 'front' ? Math.max(0, wear * 0.3 - Math.max(0, away - 4) * 0.08) : 0, 0, s.fallen === null ? 1 - 0.12 * wear : 0.86);
    });
    this.parts.send();
  }
  /** One timber of the standing gate: pushed in by the blows, bent, split and gone where it is weak. */
  private standing(t: Timber, i: number, s: GateShow): At {
    const leaf = GATE.leaf, r = (k: number): number => hash(i, 40 + k), k = s.wear > t.weak ? Math.min(1, (s.wear - t.weak) * 4 + 0.4) : 0, e = Math.sign(t.x); let p: At = { x: t.x, y: t.y, z: t.z, q: t.q };
    if (t.part === 'door') {
      // a board that is knocked out lies inside, at the foot of the gate
      if (k && t.holds === 'none') { const x = t.x + (r(1) - 0.5) * 2, z = 0.9 + 2.1 * r(2); return { x, y: this.ground(x, z) + 0.12, z, q: after(turnAbout(1, 0, 0, Math.PI / 2 + 0.12 * (r(3) - 0.5)), turnAbout(0, 1, 0, (r(4) - 0.5) * 2.4)) }; }
      if (k) {
        if (t.holds === 'foot') p = bend(p, [0, -t.h / 2, 0], [1, 0, 0], k * (0.08 + 0.3 * r(5))); else if (t.holds === 'head') p = bend(p, [0, t.h / 2, 0], [1, 0, 0], -k * (0.1 + 0.3 * r(5)));
        else { p = bend(p, [(e * t.w) / 2, 0, 0], [0, 1, 0], e * k * (t.make === 'bar' ? 0.09 : 0.1 + 0.22 * r(5))); if (t.make === 'band') p = bend(p, [(e * t.w) / 2, 0, 0], [0, 0, 1], e * Math.max(0, k - 0.6) * (0.3 + 1.2 * r(6))); }
        if (t.make === 'leaf') p.q = after(p.q, turnAbout(0, 0, 1, (r(7) - 0.5) * 0.16 * k));
      }
      const mid = Math.max(0, 1 - Math.abs(t.x) / leaf), high = Math.max(0, Math.min(1, t.y / 4)), bar = t.make === 'bar', give = (0.75 * s.wear ** 1.5 + s.shake) * (0.05 + 0.95 * mid) * (1 - 0.2 * Math.abs(high - 0.35)) * (bar ? 0.6 : 1);
      p.z += give; if (!bar) p.q = after(p.q, turnAbout(0, 1, 0, e * give * 0.16));
      const sag = 0.07 * Math.max(0, s.wear - 0.55) / 0.45; p.y -= sag * (leaf - Math.abs(t.x)) * 0.6; p.q = after(p.q, turnAbout(0, 0, 1, e * sag * 0.6)); // the upper hinge gives, and the leaf hangs
      if (s.open > 0 && bar) { p.x += e * 4.95 * Math.min(1, s.open * 4); p.z -= 0.12 * Math.min(1, s.open * 4); } // the bars are drawn back to the sides
      else if (s.open > 0) { const hx = e * leaf, a = e * s.open * 1.5, dx = p.x - hx, c = Math.cos(a), n = Math.sin(a), z = p.z; p.x = hx + dx * c + z * n; p.z = -dx * n + z * c; p.q = after(p.q, turnAbout(0, 1, 0, a)); }
    } else if (t.part === 'front') {
      if (k) p = bend(p, [0, t.h / 2, 0], [1, 0, 0], -k * (0.04 + 0.12 * r(5)));
      const up = t.y - t.foot, give = s.shake * 0.05 * up * Math.exp(-Math.abs(t.x) / 9); p.z += give; p.q = after(p.q, turnAbout(1, 0, 0, s.shake * 0.05 * Math.exp(-Math.abs(t.x) / 9)));
    }
    return p;
  }
  /** `at` seconds after it fell. `p`: where the timber was at the last blow. */
  private falling(t: Timber, i: number, at: number, p: At): At {
    const r = (k: number): number => hash(i, 60 + k);
    if (t.part === 'stub') { const k = Math.min(1, at / 0.5); return bend(p, [0, -t.h / 2, 0], [1, 0, 0], (r(0) - 0.35) * 0.28 * k); }
    if (t.fly) { const f = loosePose(t.fly, at), k = Math.max(0, 1 - at * 6); return { x: f.x + (p.x - t.x) * k, y: f.y + (p.y - t.y) * k, z: f.z + (p.z - t.z) * k, q: k > 0 ? between(f.q, p.q, k) : f.q }; }
    // Over it goes, inward, about its foot: first the leaves, each in one piece, then the portal over them, then the front beside it.
    const k = toppled(at - t.topple, t.takes), door = t.part === 'door', soft = 1 - Math.min(1, k), a = (k * Math.PI) / 2, up = t.y - t.foot, z0 = t.z + (p.z - t.z) * soft, q0 = soft > 0 ? between(t.q, p.q, soft) : t.q, e = Math.sign(t.x);
    const since = at - t.topple - t.takes, hop = since > 0 && since < 0.3 ? 0.2 * r(1) * Math.sin((since / 0.3) * Math.PI) : 0, lie = Math.min(1, Math.max(0, since / 0.15)), slide = door ? 1.0 * k : 0.35 * k * r(8);
    let x = p.x + (t.x - p.x) * (1 - soft), z = slide + up * Math.sin(a) + z0 * Math.cos(a);
    // the leaves come to lie askew, and every board jumps a little out of its place as they strike the ground
    const turn = door ? e * 0.11 * k : t.make === 'beam' && Math.abs(t.x) < 5 && t.w > 4 ? e * 0.16 * lie : 0, cx = e * 2.3, dx = x - cx, c = Math.cos(turn), n = Math.sin(turn), dz = z - 2.5; if (turn) { x = cx + dx * c + dz * n; z = 2.5 - dx * n + dz * c; }
    x += (r(2) - 0.5) * 0.12 * lie; z += (r(3) - 0.5) * 0.3 * lie; const g = this.ground(x, Math.max(0, z)), sunk = Math.max(0, (t.make === 'post' || t.make === 'beam' ? t.d / 2 : 0.1) - 0.1);
    const y = t.foot + (g - t.foot) * Math.min(1, k) + Math.max(-0.2, up * Math.cos(a)) + (Math.min(0.26, -z0) * Math.sin(a) + 0.02 - sunk) * Math.min(1, k) + hop + 0.05 * r(4) * lie;
    return { x, y, z, q: after(after(q0, turnAbout(1, 0, 0, a + (r(5) - 0.5) * 0.07 * lie)), turnAbout(0, 1, 0, turn + (r(6) - 0.5) * 0.14 * lie)) };
  }
  dispose(): void { this.parts.dispose(); this.root.dispose(); }
}
const LAST: GateShow = { wear: 1, shake: 0, open: 0, fallen: null };
export const makeGate = (kit: MeshKit, width: number, ground: (x: number, z: number) => number): GateProp => new DrawnGate(kit, width, ground);

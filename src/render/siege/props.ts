// The things of a siege, as plain shapes (#373): the ram, the sappers' roof, the timber front that shuts the gate.
//
// Art can replace each of them. The rest of the siege knows only these two interfaces and the two `make` functions at the end of
// their parts. An engine stands with its middle at the origin and its front toward +z. The gate stands with the middle of its gap at
// the origin, the wall along x and the city toward +z. One unit is a metre.
//   make:   makeEngine(kit, kind, cloth) and makeGate(kit, width, ground)
//   place:  engine.place(...), and gate.root, which the caller puts on its spot
//   state:  engine.show(state), gate.show(state), once a frame
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { MeshKit } from '../scene/mesh-kit';
import { Blocks } from './blocks';
import { blend, hash, shade, Shape, type Col } from './shape';
import { after, loosePose, toppled, turnAbout, put, type Loose, type Quat } from './tumble';

export const WOOD: Col = [0.47, 0.32, 0.18], DARK: Col = [0.28, 0.19, 0.12], PALE: Col = [0.66, 0.49, 0.29], IRON: Col = [0.25, 0.26, 0.30], HIDE: Col = [0.40, 0.26, 0.17], ROPE: Col = [0.72, 0.62, 0.42], CHAR: Col = [0.075, 0.065, 0.06], FRESH: Col = [0.86, 0.70, 0.45];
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

function frameOf(cloth: Cloth): Shape {
  const g = new Shape(), { long: L, wide: W, eave: E, ridge: R } = ENGINE;
  for (const s of [-1, 1]) {
    g.beam([s * W, 0.72, -L], [s * W, 0.72, L], 0.26, 0.3, WOOD).beam([s * W, E, -L - 0.1], [s * W, E, L + 0.1], 0.2, 0.2, WOOD);
    [-L + 0.15, -1.3, 1.3, L - 0.15].forEach((z, i) => { g.beam([s * W, 0.72, z], [s * W, E, z], 0.2, 0.2, shade(WOOD, 0.9 + 0.1 * hash(i, s))).beam([s * (W + 0.1), E, z], [0, R, z], 0.16, 0.16, WOOD); });
  }
  for (const z of [-L, L]) { g.beam([-W, 0.72, z], [W, 0.72, z], 0.2, 0.2, WOOD).beam([-W, E, z], [W, E, z], 0.18, 0.18, WOOD).beam([0, E, z], [0, R, z], 0.16, 0.16, WOOD); }
  g.beam([0, R, -L - 0.35], [0, R, L + 0.35], 0.22, 0.22, DARK);
  for (const z of WHEELS) g.rod([-W - 0.45, ENGINE.wheel, z], [W + 0.45, ENGINE.wheel, z], 0.08, 0.08, DARK, 6);
  // Wet hides, laid over each other like tiles, three rows from the eaves up.
  const cols = 7, rows = 3, over = 0.45, z0 = -L - 0.3, dz = (2 * L + 0.6) / cols;
  for (const s of [-1, 1]) for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const k0 = j / rows, k1 = (j + 1.12) / rows, at = (k: number, z: number, up: number): [number, number, number] => [s * (W + over) * (1 - k), E - 0.36 + (R + 0.14 - E + 0.36) * k + up, z], a = hash(i + 9 * j, s + 2), sag = 0.05 * hash(j * 5 + i, s);
    g.sheet(at(k0, z0 + i * dz - 0.04 * a, 0.05), at(k0, z0 + (i + 1) * dz + 0.05, 0.05 - sag), at(Math.min(1, k1), z0 + (i + 1) * dz, 0.02), at(Math.min(1, k1), z0 + i * dz, 0.02), blend(HIDE, [0.55, 0.36, 0.23], 0.7 * a), DARK);
  }
  // Poles hold the hides down, and his cloth lies over the back, so that one sees whose it is.
  for (const s of [-1, 1]) for (const z of [-2.1, 0.2, 2.5]) g.beam([s * (W + 0.42), E - 0.22, z], [0, R + 0.24, z], 0.09, 0.07, PALE);
  for (const s of [-1, 1]) {
    const at = (k: number, z: number): [number, number, number] => [s * (W + over) * (1 - k), E - 0.24 + (R + 0.3 - E + 0.24) * k, z];
    g.sheet(at(0.42, -L - 0.33), at(0.42, -L + 1.5), at(1, -L + 1.5), at(1, -L - 0.33), cloth.field).sheet(at(0.32, -L - 0.34), at(0.32, -L + 1.51), at(0.43, -L + 1.51), at(0.43, -L - 0.34), cloth.trim);
  }
  return g;
}
const WHEELS = [-2.7, 0, 2.7];
function wheelOf(): Shape {
  const g = new Shape(), r = ENGINE.wheel;
  g.rod([-0.1, 0, 0], [0.1, 0, 0], r, r, WOOD, 16).rod([-0.2, 0, 0], [0.2, 0, 0], 0.16, 0.16, IRON, 8);
  for (const y of [-0.4, 0.05, 0.42]) g.box(0, y * r, 0, 0.25, 0.09, 1.72 * r * Math.sqrt(1 - y * y), DARK); // boards across, so that one sees it turn
  return g;
}
function trunkOf(): Shape {
  const g = new Shape(), z1 = ENGINE.tip;
  g.rod([0, 0, -3.5], [0, 0, z1 - 0.95], 0.27, 0.24, PALE, 10);
  for (const z of ROPES) g.rod([0, 0, z - 0.1], [0, 0, z + 0.1], 0.3, 0.3, IRON, 10);
  return g.rod([0, 0, z1 - 1.05], [0, 0, z1 - 0.3], 0.33, 0.36, IRON, 8).rod([0, 0, z1 - 0.3], [0, 0, z1], 0.36, 0.14, shade(IRON, 1.25), 8);
}
const ROPES = [-2.4, 0, 2.4];
function heapOf(): Shape {
  const g = new Shape();
  for (let i = 0; i < 26; i++) {
    const h = (k: number): number => hash(i, k), a = h(1) * Math.PI, x = (h(2) - 0.5) * 3.4, z = (h(3) - 0.5) * 6.4, l = 0.7 + 1.5 * h(4), y = 0.12 + 0.75 * h(5) * (1 - Math.abs(x) / 2.4) * (1 - Math.abs(z) / 4.4), up = (h(6) - 0.4) * 0.8 * l;
    g.beam([x - Math.cos(a) * l, Math.max(0.06, y - up / 2), z - Math.sin(a) * l], [x + Math.cos(a) * l, Math.max(0.06, y + up / 2), z + Math.sin(a) * l], 0.14 + 0.12 * h(7), 0.14 + 0.1 * h(8), shade(CHAR, 0.7 + 0.9 * h(9)));
  }
  for (const s of [-1, 1]) g.beam([s * 1.9, 0.1, -3.4], [s * 1.5, 0.35, 2.6], 0.24, 0.24, CHAR); // the long sills lie where it stood
  g.rod([1.5, 0.12, 1.6], [2.2, 0.55, 1.9], 0.6, 0.6, shade(CHAR, 1.2), 12);
  return g;
}

class PlainEngine implements EngineProp {
  private readonly root: TransformNode; private readonly mat: StandardMaterial; private readonly wheels: Mesh; private readonly trunk: Mesh | null = null; private readonly ropes: Mesh | null = null; private readonly heap: Mesh; private readonly whole: Mesh[] = [];
  private readonly wm = new Float32Array(6 * 16); private readonly rm = new Float32Array(3 * 16); private rolled = NaN; private swing = NaN;
  constructor(kit: MeshKit, kind: 'ram' | 'roof', cloth: Cloth) {
    this.root = new TransformNode(kind, kit.scene);
    this.mat = kit.vmat.clone(`${kind}-mat`);
    const add = (name: string, s: Shape, mat = this.mat): Mesh => { const m = solidMesh(kit, name, s, mat); m.parent = this.root; m.alwaysSelectAsActiveMesh = true; return m; };
    this.whole.push(add(`${kind}-frame`, frameOf(cloth)));
    this.wheels = add(`${kind}-wheels`, wheelOf()); this.wheels.thinInstanceSetBuffer('matrix', this.wm, 16, false); this.whole.push(this.wheels);
    if (kind === 'ram') {
      this.trunk = add('ram-trunk', trunkOf()); this.ropes = add('ram-ropes', new Shape().rod([-0.03, 0, 0], [-0.26, -1, 0], 0.035, 0.035, ROPE, 5).rod([0.03, 0, 0], [0.26, -1, 0], 0.035, 0.035, ROPE, 5));
      this.ropes.thinInstanceSetBuffer('matrix', this.rm, 16, false); this.whole.push(this.trunk, this.ropes);
    }
    this.heap = add(`${kind}-heap`, heapOf(), kit.vmat); this.heap.setEnabled(false);
    this.show({ rolled: 0, swing: 0, char: 0, heap: false });
  }
  place(x: number, y: number, z: number, facing: number, pitch: number): void { this.root.position.set(x, y, z); this.root.rotation.set(pitch, facing, 0); }
  show(s: EngineShow): void {
    if (this.heap.isEnabled(false) !== s.heap) { this.heap.setEnabled(s.heap); for (const m of this.whole) m.setEnabled(!s.heap); }
    if (s.heap) return;
    const k = 1 - 0.82 * s.char; this.mat.diffuseColor.set(k, k * (1 - 0.06 * s.char), k * (1 - 0.1 * s.char));
    if (s.rolled !== this.rolled) {
      this.rolled = s.rolled; const q = turnAbout(1, 0, 0, s.rolled / ENGINE.wheel);
      let i = 0; for (const x of [-1, 1]) for (const z of WHEELS) put(this.wm, i++ * 16, x * (ENGINE.wide + 0.32), ENGINE.wheel, z, q, 1, 1, 1);
      this.wheels.thinInstanceBufferUpdated('matrix');
    }
    if (!this.trunk || !this.ropes || s.swing === this.swing) return;
    // It hangs on three ropes, so it rises a little at both ends of its swing.
    this.swing = s.swing; const long = ENGINE.ridge - 0.1 - ENGINE.trunk, a = Math.asin(Math.max(-0.9, Math.min(0.9, s.swing / long))), y = ENGINE.ridge - 0.1 - long * Math.cos(a);
    this.trunk.position.set(0, y, s.swing); const q = turnAbout(1, 0, 0, -a);
    ROPES.forEach((z, i) => put(this.rm, i * 16, 0, ENGINE.ridge - 0.1, z, q, 1, long, 1)); this.ropes.thinInstanceBufferUpdated('matrix');
  }
  dispose(): void { this.root.dispose(false, false); this.mat.dispose(); }
}
export const makeEngine = (kit: MeshKit, kind: 'ram' | 'roof', cloth: Cloth): EngineProp => new PlainEngine(kit, kind, cloth);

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

/** What a piece of the gate belongs to. `door` moves with a leaf, `front` is the timber beside and above it, `walk` stands behind and carries the men. */
type Part = 'door' | 'front' | 'walk' | 'stub';
interface Timber { readonly x: number; readonly y: number; readonly z: number; readonly q: Quat; readonly w: number; readonly h: number; readonly d: number; readonly col: Col; readonly part: Part; /** Once this much of the strength is gone it breaks, above 1 never. */ readonly weak: number; readonly fly: Loose | null; /** It topples inward about its foot, after so many seconds. */ readonly topple: number }

/** Every timber of a gate `width` metres wide. Its middle is x = 0, the city lies toward +z. */
export function timbers(width: number, ground: (x: number, z: number) => number): Timber[] {
  const out: Timber[] = [], half = width / 2, leaf = GATE.leaf; let n = 0;
  const add = (part: Part, x: number, y: number, z: number, w: number, h: number, d: number, col: Col, q: Quat = NONE, weak = 2): void => {
    const i = n++, r = (k: number): number => hash(i, k), g = ground(x, z), size = Math.max(w, h);
    if (w > 1.2) q = after(q, turnAbout(0, 0, 1, Math.atan2(ground(x + w / 2, z) - ground(x - w / 2, z), w))); // long pieces lie along the slope
    let fly: Loose | null = null;
    // The leaves burst inward, splinters far, heavy boards near. The front beside them topples over as one.
    if (part === 'door' || part === 'walk' || (part === 'front' && Math.abs(x) < leaf + 1.5)) {
      const far = part === 'door' ? 1.4 + 9 * r(1) ** 1.6 : 0.6 + 3 * r(1), ex = x * 1.05 + (r(2) - 0.5) * (part === 'door' ? 4.5 : 2), ez = z + far * (r(8) < 0.14 ? -0.6 : 1), a = r(3) * Math.PI * 2;
      const flat = after(h > w ? turnAbout(1, 0, 0, Math.PI / 2 + (r(4) - 0.5) * 0.16) : turnAbout(0, 0, 1, (r(4) - 0.5) * 0.14), turnAbout(0, 1, 0, size > 2 ? (r(3) - 0.5) * 1.5 : a));
      fly = { x, y: g + y, z, q, ex: Math.max(-half + 0.8, Math.min(half - 0.8, ex)), ey: ground(ex, ez) + 0.08 + 0.16 * r(5), ez, eq: flat, wait: part === 'door' ? 0.05 * r(6) : 0.25 + 0.4 * r(6), up: part === 'door' ? 1.2 + 3.4 * r(7) : 0.4 * r(7), turns: part === 'door' && size < 2.6 ? Math.round(r(9) * 2) : 0, axis: [r(10) - 0.5, 0.3, r(11) - 0.5] };
    }
    out.push({ x, y: g + y, z, q, w, h, d, col: shade(col, 0.86 + 0.26 * r(12)), part, weak, fly, topple: 0.18 + Math.abs(x) * 0.055 + 0.08 * r(13) });
  };
  // the front: upright planks from tower to tower, in two lengths, so that they break in two
  const step = 0.5, count = Math.round((half - leaf - 0.5) / step), stubs = half - 1.35;
  for (const s of [-1, 1]) for (let i = 0; i < count; i++) {
    const x = s * (leaf + 0.5 + (i + 0.5) * ((half - leaf - 0.5) / count)), stub = Math.abs(x) > stubs, high = GATE.front + 0.1 * hash(i, s), low = 1.6 + 1.5 * hash(i, 5 + s);
    add(stub ? 'stub' : 'front', x, low / 2 - 0.3, 0, 0.496, low + 0.6, 0.17, WOOD); add('front', x, (low + high) / 2, 0, 0.496, high - low, 0.17, WOOD, NONE, i < 7 ? 0.5 + 0.5 * hash(i, 7 + s) + 0.03 * i : 2);
    if (i % 3 !== 2) add('front', x, high + 0.34, 0, 0.5, 0.75, 0.15, shade(WOOD, 0.88)); // teeth, for the men above to stand behind
  }
  // over the leaves the front is a beam, short planks and teeth
  for (const s of [-1, 1]) { add('front', s * 2.5, GATE.leafHigh + 0.22, -0.02, 5, 0.42, 0.46, DARK); for (let i = 0; i < 10; i++) { const x = s * (i + 0.5) * 0.5; add('front', x, 5.2, 0, 0.47, 1.1, 0.16, WOOD); if (i % 3 !== 2) add('front', x, 6.1, 0, 0.5, 0.75, 0.15, shade(WOOD, 0.88)); } }
  // iron bands and posts
  for (const s of [-1, 1]) {
    const from = leaf + 0.5, bands = 4, long = (half - from) / bands;
    for (const y of [0.75, 2.45, 4.1]) for (let i = 0; i < bands; i++) add('front', s * (from + (i + 0.5) * long), y, -0.13, long, 0.2, 0.09, IRON);
    add('front', s * (leaf + 0.24), 2.5, -0.06, 0.5, 5.6, 0.5, DARK); add('stub', s * (half - 0.2), 2.6, 0, 0.42, 5.8, 0.42, DARK);
    // the leaves: boards, bands and a brace
    for (let i = 0; i < 9; i++) {
      const x = s * (i + 0.5) * 0.5, cut = 1.5 + 1.1 * hash(i, 20 + s), near = i / 9; // the ram strikes where they meet, so there it gives first
      add('door', x, cut / 2, 0, 0.475, cut, 0.16, PALE, NONE, 0.3 + 0.5 * near + 0.35 * hash(i, 22 + s)); add('door', x, (cut + GATE.leafHigh) / 2, 0, 0.475, GATE.leafHigh - cut, 0.16, PALE, NONE, 0.42 + 0.5 * near + 0.3 * hash(i, 24 + s));
    }
    for (const y of [0.6, 2.2, 3.8]) add('door', s * 2.25, y, -0.12, 4.4, 0.24, 0.1, IRON);
    add('door', s * 2.25, 2.2, 0.14, 5.2, 0.2, 0.14, DARK, turnAbout(0, 0, 1, s * 0.62));
  }
  // the walk behind it, on posts, joins the two towers
  for (let x = -half + 1.25; x < half; x += 2.5) { add('walk', x, GATE.walk - 0.08, 1.2, 2.46, 0.14, 2.1, PALE); if (Math.abs(x) > leaf + 0.4) add('walk', x, GATE.walk / 2 - 0.1, 2.05, 0.24, GATE.walk + 0.2, 0.24, DARK); }
  for (const s of [-1, 1]) add('walk', s * 2.6, GATE.walk - 0.3, 2.05, 5.2, 0.3, 0.24, DARK);
  return out;
}

class PlainGate implements GateProp {
  readonly root: TransformNode; private readonly blocks: Blocks; private readonly all: Timber[]; private key = '';
  constructor(kit: MeshKit, width: number, private readonly ground: (x: number, z: number) => number) {
    this.root = new TransformNode('gate', kit.scene); this.all = timbers(width, ground);
    this.blocks = new Blocks(kit, 'gate', this.all.length); this.blocks.mesh.parent = this.root;
  }
  show(s: GateShow): void {
    const key = s.fallen === null ? `${Math.round(s.wear * 200)} ${s.shake.toFixed(3)} ${s.open.toFixed(3)}` : `down ${Math.min(6, s.fallen).toFixed(3)}`;
    if (key === this.key) return; this.key = key;
    this.blocks.begin(); for (const [i, t] of this.all.entries()) (s.fallen === null ? this.standing(t, i, s) : this.falling(t, i, s.fallen)); this.blocks.end();
  }
  /** One timber of the standing gate: pushed in by the blows, split and gone where it is weak. */
  private standing(t: Timber, i: number, s: GateShow): void {
    const leaf = GATE.leaf, r = (k: number): number => hash(i, 40 + k), broken = s.wear > t.weak, k = broken ? Math.min(1, (s.wear - t.weak) * 5 + 0.35) : 0;
    let { x, y, z, h } = t, q = t.q, col = shade(t.col, 1 - 0.22 * s.wear);
    if (broken) { const cut = Math.min(0.72, 0.3 + 0.5 * k * r(1)) * h; y += (r(2) < 0.5 ? 1 : -1) * cut * 0.5; h -= cut; x += (r(3) - 0.5) * 0.16 * k; z += 0.25 * k * r(4); q = after(after(q, turnAbout(0, 0, 1, (r(5) - 0.5) * 0.34 * k)), turnAbout(1, 0, 0, 0.25 * k * r(6))); col = blend(col, FRESH, 0.5 * k); }
    const mid = Math.max(0, 1 - Math.abs(x) / leaf), high = Math.max(0, Math.min(1, y / 4));
    if (t.part === 'door') { const give = (0.5 * s.wear ** 1.5 + s.shake) * (0.25 + 0.75 * mid) * (1 - 0.35 * Math.abs(high - 0.35)); z += give; q = after(q, turnAbout(0, 1, 0, Math.sign(x) * give * 0.16)); }
    else if (t.part === 'front') { const give = s.shake * 0.3 * high * Math.exp(-Math.abs(x) / 7); z += give; q = after(q, turnAbout(1, 0, 0, give * 0.2)); }
    if (t.part === 'door' && s.open > 0) { const e = Math.sign(x), hx = e * leaf, a = e * s.open * 1.5, dx = x - hx, c = Math.cos(a), n = Math.sin(a); x = hx + dx * c + z * n; z = -dx * n + z * c; q = after(q, turnAbout(0, 1, 0, a)); }
    this.blocks.add(x, y, z, q, t.w, h, t.d, col);
  }
  private falling(t: Timber, i: number, at: number): void {
    const col = shade(t.col, 0.82);
    if (t.part === 'stub') { const k = Math.min(1, at / 0.5), a = (hash(i, 60) - 0.4) * 0.3 * k, h = t.h * (1 - (0.35 + 0.3 * hash(i, 61)) * Math.min(1, at * 3)); this.blocks.add(t.x, t.y - (t.h - h) / 2, t.z, turnAbout(1, 0, 0, a), t.w, h, t.d, col); return; }
    if (t.fly) { const p = loosePose(t.fly, at); this.blocks.add(p.x, p.y, p.z, p.q, t.w, t.h, t.d, col); return; }
    // over it goes, inward, about its foot
    const foot = this.ground(t.x, 0), up = t.y - foot, k = toppled(at - t.topple, 1.15 + 0.12 * hash(Math.round(t.x), 3)), a = k * Math.PI / 2, y1 = this.ground(t.x, up) + 0.1 + 0.05 * hash(i, 63), y = foot + up * Math.cos(a) + (y1 - foot) * k, z = up * Math.sin(a) + t.z * Math.cos(a), slide = k >= 1 ? (hash(i, 64) - 0.5) * 0.5 : 0;
    this.blocks.add(t.x + slide * 0.4, y, z + slide * 0, after(t.q, after(turnAbout(1, 0, 0, a), turnAbout(0, 1, 0, slide * 0.3 * k))), t.w, t.h, t.d, col);
  }
  dispose(): void { this.blocks.dispose(); this.root.dispose(); }
}
export const makeGate = (kit: MeshKit, width: number, ground: (x: number, z: number) => number): GateProp => new PlainGate(kit, width, ground);

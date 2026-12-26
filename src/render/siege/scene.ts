// Draws a siege (#373): the shut gate and the watch above it, the ram and the sappers' roof, what falls and burns, and the wall that
// comes down. It reads the battle and changes nothing in it. Everything runs on battle time, so a pause, 4x and a replay all look right.
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { Vector2 } from '@babylonjs/core/Maths/math.vector';
import type { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import type { EngineView, FallingView, Side, SiegeState, Wall } from '../../shared/battle';
import { SIM } from '../../sim';
import { SIDE } from '../hud/faction-colors';
import type { MeshKit } from '../scene/mesh-kit';
import type { City } from '../scene/walls';
import type { BattleStateView } from '../sim-view';
import { hex } from '../style/palettes';
import { Air } from './air';
import { Blocks } from './blocks';
import { Marks } from './marks';
import { ENGINE, GATE, makeEngine, makeGate, solidMesh, strokes, swingAt, STROKE, STRIKES_AT, FRESH, IRON, type EngineProp, type GateProp } from './props';
import { endsShape, heapHeight, heapMesh, spanOf, stonePose, stonesOf, type Span, type Stone } from './rubble';
import { hash, shade, Shape, type Col, type V } from './shape';
import { after, turnAbout } from './tumble';
import { Watch } from './watch';
import { seesTunnel } from './words';

type HeightFn = (x: number, z: number) => number;
const DUST: Col = [0.74, 0.66, 0.52], SMOKE: Col = [0.17, 0.16, 0.155], GREY: Col = [0.42, 0.39, 0.36], EARTH: Col = [0.4, 0.29, 0.19];
/** Seconds before the wall falls at which it begins to lean, and how far to the right of a roof its heap lies (metres). The carriers come to 8 m, so they stand at its foot. */
const LEANS = 16, HEAP_AT = 10.4;
/** Height of the walk the stones come from, metres. */
const FROM = GATE.walk + 1.4;

interface Machine { readonly prop: EngineProp; readonly heap: Mesh | null; rolled: number; x: number; z: number; dug: number; char: number; burnt: number | null; hits: number; heapX: number; heapZ: number }
interface Fall { readonly span: Span; readonly stones: Blocks; readonly parts: readonly Stone[]; readonly t: number | null; heap: Mesh | null; key: string }
interface Chip { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; size: number; long: number; col: Col; k: number }

/** Earth out of a tunnel, 1 m high and 1.9 m wide each way from its middle. */
function earth(): Shape {
  const g = new Shape(), n = 16, m = 5, P = (i: number, j: number): V => { const a = (i / n) * Math.PI * 2, k = j / m, w = 1.9 * k * (1 + 0.12 * Math.sin(a * 3 + 1) + 0.07 * Math.sin(a * 7)); return [Math.cos(a) * w, (1 - k) ** 1.15 * (1 + 0.1 * Math.sin(a * 4) * k) - (j === m ? 0.06 : 0), Math.sin(a) * w]; };
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) g.face(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), shade(EARTH, 0.8 + 0.42 * hash(i, j)), [0, -2, 0]);
  for (let i = 0; i < 46; i++) { const a = hash(i, 1) * 6.28, k = 0.15 + 0.9 * hash(i, 2), r = 0.05 + 0.09 * hash(i, 3); g.box(Math.cos(a) * 1.85 * k, Math.max(0.02, (1 - Math.min(1, k)) ** 1.15), Math.sin(a) * 1.85 * k, r * 2, r * 1.5, r * 2, shade(EARTH, 0.7 + 0.6 * hash(i, 4))); }
  return g;
}

export class SiegeScene {
  private readonly air: Air; private readonly marks: Marks; private readonly gate: GateProp; private readonly watch: Watch; private readonly machines: Machine[]; private readonly flying: Blocks; private readonly chips: Blocks;
  private readonly bits: Chip[] = []; private falls: Fall[] = []; private readonly seen = new WeakSet<FallingView>(); private readonly landed = new WeakSet<FallingView>();
  readonly inward: number; private readonly inside: { x: number; z: number }; private last: number; private open = 0; private hit = -9; private force = 0; private fell: number | null = null; private readonly started = new WeakMap<object, number>();
  /** Holes the wall is drawn with, and how it leans before a fall. */ private cutKey = ''; private quake = 0; private quakeT = 0; private readonly calm: boolean; private readonly carry: Record<string, number> = {};
  /** What an order he is about to give is about, drawn by `aim`. */ aim: { readonly kind: 'gate' } | { readonly kind: 'engine'; readonly e: EngineView } | { readonly kind: 'wall'; readonly piece: Wall; readonly drop?: boolean } | null = null;

  constructor(private readonly kit: MeshKit, private readonly S: BattleStateView, private readonly H: HeightFn, private readonly city: City, private readonly cam: ArcRotateCamera, private readonly me: Side, baked: boolean, private readonly phone: boolean) {
    const G = this.siege.gate, mine = S.units.filter(u => u.side === 1), n = mine.length || 1, mx = mine.reduce((s, u) => s + u.mx, 0) / n, mz = mine.reduce((s, u) => s + u.mz, 0) / n;
    // the wall beside the gate runs along x or not: take the line of the nearest piece
    const w = S.walls.map(k => ({ k, d: Math.min(Math.hypot(k.x1 - G.x, k.z1 - G.z), Math.hypot(k.x2 - G.x, k.z2 - G.z)) })).sort((a, b) => a.d - b.d)[0]?.k, l = w ? Math.hypot(w.x2 - w.x1, w.z2 - w.z1) : 1, ux = w ? (w.x2 - w.x1) / l : 1, uz = w ? (w.z2 - w.z1) / l : 0, on = (mx - G.x) * -uz + (mz - G.z) * ux > 0 ? 1 : -1, nx = -uz * on, nz = ux * on;
    this.inward = Math.atan2(nx, nz); this.inside = { x: G.x + nx * 90, z: G.z + nz * 90 };
    const c = Math.cos(this.inward), s = Math.sin(this.inward), y0 = H(G.x, G.z);
    this.gate = makeGate(kit, G.width, (x, z) => H(G.x + x * c + z * s, G.z - x * s + z * c) - y0); this.gate.root.position.set(G.x, y0, G.z); this.gate.root.rotation.y = this.inward;
    this.watch = new Watch(kit, S, G, this.inward, H, baked, phone);
    const cloth = { field: hex(SIDE[0].palette.banner.field), trim: hex(SIDE[0].palette.banner.trim) };
    this.machines = this.siege.engines.map(e => {
      const heap = e.kind === 'roof' ? solidMesh(kit, 'earth', earth(), kit.vmat) : null; heap?.setEnabled(false);
      return { prop: makeEngine(kit, e.kind, cloth), heap, rolled: 0, x: e.x, z: e.z, dug: 0, char: 0, burnt: null, hits: strokes(S.tick), heapX: e.x, heapZ: e.z };
    });
    this.air = new Air(kit.scene, phone ? 420 : 1000); this.marks = new Marks(kit); this.flying = new Blocks(kit, 'falling', 48); this.chips = new Blocks(kit, 'chips', 160);
    this.calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; this.last = S.t; this.cut();
  }
  private get siege(): SiegeState { return this.S.siege!; }

  /** What the rubble of a hole adds to the height of the ground. Men climb it. */
  lift(x: number, z: number): number { let y = 0; for (const f of this.falls) if (f.t !== null) y = Math.max(y, heapHeight(f.span, x, z, this.last - f.t)); return y; }

  // ---------- the wall ----------
  /** The hole a piece of wall leaves in what is drawn: those that fell, and one that leans. */
  private cut(): void {
    const Z = this.siege, S = this.S, leaning = Z.engines.find(e => e.tunnel?.falls != null && e.tunnel.falls < LEANS)?.tunnel, piece = leaning ? SIM.wallPiece?.(leaning.tx, leaning.tz) ?? null : null;
    const holes = Z.breaches.map(b => ({ b, wall: this.wallAt(b) })), key = `${holes.map(h => `${h.b.x},${h.b.z}`).join(';')}|${piece ? `${piece.x1},${piece.z1}` : ''}`;
    if (key === this.cutKey) return; this.cutKey = key;
    const all = [...holes.map(h => h.wall), ...(piece ? [piece] : [])], was = new Map(this.falls.map(f => [`${Math.round(f.span.x)},${Math.round(f.span.z)}`, f])), next: Fall[] = [];
    const lay = (w: Wall, t: number | null): void => {
      const span = spanOf(w, this.inside), id = `${Math.round(span.x)},${Math.round(span.z)}`, old = was.get(id); was.delete(id);
      if (old && old.t === t) { next.push(old); return; }
      const parts = old?.parts ?? stonesOf(span, this.H, this.phone ? 50 : 90), f: Fall = { span, parts, stones: old?.stones ?? new Blocks(this.kit, 'stones', parts.length), t, heap: old?.heap ?? null, key: '' };
      if (t !== null) {
        const g = heapMesh(span, this.H); f.heap = solidMesh(this.kit, 'heap', g, this.kit.vmat); const ends = solidMesh(this.kit, 'ends', endsShape(span, this.H), this.kit.vmat); ends.parent = f.heap; f.heap.scaling.y = 1;
        if (S.t - t < 3) this.wallFalls(span);
      }
      next.push(f);
    };
    for (const h of holes) lay(h.wall, h.b.t); if (piece) lay(piece, null);
    for (const f of was.values()) { f.stones.dispose(); f.heap?.dispose(); }
    this.falls = next; this.city.cut(all);
  }
  /** The piece of wall that stood where a hole is now. It lay between the two walls that end at it. */
  private wallAt(b: { x: number; z: number; width: number }): Wall {
    let ux = 1, uz = 0, bd = 1e9; for (const w of this.S.walls) for (const [x, z, ox, oz] of [[w.x1, w.z1, w.x2, w.z2], [w.x2, w.z2, w.x1, w.z1]] as const) { const d = Math.abs(Math.hypot(x - b.x, z - b.z) - b.width / 2), l = Math.hypot(ox - x, oz - z); if (d < bd && l > 0.5) { bd = d; ux = (ox - x) / l; uz = (oz - z) / l; } }
    const h = b.width / 2; return { x1: b.x - ux * h, z1: b.z - uz * h, x2: b.x + ux * h, z2: b.z + uz * h };
  }
  private wallFalls(s: Span): void {
    const n = this.phone ? 80 : 190, A = this.air; this.shock(s.x, s.z, 1.5);
    for (let i = 0; i < n; i++) {
      const r = (k: number): number => hash(i, k + 300), u = (r(1) * 2 - 1) * (s.half + 1), v = (r(2) - 0.5) * 3, out = (r(3) - 0.45) * 15, y = 0.4 + 5 * r(4) ** 1.6, x = s.x + s.ux * u + s.nx * v, z = s.z + s.uz * u + s.nz * v, big = r(5), slow = r(6) < 0.3;
      A.puff({ x, y: this.H(x, z) + y, z, vx: s.nx * out + s.ux * (r(7) - 0.5) * 7, vy: slow ? 2.6 + 2.6 * r(8) : 1.2 * r(8), vz: s.nz * out + s.uz * (r(7) - 0.5) * 7, life: slow ? 7 + 7 * r(9) : 3 + 5 * r(9), from: 1.2 + big, to: 3.8 + 5 * big, col: shade(DUST, 0.8 + 0.3 * r(10)), a: slow ? 0.34 : 0.62, drag: 0.85, ground: this.H(x, z) - 0.2 }, this.S.t + 0.9 * r(11) ** 1.4);
    }
  }

  // ---------- small things ----------
  /** The ground shakes, felt less from far away. */
  private shock(x: number, z: number, k: number): void { if (this.calm) return; const p = this.cam.globalPosition, d = Math.hypot(p.x - x, p.z - z, p.y); this.quake = Math.max(this.quake, k * Math.min(1, 90 / Math.max(30, d))); this.quakeT = 0; }
  /** `rate` puffs a second of battle time, as a whole number for this frame. */
  private due(key: string, rate: number, dt: number): number { const v = (this.carry[key] ?? 0) + rate * dt * (this.phone ? 0.55 : 1), n = Math.floor(v); this.carry[key] = v - n; return Math.min(12, n); }
  private chip(x: number, y: number, z: number, dir: number, n: number, col: Col, hard = 1): void {
    for (let i = 0; i < n; i++) { const a = dir + (this.air.rand() - 0.5) * 2.4, v = (1 + 4 * this.air.rand()) * hard; this.bits.push({ x, y, z, vx: Math.sin(a) * v, vy: (1 + 4 * this.air.rand()) * hard, vz: Math.cos(a) * v, t: this.S.t, size: 0.05 + 0.08 * this.air.rand(), long: 0.2 + 0.5 * this.air.rand(), col: shade(col, 0.8 + 0.5 * this.air.rand()), k: this.air.rand() * 6 }); if (this.bits.length > 150) this.bits.shift(); }
  }
  /** A point of the gate in the world: `x` along it, `z` into the city. */
  at(x: number, z: number): [number, number] { const g = this.siege.gate, c = Math.cos(this.inward), s = Math.sin(this.inward); return [g.x + x * c + z * s, g.z - x * s + z * c]; }
  private flame(x: number, y: number, z: number, ground: number, k: number): void { const r = this.air; r.puff({ x, y, z, vy: 1.7 + 1.6 * r.rand(), life: 0.45 + 0.5 * r.rand(), from: 0.55 * k + 0.3 * k * r.rand(), to: 0.16 * k, col: DUST, a: 0.95, glow: 1, tall: 1.75, drag: 0.4, ground: ground - 1 }, this.S.t); }
  private smoke(x: number, y: number, z: number, ground: number, k: number, col: Col = SMOKE, a = 0.5): void { const r = this.air; r.puff({ x, y, z, vx: (r.rand() - 0.5) * 0.9, vy: (3.2 + 1.8 * r.rand()) * Math.sqrt(k), vz: (r.rand() - 0.5) * 0.9, life: 5.5 + 3.5 * r.rand(), from: 0.75 * k, to: 4 * k, col: shade(col, 0.8 + 0.5 * r.rand()), a, drag: 0.32, ground: ground - 0.4 }, this.S.t); }

  // ---------- every frame ----------
  /** `tick`: the battle's tick with what has passed of the next one, for what swings. */
  frame(dt: number, tick: number): void {
    const S = this.S, Z = this.siege, t = S.t, step = Math.min(0.4, Math.max(0, t - this.last)); this.last = t;
    this.cut(); this.gateFrame(step, t, tick); Z.engines.forEach((e, i) => this.engineFrame(e, this.machines[i]!, step, t, tick));
    for (const f of this.falls) this.fallFrame(f, t);
    this.fallingFrame(t); this.blazeFrame(step, t); this.watch.frame(S); this.chipFrame(t); this.air.frame(t); this.markFrame(dt);
    // the shaking of the picture runs on real time
    if (this.quake > 0.002) { this.quakeT += dt; this.quake *= Math.exp(-dt * 3.4); const q = this.quake * Math.min(1, this.cam.radius / 60), a = this.quakeT * 46; this.cam.targetScreenOffset = new Vector2(Math.sin(a) * q * 0.8, Math.sin(a * 1.31 + 1) * q); } else if (this.quake) { this.quake = 0; this.cam.targetScreenOffset = Vector2.Zero(); }
  }

  private gateFrame(step: number, t: number, tick: number): void {
    const g = this.siege.gate, down = g.state === 'down', near = this.phone ? 0.6 : 1;
    if (down && this.fell === null) { this.fell = this.S.events.find(e => e.kind === 'gate')?.t ?? t; if (t - this.fell < 3) this.gateFalls(); }
    if (!down) this.fell = null;
    this.open += Math.max(-step * 1.1, Math.min(step * 1.6, (g.state === 'door' && this.wayUsed() ? 1 : 0) - this.open));
    const s = Math.max(0, (tick - this.hit) / 30), shake = s < 2 ? this.force * Math.exp(-s * 5) * Math.cos(s * 26) : 0;
    this.gate.show({ wear: 1 - g.strength / g.full, shake, open: this.open, fallen: this.fell === null ? null : t - this.fell });
    if (down) { const age = t - this.fell!; if (age < 40) for (let i = this.due('rest', 2.2 * near * (1 - age / 40), step); i > 0; i--) { const [x, z] = this.at((this.air.rand() - 0.5) * g.width * 0.8, this.air.rand() * 4); this.smoke(x, this.H(x, z) + 0.2, z, this.H(x, z), 0.8, DUST, 0.16); } return; }
    // axes: splinters fly where men stand at it
    const cutter = g.cutter, axes = cutter && g.eta !== null ? cutter.soldiers.filter(m => m.alive && (m as { lunge?: number }).lunge! > 0.8) : [];
    for (let i = this.due('axes', axes.length ? 16 : 0, step); i > 0 && axes.length; i--) { const m = axes[Math.floor(this.air.rand() * axes.length)]!, dx = m.x - g.x, dz = m.z - g.z, k = dx * Math.cos(this.inward) - dz * Math.sin(this.inward), [x, z] = this.at(k, -0.25); if (Math.hypot(x - m.x, z - m.z) < 3.6) { this.chip(x, this.H(x, z) + 1 + 0.8 * this.air.rand(), z, this.inward + Math.PI, 2, FRESH, 0.7); if (this.force < 0.05 || tick - this.hit > 14) { this.force = 0.035; this.hit = tick; } } }
  }
  /** The rules keep the door open as long as men of a sally are out. Under the ram it is pushed shut again while nobody goes through, so that the ram has something to strike. */
  private wayUsed(): boolean {
    const Z = this.siege, g = Z.gate; if (!Z.engines.some(e => e.kind === 'ram' && e.state === 'working' && e.crew >= 8)) return true;
    for (const s of this.S.soldiers) if (s.alive && s.side === 1) { const dx = s.x - g.x, dz = s.z - g.z; if (dx * dx + dz * dz < 64) return true; }
    return false;
  }
  private gateFalls(): void {
    const g = this.siege.gate, n = this.phone ? 70 : 170, A = this.air; this.shock(g.x, g.z, 1.35);
    for (let i = 0; i < n; i++) {
      const r = (k: number): number => hash(i, k + 500), k = (r(1) - 0.5) * g.width, mid = Math.abs(k) < 6, late = mid ? 0.1 * r(2) : 0.75 + 0.05 * Math.abs(k) + 0.5 * r(2), [x, z] = this.at(k, mid ? 0.5 : 1.2 + 4.5 * r(3)), go = mid ? 2 + 9 * r(4) : (r(4) - 0.3) * 6, y = mid ? 0.4 + 4 * r(5) : 0.3 + 0.8 * r(5);
      A.puff({ x, y: this.H(x, z) + y, z, vx: Math.sin(this.inward) * go + Math.cos(this.inward) * (r(6) - 0.5) * 6, vy: 0.4 + 2.4 * r(7) ** 2, vz: Math.cos(this.inward) * go - Math.sin(this.inward) * (r(6) - 0.5) * 6, life: 2.2 + 5 * r(8), from: 0.9 + 0.8 * r(9), to: 3 + 4 * r(9), col: shade(DUST, 0.82 + 0.3 * r(10)), a: 0.5, drag: 1, ground: this.H(x, z) - 0.2 }, this.S.t + late);
    }
    for (let i = 0; i < 46; i++) { const [x, z] = this.at((hash(i, 1) - 0.5) * 9, 0); this.chip(x, this.H(x, z) + 0.6 + 3 * hash(i, 2), z, this.inward + (hash(i, 3) < 0.3 ? Math.PI : 0), 1, i % 5 ? FRESH : IRON, 1.7); }
  }

  private engineFrame(e: EngineView, m: Machine, step: number, t: number, tick: number): void {
    const H = this.H, f = e.facing, sn = Math.sin(f), cs = Math.cos(f), y = H(e.x, e.z), gone = Math.hypot(e.x - m.x, e.z - m.z);
    if (gone > 0) { if (gone < 3) m.rolled += gone; m.x = e.x; m.z = e.z; if (gone < 3 && e.state === 'rolling') for (let i = this.due(`roll${e.id}`, 5, step); i > 0; i--) { const s = this.air.rand() < 0.5 ? -2.5 : 2.5, x = e.x + cs * s - sn * 3, z = e.z - sn * s - cs * 3; this.smoke(x, H(x, z) + 0.2, z, H(x, z), 0.45, DUST, 0.2); } }
    m.prop.place(e.x, y, e.z, f, -Math.atan2(H(e.x + sn * 3, e.z + cs * 3) - H(e.x - sn * 3, e.z - cs * 3), 6));
    const burned = e.state === 'burned', works = e.kind === 'ram' && e.state === 'working' && e.crew >= 8 && this.siege.gate.state !== 'down', loss = 1 - e.strength / e.full;
    m.char += ((e.fire > 0 ? Math.min(1, 0.25 + loss) : loss * 0.8) - m.char) * Math.min(1, step * 2);
    if (burned && m.burnt === null) m.burnt = this.S.events.find(k => k.kind === 'engine' && k.text.includes(e.kind === 'ram' ? 'ram' : 'roof'))?.t ?? t;
    m.prop.show({ rolled: m.rolled, swing: works ? swingAt(tick) : 0, char: m.char, heap: burned });
    // the blow
    const n = strokes(tick); if (works && n > m.hits && step > 0) { this.hit = n * STROKE + STRIKES_AT; this.force = 0.34; const [x, z] = this.at(0, -0.3), hy = H(x, z); this.chip(x, hy + ENGINE.trunk, z, this.inward + Math.PI, 7, FRESH); for (let i = 0; i < 7; i++) { const [px, pz] = this.at((this.air.rand() - 0.5) * 8, -0.4); this.smoke(px, hy + 0.3 + 4.4 * this.air.rand(), pz, hy, 0.5, DUST, 0.3); } this.shock(x, z, 0.12); }
    m.hits = n;
    // fire: along the ridge and down both sides, and a black column over it
    const on = (lx: number, ly: number, lz: number): [number, number, number] => [e.x + lx * cs + lz * sn, y + ly, e.z - lx * sn + lz * cs], R = this.air;
    if (e.fire > 0) {
      const k = Math.min(1, 0.35 + loss * 1.4);
      for (let i = this.due(`fire${e.id}`, 74 * k, step); i > 0; i--) { const s = R.rand() * 2 - 1, p = on(s * ENGINE.wide, ENGINE.eave + (ENGINE.ridge - ENGINE.eave) * (1 - Math.abs(s)), (R.rand() * 2 - 1) * ENGINE.long); this.flame(p[0], p[1], p[2], y, 1.5 + 0.7 * k); }
      for (let i = this.due(`fume${e.id}`, 13, step); i > 0; i--) { const p = on(0, ENGINE.ridge + 0.6, (R.rand() * 2 - 1) * 3); this.smoke(p[0], p[1], p[2], y, 1.3, SMOKE, 0.46); }
    }
    if (burned) { const age = t - m.burnt!; if (age < 14) for (let i = this.due(`ember${e.id}`, 34 * (1 - age / 14), step); i > 0; i--) { const p = on((R.rand() * 2 - 1) * 1.8, 0.3, (R.rand() * 2 - 1) * 3); this.flame(p[0], p[1], p[2], y, 0.9); } if (age < 90) for (let i = this.due(`after${e.id}`, 3.5 * (1 - age / 90), step); i > 0; i--) { const p = on((R.rand() * 2 - 1) * 1.5, 0.5, (R.rand() * 2 - 1) * 2.6); this.smoke(p[0], p[1], p[2], y, 0.9, SMOKE, 0.4); } }
    this.digFrame(e, m, step, y);
  }
  /** The heap of earth, the men with baskets, and the smoke once the props burn. */
  private digFrame(e: EngineView, m: Machine, step: number, y: number): void {
    const T = e.tunnel, H = this.H, R = this.air; if (!m.heap) return;
    if (T) { m.dug = T.dug; m.heapX = e.x + Math.cos(e.facing) * HEAP_AT; m.heapZ = e.z - Math.sin(e.facing) * HEAP_AT; } else if (e.state === 'rolling' || (e.state === 'idle' && !m.dug)) m.dug = 0;
    m.heap.setEnabled(m.dug > 0.01); if (m.dug > 0.01) { const k = Math.cbrt(m.dug); m.heap.position.set(m.heapX, H(m.heapX, m.heapZ), m.heapZ); m.heap.scaling.set(2.1 * k, 2.15 * k, 2.1 * k); }
    if (e.state === 'working' && e.crew >= 8) for (let i = this.due('dig', 2.5, step); i > 0; i--) { const x = m.heapX + (R.rand() - 0.5) * 3, z = m.heapZ + (R.rand() - 0.5) * 3; this.smoke(x, H(x, z) + 1.2 * Math.cbrt(m.dug), z, H(x, z), 0.35, EARTH, 0.3); }
    if (T?.falls == null) return;
    // out of the mouth under the roof, and out of cracks in the ground all the way to the wall, more and more
    const grown = Math.min(1, (62 - T.falls) / 25), dx = T.tx - T.x, dz = T.tz - T.z;
    for (let i = this.due('mouth', 7, step); i > 0; i--) this.smoke(e.x + (R.rand() - 0.5) * 2, y + 0.9, e.z + (R.rand() - 0.5) * 2, y, 0.8, SMOKE, 0.5);
    for (let i = this.due('vents', 6 + 22 * grown, step); i > 0; i--) { const v = R.rand(), near = v < 0.5, k = near ? 0.93 + 0.05 * R.rand() : (Math.floor(R.rand() * 7) + 1) / 8, side = near ? (R.rand() - 0.5) * 13 : 0, l = Math.hypot(dx, dz) || 1, s = this.leaning(T), x = T.x + dx * k + (near && s ? s.ux * side : 0) - (near && !s ? dz / l * side : 0), z = T.z + dz * k + (near && s ? s.uz * side : 0) + (near && !s ? dx / l * side : 0); this.smoke(x, H(x, z) + 0.05, z, H(x, z), 0.55 + 0.5 * grown, near ? GREY : SMOKE, 0.42); }
    if (T.falls < LEANS) { const s = this.leaning(T); if (s) for (let i = this.due('trickle', 10 + 26 * (1 - T.falls / LEANS), step); i > 0; i--) { const u = (R.rand() * 2 - 1) * s.half, x = s.x + s.ux * u + s.nx * 1.3, z = s.z + s.uz * u + s.nz * 1.3, g = H(x, z); R.puff({ x, y: g + 4.6 * R.rand(), z, vx: s.nx, vy: -2, vz: s.nz, life: 1.6, from: 0.25, to: 1.1, col: DUST, a: 0.4, ground: g - 0.2 }, this.S.t); if (R.rand() < 0.35) this.chip(x, g + 4 * R.rand(), z, Math.atan2(s.nx, s.nz), 1, [0.6, 0.53, 0.42], 0.5); } if (step > 0 && T.falls < 5 && this.quake < 0.05) this.shock(T.tx, T.tz, 0.16); }
  }
  private leaning(T: { readonly tx: number; readonly tz: number }): Span | null { return this.falls.find(f => f.t === null && Math.hypot(f.span.x - T.tx, f.span.z - T.tz) < 2)?.span ?? null; }

  private fallFrame(f: Fall, t: number): void {
    const lit = f.t === null ? this.siege.engines.find(e => e.tunnel?.falls != null && Math.hypot(e.tunnel.tx - f.span.x, e.tunnel.tz - f.span.z) < 2)?.tunnel?.falls ?? 0 : 0, lean = f.t === null ? Math.max(0, 1 - lit / LEANS) ** 1.6 : 1, since = f.t === null ? 0 : Math.max(1e-3, t - f.t);
    const key = f.t === null ? lean.toFixed(4) : Math.min(5, since).toFixed(3); if (key === f.key) return; f.key = key;
    // the sappers' wall leaned before it fell; one dropped by hand stands straight until then
    f.stones.begin(); for (const b of f.parts) { const p = stonePose(f.span, b, since, lean); if (p.k) f.stones.add(p.x, p.y, p.z, p.q, b.w, b.h, b.d, b.col); } f.stones.end();
    if (f.heap) { const k = heapHeight(f.span, f.span.x, f.span.z, since) / (heapHeight(f.span, f.span.x, f.span.z, 99) || 1), y = this.H(f.span.x, f.span.z); f.heap.scaling.y = Math.max(0.02, k); f.heap.position.y = y * (1 - f.heap.scaling.y) - (1 - k) * 0.5; }
  }

  /** Stones and jars on their way down, and what they do where they land. */
  private fallingFrame(t: number): void {
    const F = this.flying, R = this.air; F.begin();
    for (const f of this.siege.falling) {
      if (!this.seen.has(f)) { this.seen.add(f); const dx = f.x - this.siege.gate.x, dz = f.z - this.siege.gate.z; this.watch.drops(dx * Math.cos(this.inward) - dz * Math.sin(this.inward)); }
      const k = Math.min(1, (t - f.t) / Math.max(0.01, f.land - f.t)), y0 = this.H(f.x, f.z) + FROM, y1 = this.H(f.tx, f.tz) + 0.15, x = f.x + (f.tx - f.x) * k, z = f.z + (f.tz - f.z) * k, y = y0 + (y1 - y0) * k * k + 1.1 * k * (1 - k), spin = after(turnAbout(1, 0.3, 0, (t - f.t) * 6 + f.x), turnAbout(0, 1, 0, f.z * 9 + f.tx));
      const down = k >= 1;
      if (f.kind === 'stone') F.add(x, y + (down ? 0.05 : 0), z, down ? turnAbout(0.2, 1, 0.1, f.tx) : spin, 0.52, 0.44, 0.48, [0.6, 0.55, 0.47]);
      else if (!down) { F.add(x, y, z, spin, 0.34, 0.46, 0.34, [0.62, 0.33, 0.18]); this.flame(x, y + 0.2, z, this.H(x, z), 0.8); if (R.rand() < 0.5) this.smoke(x, y, z, this.H(x, z), 0.3, SMOKE, 0.4); }
      if (down && !this.landed.has(f)) {
        this.landed.add(f); if (t - f.land > 1) continue; const g = this.H(f.tx, f.tz);
        if (f.kind === 'stone') { for (let i = 0; i < 5; i++) R.puff({ x: f.tx, y: g + 0.2, z: f.tz, vx: (R.rand() - 0.5) * 3, vy: 1.4 * R.rand(), vz: (R.rand() - 0.5) * 3, life: 1.1, from: 0.3, to: 1.3, col: DUST, a: 0.5, ground: g - 0.2 }, t); this.chip(f.tx, g + 0.1, f.tz, R.rand() * 6, 4, EARTH, 0.6); }
        else { this.shock(f.tx, f.tz, 0.1); for (let i = 0; i < 34; i++) { const a = R.rand() * 6.283, v = 1.5 + 5 * R.rand(); R.puff({ x: f.tx, y: g + 0.4, z: f.tz, vx: Math.sin(a) * v, vy: 1 + 3.4 * R.rand(), vz: Math.cos(a) * v, life: 0.5 + 0.5 * R.rand(), from: 1.1, to: 0.4, col: DUST, a: 1, glow: 1, tall: 1.4, drag: 2.2, ground: g - 1 }, t); } this.chip(f.tx, g + 0.3, f.tz, 0, 10, [0.62, 0.33, 0.18]); }
      }
    }
    F.end();
  }
  private blazeFrame(step: number, t: number): void {
    this.siege.blazes.forEach((b, i) => {
      if (!this.started.has(b)) this.started.set(b, t); const left = Math.min(1, (b.until - t) / 2.5), R = this.air; if (left <= 0) return;
      for (let q = this.due(`blaze${i}`, 95 * left, step); q > 0; q--) { const a = R.rand() * 6.283, r = b.r * Math.sqrt(R.rand()) * 0.95, x = b.x + Math.sin(a) * r, z = b.z + Math.cos(a) * r, g = this.H(x, z); this.flame(x, g + 0.35, z, g, 1.25 + 0.5 * (1 - r / b.r)); }
      for (let q = this.due(`reek${i}`, 5, step); q > 0; q--) this.smoke(b.x + (R.rand() - 0.5) * 4, this.H(b.x, b.z) + 1.6, b.z + (R.rand() - 0.5) * 4, this.H(b.x, b.z), 0.9, SMOKE, 0.45);
    });
  }
  /** Splinters and clods: thrown, down, and gone after a while. And the baskets of the men who carry earth. */
  private chipFrame(t: number): void {
    const C = this.chips; C.begin();
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const c = this.bits[i]!, e = t - c.t; if (e < 0 || e > 6) { this.bits.splice(i, 1); continue; }
      let y = c.y + c.vy * e - 4.9 * e * e, s = e; const g = this.H(c.x + c.vx * e, c.z + c.vz * e) + c.size / 2; if (y < g) { s = (c.vy + Math.sqrt(c.vy * c.vy + 19.6 * Math.max(0, c.y - g))) / 9.8; y = g; } // it lies where it came down
      const thin = Math.min(1, (6 - e) / 1.5); C.add(c.x + c.vx * s, y, c.z + c.vz * s, after(turnAbout(1, 0, 0.4, y > g + 0.01 ? e * 11 + c.k : 0), turnAbout(0, 1, 0, c.k)), c.size * thin, c.size * thin, c.long * thin, c.col);
    }
    for (const e of this.siege.engines) if (e.tunnel && e.state === 'working' && e.unit !== null) for (const m of this.S.units[e.unit]!.soldiers) {
      if (!m.alive || !m.job || m.job.i < 16 || m.job.e !== e) continue;
      const x = m.x + Math.sin(m.a) * 0.42, z = m.z + Math.cos(m.a) * 0.42, full = Math.hypot(m.x - e.x, m.z - e.z) > 2.6 && (m.a - e.facing) % (Math.PI * 2) !== 0, y = this.H(x, z) + 0.98; C.add(x, y, z, turnAbout(0, 1, 0, m.a), 0.46, 0.36, 0.4, [0.62, 0.48, 0.28]); if (full) C.add(x, y + 0.2, z, turnAbout(0, 1, 0, m.a), 0.38, 0.12, 0.32, EARTH);
    }
    C.end();
  }

  // ---------- the marks ----------
  private beat = 0;
  private markFrame(dt: number): void {
    const M = this.marks, H = this.H, c = this.cam.globalPosition; this.beat += dt; M.begin();
    /** The face of the wall that he looks at, with its foot, its sides and its top. */
    const wall = (p: Wall, col: Col, off = 0, thick = 0.34): void => { const s = spanOf(p, this.inside), side = (c.x - s.x) * s.nx + (c.z - s.z) * s.nz > 0 ? 1.25 : -1.25, P = (u: number, up: number): V => { const x = s.x + s.ux * u + s.nx * side, z = s.z + s.uz * u + s.nz * side; return [x, H(x, z) + up, z]; }; M.ring([P(-s.half, 0.25), P(s.half, 0.25), P(s.half, 5.2), P(-s.half, 5.2)], col, thick, 1.3, off); };
    if (this.S.started && !this.S.over) for (const e of this.siege.engines) {
      const T = e.tunnel; if (!T || e.state === 'done' || !seesTunnel(this.me, e)) continue;
      const lie = (k: number): V => { const x = T.x + (T.tx - T.x) * k, z = T.z + (T.tz - T.z) * k; return [x, H(x, z) + 0.16, z]; }, from = Math.min(0.95, 4.6 / (Math.hypot(T.tx - T.x, T.tz - T.z) || 1)), piece = SIM.wallPiece?.(T.tx, T.tz);
      // what is dug in gold, what is still to dig in white and thin; the holder sees only where it leads
      const dug = this.me === 0 ? from + (0.97 - from) * T.dug : 0.97; if (T.dug > 0.02) M.line(lie(from), lie(dug), T.falls !== null ? RED_HOT : GOLD_LINE, 0.5, 1.5); if (dug < 0.95) M.line(lie(dug), lie(0.97), PALE_LINE, 0.34, 1.2);
      if (piece) wall(piece, T.falls !== null ? RED_HOT : GOLD_LINE);
    }
    const a = this.aim, off = (this.beat * 0.8) % 1, col = a?.kind === 'wall' && a.drop ? RED_HOT : GOLD_LINE;
    if (a?.kind === 'wall') wall(a.piece, col, off, 0.34);
    if (a?.kind === 'engine') { const e = a.e, sn = Math.sin(e.facing), cs = Math.cos(e.facing), P = (x: number, z: number): V => { const px = e.x + x * cs + z * sn, pz = e.z - x * sn + z * cs; return [px, H(px, pz) + 0.16, pz]; }; M.ring([P(-3.6, -5), P(3.6, -5), P(3.6, 5), P(-3.6, 5)], col, 0.3, 1.3, off); }
    if (a?.kind === 'gate') { const w = this.siege.gate.width / 2, side = Math.sin(this.inward) * (c.x - this.siege.gate.x) + Math.cos(this.inward) * (c.z - this.siege.gate.z) < 0 ? -0.7 : 3, P = (x: number, up: number): V => { const [px, pz] = this.at(x, side); return [px, H(px, pz) + up, pz]; }; M.ring([P(-w, 0.25), P(w, 0.25), P(w, 6.1), P(-w, 6.1)], col, 0.3, 1.7, off); }
    M.end(0.86 + 0.14 * Math.sin(this.beat * 5));
  }

  /** What is on the field, for QA. */
  get count(): { puffs: number; stones: number } { return { puffs: this.air.count, stones: this.falls.reduce((n, f) => n + f.stones.count, 0) }; }
  dispose(): void {
    this.cam.targetScreenOffset = Vector2.Zero(); this.air.dispose(); this.marks.dispose(); this.gate.dispose(); this.watch.dispose(); this.flying.dispose(); this.chips.dispose();
    for (const m of this.machines) { m.prop.dispose(); m.heap?.dispose(); } for (const f of this.falls) { f.stones.dispose(); f.heap?.dispose(); } this.falls = [];
  }
}
const GOLD_LINE: Col = [1, 0.78, 0.2], PALE_LINE: Col = [1, 0.97, 0.86], RED_HOT: Col = [1, 0.4, 0.2];

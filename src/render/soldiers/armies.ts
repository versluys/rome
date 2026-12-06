// Draws every soldier, corpse and missile with thin instances: one mesh per unit type and side,
// one matrix per soldier, rewritten each frame from sim state.
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import type { MeshKit, Rgb } from '../scene/mesh-kit';
import { setY, setYP, setYR } from '../scene/matrices';
import type { BattleStateView, SoldierView } from '../sim-view';
import { buildSoldier, soldierMesh } from './meshes';
import type { Banners } from './banners';

type HeightFn = (x: number, z: number) => number;

/** Live soldiers of one type and side. alt is the testudo-pose mesh for heavy infantry. */
interface LiveMesh { readonly mesh: Mesh; readonly buf: Float32Array; readonly list: readonly SoldierView[]; readonly alt: AltMesh | null; readonly usingAlt: Uint8Array; readonly zeroed: Uint8Array }
interface AltMesh { readonly mesh: Mesh; readonly buf: Float32Array }
/** Corpses of one type and side; n grows as soldiers die. */
interface CorpseMesh { readonly mesh: Mesh; readonly buf: Float32Array; n: number }
/** A soldier falling over: half a second from standing to lying. */
interface Dying { readonly dm: CorpseMesh; readonly idx: number; readonly t0: number; readonly x: number; readonly z: number; readonly a: number; readonly dir: number; readonly mt: boolean }
/** A fixed-capacity pool of missiles of one kind. */
interface MissileMesh { readonly mesh: Mesh; readonly buf: Float32Array; readonly cap: number }

export class Armies {
  private live: LiveMesh[] = [];
  private corpses: CorpseMesh[] = [];
  private dying: Dying[] = [];
  /** Which corpse mesh a soldier falls into. */
  private corpseOf = new Map<SoldierView, CorpseMesh>();
  private readonly flyM: readonly [MissileMesh, MissileMesh];
  private readonly stuckM: readonly [MissileMesh, MissileMesh];
  private readonly stuckN: [number, number] = [0, 0];

  constructor(private readonly kit: MeshKit, private readonly H: HeightFn) {
    this.flyM = [this.missile(0.85, 0.035, 2500, [0.25, 0.18, 0.1]), this.missile(1.6, 0.045, 600, [0.42, 0.3, 0.17])];
    this.stuckM = [this.missile(0.85, 0.035, 1800, [0.25, 0.18, 0.1]), this.missile(1.6, 0.045, 400, [0.42, 0.3, 0.17])];
  }

  private missile(len: number, th: number, cap: number, col: Rgb): MissileMesh {
    const { box } = this.kit;
    const m = this.kit.merge([box(th, th, len, 0, 0, 0, col), box(th * 4, th * 0.6, len * 0.15, 0, 0, -len * 0.42, [0.85, 0.85, 0.8])]);
    m.material = this.kit.vmat;
    const buf = new Float32Array(cap * 16);
    m.thinInstanceSetBuffer('matrix', buf, 16, false); m.thinInstanceCount = 0; m.isVisible = false;
    return { mesh: m, buf, cap };
  }

  /** Throw away all soldier meshes and banners and build them for a new battle. */
  rebuild(S: BattleStateView, banners: Banners): void {
    for (const m of this.live) { m.mesh.dispose(); if (m.alt) m.alt.mesh.dispose(); }
    for (const c of this.corpses) c.mesh.dispose();
    banners.rebuild([]);
    this.live = []; this.corpses = []; this.dying = []; this.corpseOf = new Map();
    // one live and one corpse mesh per unit type on the field, in the order types first appear
    const types = [...new Map(S.soldiers.map(s => [s.u.T.key, s.u.T])).values()];
    for (const side of [0, 1] as const) for (const T of types) {
      const tk = T.key, list = S.soldiers.filter(s => s.side === side && s.u.T.key === tk);
      if (!list.length) continue;
      // separate geometry for corpses: thin-instance buffers live on the geometry
      const m = soldierMesh(this.kit, tk, T.cls, side), dm = soldierMesh(this.kit, tk, T.cls, side); dm.material = this.kit.deadMat;
      const buf = new Float32Array(list.length * 16); m.thinInstanceSetBuffer('matrix', buf, 16, false);
      const corpse: CorpseMesh = { mesh: dm, buf: new Float32Array(list.length * 16), n: 0 };
      dm.thinInstanceSetBuffer('matrix', corpse.buf, 16, false); dm.thinInstanceCount = 0; dm.isVisible = false;
      for (const s of list) this.corpseOf.set(s, corpse);
      let alt: AltMesh | null = null;
      if (tk === 'heavy') { const mt = buildSoldier(this.kit, 'heavyT', side), ab = new Float32Array(list.length * 16); mt.thinInstanceSetBuffer('matrix', ab, 16, false); alt = { mesh: mt, buf: ab }; }
      this.live.push({ mesh: m, buf, list, alt, usingAlt: new Uint8Array(list.length), zeroed: new Uint8Array(list.length) });
      this.corpses.push(corpse);
    }
    banners.rebuild(S.units);
    for (let k = 0; k < 2; k++) { const sm = this.stuckM[k]!; this.stuckN[k] = 0; sm.mesh.thinInstanceCount = 0; sm.mesh.isVisible = false; }
  }

  /** Per frame: pose live soldiers, start new falls, animate falls, place missiles. Drains S.dead and S.newStuck. */
  frame(S: BattleStateView): void {
    const H = this.H, t = S.t;
    for (const L of this.live) {
      const list = L.list, alt = L.alt, ab = alt ? alt.buf : null;
      for (let i = 0; i < list.length; i++) {
        const s = list[i]!, o = i * 16;
        if (!s.alive) { if (!L.zeroed[i]) { L.buf.fill(0, o, o + 16); if (ab) ab.fill(0, o, o + 16); L.zeroed[i] = 1; } continue; }
        const useAlt = !!ab && s.u.form === 'testudo' && s.rank > 0 && s.state !== 'rout';
        if (useAlt !== !!L.usingAlt[i]) { (useAlt ? L.buf : ab!).fill(0, o, o + 16); L.usingAlt[i] = useAlt ? 1 : 0; }
        const b = useAlt ? ab! : L.buf;
        const sp = Math.hypot(s.vx, s.vz), mt = s.u.T.mounted;
        const y = H(s.x, s.z) + (sp > 0.4 ? Math.abs(Math.sin(t * (sp > 3.2 ? (mt ? 9 : 13) : 8) + s.phase)) * (mt ? 0.16 : 0.09) : 0);
        const l = s.lunge * (mt ? 0.5 : 0.32);
        setY(b, o, s.x + Math.sin(s.a) * l, y, s.z + Math.cos(s.a) * l, s.a);
      }
      L.mesh.thinInstanceBufferUpdated('matrix'); if (alt) alt.mesh.thinInstanceBufferUpdated('matrix');
    }
    // new dead
    for (const s of S.dead) {
      const dm = this.corpseOf.get(s);
      if (s.fled || !dm) continue;
      const idx = dm.n++;
      this.dying.push({ dm, idx, t0: t, x: s.x, z: s.z, a: s.a, dir: s.dieDir, mt: !!s.u.T.mounted });
      dm.mesh.thinInstanceCount = dm.n; dm.mesh.isVisible = true;
    }
    S.dead.length = 0;
    const touched = new Set<CorpseMesh>();
    for (let i = this.dying.length - 1; i >= 0; i--) {
      const d = this.dying[i]!, p = Math.min(1, (t - d.t0) / 0.5), e = p * p;
      if (d.mt) setYR(d.dm.buf, d.idx * 16, d.x, H(d.x, d.z) + 0.3 * e, d.z, d.a, d.dir * Math.PI / 2 * e);
      else setYP(d.dm.buf, d.idx * 16, d.x, H(d.x, d.z) + 0.16 * e, d.z, d.a, d.dir * Math.PI / 2 * e);
      touched.add(d.dm);
      if (p >= 1) this.dying.splice(i, 1);
    }
    for (const dm of touched) dm.mesh.thinInstanceBufferUpdated('matrix');
    // missiles in flight
    const cnt = [0, 0];
    for (const p of S.proj) {
      const m = this.flyM[p.kind]; if (cnt[p.kind]! >= m.cap) continue;
      const hv = Math.hypot(p.vx, p.vz);
      setYP(m.buf, cnt[p.kind]!++ * 16, p.x, p.y, p.z, Math.atan2(p.vx, p.vz), -Math.atan2(p.vy, hv));
    }
    for (let k = 0; k < 2; k++) { const m = this.flyM[k]!.mesh, c = cnt[k]!; m.thinInstanceCount = c; m.isVisible = c > 0; if (c) m.thinInstanceBufferUpdated('matrix'); }
    // missiles stuck in the ground: a ring buffer per kind, oldest overwritten first
    if (S.newStuck.length) {
      for (const a of S.newStuck) {
        const m = this.stuckM[a.kind], i = this.stuckN[a.kind] % m.cap; this.stuckN[a.kind]++;
        const L = a.kind ? 0.5 : 0.3;
        setYP(m.buf, i * 16, a.x - Math.sin(a.yaw) * Math.cos(a.pitch) * L, a.y + Math.sin(a.pitch) * L, a.z - Math.cos(a.yaw) * Math.cos(a.pitch) * L, a.yaw, a.pitch);
      }
      S.newStuck.length = 0;
      for (let k = 0; k < 2; k++) { const sm = this.stuckM[k]!, n = Math.min(this.stuckN[k]!, sm.cap); sm.mesh.thinInstanceCount = n; sm.mesh.isVisible = n > 0; if (n) sm.mesh.thinInstanceBufferUpdated('matrix'); }
    }
  }
}

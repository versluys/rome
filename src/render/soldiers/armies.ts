// Draws every soldier, corpse and missile with thin instances: one crowd per unit type and side
// (crowd.ts), one matrix per soldier, rewritten each frame from sim state.
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import type { MeshKit, Rgb } from '../scene/mesh-kit';
import { setG, setY, setYP, setYR } from '../scene/matrices';
import type { BattleStateView, SoldierView } from '../sim-view';
import { drawn } from './figures';
import { BoxCrowd, CrowdView, DESKTOP_LOD, PHONE_LOD, TroopCrowd } from './crowd';
import type { Crowd } from './crowd';
import { buildSoldier, soldierMesh } from './meshes';
import { SIDE } from '../hud/faction-colors';
import type { Banners } from './banners';
import { Dust } from './dust';
import { Shadows } from './shadows';
import { Bits } from './bits';
import { Mire } from './mire';
import { Mover, rand } from './mover';
import type { Marks } from './mover';
import { Whistle } from './whistle';
import { Pools } from './pools';
import { kitCode } from './smithed';
import type { Action } from '../style/troops/motion';
import { troop } from '../style/troops/roster';
import { downAmount, fallSign, LIE_LIFT, LIE_PITCH, thrownHeight } from './knockdown';

type HeightFn = (x: number, z: number) => number;

/**
 * Live soldiers of one type and side. alt is the testudo-pose mesh for heavy infantry.
 * Per soldier, for a knock-down (#95): downT is how long it was when it started, downLast the
 * `down` seen last frame, fall the way he falls (1 forward, -1 back). For a rider, dustT is when
 * his hooves next kick up dust while he surges into a formation.
 */
interface LiveMesh {
  readonly crowd: Crowd; readonly list: readonly SoldierView[]; readonly alt: Crowd | null; readonly usingAlt: Uint8Array; readonly zeroed: Uint8Array;
  /** Battle time each man was last moved and posed. */ readonly at: Float64Array;
  readonly downT: Float32Array; readonly downLast: Float32Array; readonly fall: Int8Array; readonly dustT: Float32Array;
  /** How far the men of a wild unit stray from their places, metres; and how far each has strayed now, 0 to 1. */ readonly loose: number; readonly stray: Float32Array;
  /** Poses, mud and blood of the baked figures (#207); null for the box figures, which only tip over. */ readonly mover: Mover | null;
}
/** Corpses of one type and side; n grows as soldiers die. */
interface CorpseMesh { readonly crowd: Crowd; n: number }
/**
 * A soldier falling over: half a second from standing to lying. p0 and y0 are the pitch and lift
 * he starts from: 0 for a man standing, his lying pose for a man killed while knocked down.
 */
interface Dying { readonly dm: CorpseMesh; readonly idx: number; readonly t0: number; readonly x: number; readonly z: number; readonly a: number; readonly dir: number; readonly mt: boolean; readonly p0: number; readonly y0: number }
/** A fixed-capacity pool of missiles of one kind. */
interface MissileMesh { readonly mesh: Mesh; readonly buf: Float32Array; readonly cap: number }

/** A baked figure falling: which fall it is, when it began and how far into it a man already down starts. */
interface Fall { readonly crowd: TroopCrowd; readonly idx: number; readonly t0: number; readonly from: number; readonly act: Action; readonly x: number; readonly z: number; readonly a: number; readonly gx: number; readonly gz: number }

const KINDS = 3;
/** Units that keep no ranks (the Mourned): how far man i stands from his place, along x (0) or z (1); 2 is a turn. It fades when he fights, so blows are drawn where they fall. */
const strayed = (L: LiveMesh, i: number, k: number): number => (L.loose ? L.loose * 2 * (rand(i, 50 + k) - 0.5) * L.stray[i]! : 0);
/**
 * Above this many men, dead or alive, a battle is drawn with savings that change the picture a little: far men and men out of
 * view move less often, and so on (#369). Up to it every picture is the one it always was. The sandbox has 1,223.
 */
export const MANY = 1300;
/** Metres from the camera over which shadows shrink away in such a battle. Beyond, a man is a few pixels high and his shadow less than one. */
const SHADOW_FADE = [150, 230] as const;
/**
 * Of the men in such a battle, those within the middle distance (LodBudget.mid) and in view are posed whenever the battle has moved on. The rest take
 * turns: every second frame, or every fourth for a man out of view or farther off than this, metres. His next pose makes up for the time he missed.
 */
const FAR_TURNS = 260;
const shadowAt = (d2: number): number => Math.max(0, Math.min(1, (SHADOW_FADE[1] - Math.sqrt(d2)) / (SHADOW_FADE[1] - SHADOW_FADE[0])));

export class Armies {
  private live: LiveMesh[] = [];
  private corpses: CorpseMesh[] = [];
  private dying: Dying[] = [];
  /** Which corpse mesh a soldier falls into. */
  private corpseOf = new Map<SoldierView, CorpseMesh>();
  /** By kind (Projectile.kind): arrow, javelin, the heavy bolt of a machine. */
  private readonly flyM: readonly [MissileMesh, MissileMesh, MissileMesh];
  private readonly stuckM: readonly [MissileMesh, MissileMesh, MissileMesh];
  private readonly stuckN: [number, number, number] = [0, 0, 0];
  /** Pitch of each man on the ground this frame, so a man trampled while down dies from where he lies. */
  private downPose = new Map<SoldierView, number>();
  /** Dust where riders hit (#95). */
  private readonly dust: Dust;
  /** Level of detail and shadows for the baked figures (#201); null while the box figures are in use. */
  private readonly view: CrowdView | null;
  private readonly shadows: Shadows | null;
  /** What the battle does to the ground and throws in the air (#207). */
  private readonly mire: Mire | null; private readonly pools: Pools | null; private readonly bits: Bits | null;
  /** The captain's arrow of the Whistling Bows (#359): made when they first take the field. */
  private whistle: Whistle | null = null;
  /** Counts frames, for whose turn it is. */ private turn = 0;
  private falls: Fall[] = []; private slot = new Map<SoldierView, readonly [LiveMesh, number]>(); private lastT = 0;

  /**
   * First person only (#227). lead: draw each man this many battle seconds from the last tick, 0 or a
   * little below, because at eye level the step from tick to tick shows in the men beside you. clear:
   * see CrowdView.clear.
   */
  lead = 0;
  set clear(m: number) { if (this.view) this.view.clear = m; }

  /** `baked`: the figures of these armies are loaded. If not, everybody is a box figure. `half`: half the width of the field. */
  constructor(private readonly kit: MeshKit, private readonly H: HeightFn, baked: boolean, half = 320) {
    // a phone gets fewer puffs at once; the cue is the same
    const phone = typeof matchMedia === 'function' && matchMedia('(orientation: landscape) and (max-height: 520px), (max-width: 600px)').matches;
    this.dust = new Dust(kit.scene, phone ? 120 : 240);
    this.view = baked ? new CrowdView(kit.scene, phone ? PHONE_LOD : DESKTOP_LOD) : null;
    this.shadows = this.view ? new Shadows(kit.scene, 4000) : null;
    this.mire = this.view ? new Mire(kit.scene, half) : null; this.pools = this.view ? new Pools(kit.scene, 1500) : null; this.bits = this.view ? new Bits(kit.scene, phone ? 260 : 600) : null;
    this.flyM = [this.missile(0.85, 0.035, 2500, [0.25, 0.18, 0.1]), this.javelin(600, 1.35), this.bolt(200, 1.45)];
    this.stuckM = [this.missile(0.80, 0.020, 1800, [0.25, 0.18, 0.1], 3), this.javelin(400, 1), this.bolt(400, 1)];
  }

  private missile(len: number, th: number, cap: number, col: Rgb, vane = 4): MissileMesh {
    const { box } = this.kit;
    const m = this.kit.merge([box(th, th, len, 0, 0, 0, col), box(th * vane, th * 0.6, len * 0.15, 0, 0, -len * 0.42, [0.85, 0.85, 0.8])]);
    m.material = this.kit.vmat;
    const buf = new Float32Array(cap * 16);
    m.thinInstanceSetBuffer('matrix', buf, 16, false); m.thinInstanceCount = 0; m.isVisible = false;
    return { mesh: m, buf, cap };
  }

  /** A javelin: a long wooden shaft, a leather grip and an iron leaf head. No feathers. `fat` thickens it so it reads in flight. */
  private javelin(cap: number, fat: number): MissileMesh {
    const { cyl } = this.kit, q = Math.PI / 2, iron: Rgb = [0.62, 0.64, 0.68], wood: Rgb = [0.52, 0.38, 0.22];
    const m = this.kit.merge([cyl(1.30, 0.024 * fat, 0.017 * fat, 0, 0, -0.15, wood, q, 0, 6), cyl(0.15, 0.034 * fat, 0.034 * fat, 0, 0, -0.10, [0.26, 0.16, 0.09], q, 0, 6),
      cyl(0.08, 0.030 * fat, 0.030 * fat, 0, 0, 0.52, iron, q, 0, 6), cyl(0.07, 0.072 * fat, 0.022 * fat, 0, 0, 0.59, iron, q, 0, 4), cyl(0.21, 0, 0.072 * fat, 0, 0, 0.73, iron, q, 0, 4)]);
    m.material = this.kit.vmat;
    const buf = new Float32Array(cap * 16);
    m.thinInstanceSetBuffer('matrix', buf, 16, false); m.thinInstanceCount = 0; m.isVisible = false;
    return { mesh: m, buf, cap };
  }

  /** The bolt of a machine: thick, dark, with a square iron head and red vanes. It stands out of the ground like a peg. */
  private bolt(cap: number, fat: number): MissileMesh {
    const { box, cyl } = this.kit, q = Math.PI / 2, iron: Rgb = [0.70, 0.72, 0.77], wood: Rgb = [0.30, 0.20, 0.13], red: Rgb = [0.78, 0.15, 0.17], w = 0.15 * fat;
    const m = this.kit.merge([cyl(0.84, 0.036 * fat, 0.030 * fat, 0, 0, -0.10, wood, q, 0, 6), cyl(0.10, 0.052 * fat, 0.040 * fat, 0, 0, 0.34, iron, q, 0, 6), cyl(0.24, 0, 0.074 * fat, 0, 0, 0.50, iron, q, 0, 4),
      box(w, 0.010, 0.22, 0, 0, -0.40, red), box(0.010, w * 0.62, 0.22, 0, w * 0.28, -0.40, red)]);
    m.material = this.kit.vmat;
    const buf = new Float32Array(cap * 16);
    m.thinInstanceSetBuffer('matrix', buf, 16, false); m.thinInstanceCount = 0; m.isVisible = false;
    return { mesh: m, buf, cap };
  }

  /** Throw away all soldier meshes and banners and build them for a new battle. */
  rebuild(S: BattleStateView, banners: Banners): void {
    for (const m of this.live) { m.crowd.dispose(); m.alt?.dispose(); }
    for (const c of this.corpses) c.crowd.dispose();
    banners.rebuild([]);
    this.live = []; this.corpses = []; this.dying = []; this.corpseOf = new Map(); this.downPose = new Map();
    this.dust.clear(); this.falls = []; this.slot = new Map(); this.lastT = S.t; this.mire?.clear(); this.pools?.clear(); this.bits?.clear();
    if (this.view) this.view.farther = S.soldiers.length > MANY;
    // one live and one corpse mesh per unit type on the field, in the order types first appear
    const types = [...new Map(S.soldiers.map(s => [s.u.T.key, s.u.T])).values()];
    for (const side of [0, 1] as const) for (const T of types) {
      const tk = T.key, list = S.soldiers.filter(s => s.side === side && s.u.T.key === tk);
      if (!list.length) continue;
      const n = list.length, view = this.view, kitted = list.some(s => kitCode(s.u.kit) > 0), { man, roof } = drawn(T, side, SIDE[side].faction);
      // separate geometry for corpses: thin-instance buffers live on the geometry
      const crowd = (dead: boolean): Crowd => {
        if (view) { const c = new TroopCrowd(view, man, n, dead, kitted, SIDE[side].dye); if (c.kit && !dead) list.forEach((s, i) => { c.kit![i] = kitCode(s.u.kit); }); return c; }
        const m = soldierMesh(this.kit, tk, T.cls, side); if (dead) m.material = this.kit.deadMat;
        return new BoxCrowd(m, n);
      };
      const corpse: CorpseMesh = { crowd: crowd(true), n: 0 };
      for (const s of list) this.corpseOf.set(s, corpse);
      const alt = !roof ? null : view ? new TroopCrowd(view, roof, n, false, kitted, SIDE[side].dye) : new BoxCrowd(buildSoldier(this.kit, 'heavyT', side), n);
      if (alt instanceof TroopCrowd && alt.kit) list.forEach((s, i) => { alt.kit![i] = kitCode(s.u.kit); });
      const lm: LiveMesh = {
        mover: view ? new Mover(n, !!troop(man).man.machine, troop(man).man.weapon === 'hornBow') : null,
        crowd: crowd(false), list, alt, usingAlt: new Uint8Array(n), zeroed: new Uint8Array(n),
        at: new Float64Array(n), downT: new Float32Array(n), downLast: new Float32Array(n), fall: new Int8Array(n), dustT: new Float32Array(n), loose: view ? troop(man).loose ?? 0 : 0, stray: new Float32Array(n).fill(1),
      };
      this.live.push(lm); list.forEach((s, i) => this.slot.set(s, [lm, i]));
      this.corpses.push(corpse);
    }
    banners.rebuild(S.units); this.whistle?.clear(); if (!this.whistle && types.some(T => T.mis?.riding)) this.whistle = new Whistle(this.kit.scene);
    for (let k = 0; k < KINDS; k++) { const sm = this.stuckM[k]!; this.stuckN[k] = 0; sm.mesh.thinInstanceCount = 0; sm.mesh.isVisible = false; }
  }

  /** Per frame: pose live soldiers, start new falls, animate falls, place missiles. Drains S.dead and S.newStuck. */
  frame(S: BattleStateView): void {
    const dt = Math.min(0.5, Math.max(0, S.t - this.lastT)); this.lastT = S.t;
    const H = this.H, t = S.t, dust = this.dust, downPose = this.downPose, shadows = this.shadows, view = this.view;
    const lead = this.lead, many = S.soldiers.length > MANY, turns = many && S.started && !!view, mid2 = view ? view.budget.mid ** 2 : 0, turn = this.turn++;
    view?.begin(); shadows?.begin();
    for (const L of this.live) {
      const list = L.list, lb = L.crowd.buf, ab = L.alt ? L.alt.buf : null;
      for (let i = 0; i < list.length; i++) {
        const s = list[i]!, o = i * 16;
        if (L.loose && s.alive) L.stray[i] = Math.max(0, Math.min(1, L.stray[i]! + (s.state === 'fight' || s.down > 0 ? -3 : 1) * dt));
        if (!s.alive) { if (!L.zeroed[i]) { lb.fill(0, o, o + 16); if (ab) ab.fill(0, o, o + 16); L.zeroed[i] = 1; } continue; }
        let own = dt;
        if (many) {
          if (turns) {
            const at = L.usingAlt[i] ? ab! : lb, y = at[o + 13]!, off = view!.off(s.x, y, s.z), seen = view!.sees(s.x, y, s.z);
            const waits = seen && off < mid2 ? t === L.at[i]! && !lead : (i + turn) % (seen && off < FAR_TURNS * FAR_TURNS ? 2 : 4) !== 0;
            if (waits) { if (seen) this.shade(L, i, s, shadowAt(off)); continue; }
          }
          own = Math.min(0.5, Math.max(0, t - L.at[i]!)); L.at[i] = t;
        }
        const y = H(s.x, s.z);
        if (view && view.sees(s.x, y, s.z)) this.shade(L, i, s, many ? shadowAt(view.off(s.x, y, s.z)) : 1); // nobody sees the shadow of a man out of view
        const dn = s.down > 0 ? s.down : 0;
        const useAlt = !!ab && s.u.form === 'testudo' && s.rank > 0 && s.state !== 'rout' && !dn;
        if (useAlt !== !!L.usingAlt[i]) { (useAlt ? lb : ab!).fill(0, o, o + 16); L.usingAlt[i] = useAlt ? 1 : 0; }
        const b = useAlt ? ab! : lb;
        if (L.mover) { this.pose(L, L.mover, i, s, (useAlt ? L.alt : L.crowd) as TroopCrowd, own, t, y); continue; }
        if (dn > 0) {
          // knocked down by a charging rider (#95): falls the way he was thrown, lies, gets up
          if (dn > L.downLast[i]! + 1e-3) {
            L.downT[i] = dn; L.fall[i] = fallSign(s.vx, s.vz, s.a);
            if (dn > L.downLast[i]! + 0.5) dust.puff(s.x, y, s.z, t, 3); // the moment he is hit
          }
          L.downLast[i] = dn;
          const k = downAmount(L.downT[i]!, dn), p = L.fall[i]! * LIE_PITCH * k;
          setYP(b, o, s.x, y + LIE_LIFT * k + thrownHeight(L.downT[i]! - dn), s.z, s.a, p);
          downPose.set(s, p);
          continue;
        }
        if (L.downLast[i]) { L.downLast[i] = 0; downPose.delete(s); }
        const sp = Math.hypot(s.vx, s.vz), mt = s.u.T.mounted;
        const bob = y + (sp > 0.4 ? Math.abs(Math.sin(t * (sp > 3.2 ? (mt ? 9 : 13) : 8) + s.phase)) * (mt ? 0.16 : 0.09) : 0);
        const l = s.lunge * (mt ? 0.5 : 0.32);
        if (mt && s.surge > 0) {
          // a rider driving into a formation (#95): leans into it, hooves throwing up dust behind
          if (t >= L.dustT[i]! || t < L.dustT[i]! - 1) {
            L.dustT[i] = t + 0.1;
            dust.puff(s.x - Math.sin(s.a) * 0.9, y, s.z - Math.cos(s.a) * 0.9, t, 2);
          }
          setYP(b, o, s.x + Math.sin(s.a) * l, bob, s.z + Math.cos(s.a) * l, s.a, 0.1);
        } else setY(b, o, s.x + Math.sin(s.a) * l, bob, s.z + Math.cos(s.a) * l, s.a);
      }
      L.crowd.frame(); L.alt?.frame();
    }
    // new dead
    for (const s of S.dead) {
      const dm = this.corpseOf.get(s);
      if (s.fled || !dm) continue;
      const idx = dm.n++;
      if (dm.crowd instanceof TroopCrowd) { this.fell(s, dm.crowd, idx, t); continue; }
      // a man trampled where he lay dies from his fallen pose, the way he fell
      const p0 = downPose.get(s) ?? 0; downPose.delete(s);
      const dir = p0 ? Math.sign(p0) : s.dieDir;
      this.dying.push({ dm, idx, t0: t, x: s.x, z: s.z, a: s.a, dir, mt: !!s.u.T.mounted, p0, y0: p0 ? LIE_LIFT * Math.abs(p0) / LIE_PITCH : 0 });
    }
    S.dead.length = 0;
    for (let i = this.dying.length - 1; i >= 0; i--) {
      const d = this.dying[i]!, p = Math.min(1, (t - d.t0) / 0.5), e = p * p;
      if (d.mt) setYR(d.dm.crowd.buf, d.idx * 16, d.x, H(d.x, d.z) + 0.3 * e, d.z, d.a, d.dir * Math.PI / 2 * e);
      else setYP(d.dm.crowd.buf, d.idx * 16, d.x, H(d.x, d.z) + d.y0 + (0.16 - d.y0) * e, d.z, d.a, d.p0 + (d.dir * Math.PI / 2 - d.p0) * e);
      if (p >= 1) this.dying.splice(i, 1);
    }
    for (let i = this.falls.length - 1; i >= 0; i--) {
      const f = this.falls[i]!, p = Math.min(1, f.from + (t - f.t0) / f.crowd.motion.time[f.act].s), at = f.crowd.motion.at[f.act]!, k = Math.max(0, (p - 0.3) / 0.6), o = f.idx * 4;
      setG(f.crowd.buf, f.idx * 16, f.x, H(f.x, f.z), f.z, f.a, f.gx, f.gz, Math.min(1, k));
      f.crowd.anim[o] = f.crowd.anim[o + 1] = at[0] + Math.min(at[1] - 1, Math.floor(p * at[1])); f.crowd.anim[o + 2] = f.crowd.anim[o + 3] = 1;
      if (p >= 1) this.falls.splice(i, 1);
    }
    for (const c of this.corpses) if (c.n) c.crowd.frame();
    shadows?.end(); this.mire?.frame(t); this.pools?.frame(H, t); this.bits?.frame(H, t);
    dust.frame(t);
    // missiles in flight
    const cnt = [0, 0, 0];
    for (const p of S.proj) {
      const kind = p.kind, m = this.flyM[kind]; if (cnt[kind]! >= m.cap) continue;
      const hv = Math.hypot(p.vx, p.vz), o = cnt[kind]!++ * 16;
      setYP(m.buf, o, p.x, p.y, p.z, Math.atan2(p.vx, p.vz), -Math.atan2(p.vy, hv));
      if (this.whistle?.hears(p)) for (let j = 0; j < 11; j++) m.buf[o + j]! *= 1.9; // a great arrow, with the bone behind its point
    }
    for (let k = 0; k < KINDS; k++) { const m = this.flyM[k]!.mesh, c = cnt[k]!; m.thinInstanceCount = c; m.isVisible = c > 0; if (c) m.thinInstanceBufferUpdated('matrix'); }
    this.whistle?.frame(S.proj, t);
    // missiles stuck in the ground: a ring buffer per kind, oldest overwritten first
    if (S.newStuck.length) {
      for (const a of S.newStuck) {
        const kind = a.kind, m = this.stuckM[kind], i = this.stuckN[kind] % m.cap; this.stuckN[kind]++;
        const L = [0.3, 0.5, 0.38][kind]!;
        setYP(m.buf, i * 16, a.x - Math.sin(a.yaw) * Math.cos(a.pitch) * L, a.y + Math.sin(a.pitch) * L, a.z - Math.cos(a.yaw) * Math.cos(a.pitch) * L, a.yaw, a.pitch);
      }
      S.newStuck.length = 0;
      for (let k = 0; k < KINDS; k++) { const sm = this.stuckM[k]!, n = Math.min(this.stuckN[k]!, sm.cap); sm.mesh.thinInstanceCount = n; sm.mesh.isVisible = n > 0; if (n) sm.mesh.thinInstanceBufferUpdated('matrix'); }
    }
  }

  /** His shadow, `k` times its size. */
  private shade(L: LiveMesh, i: number, s: SoldierView, k: number): void {
    if (k > 0) this.shadows!.add(this.H, s.x + s.vx * this.lead + strayed(L, i, 0), s.z + s.vz * this.lead + strayed(L, i, 1), (s.u.T.mounted ? 1.15 : 0.55) * k, L.mover ? L.mover.heading(i, s) : s.a, !!s.u.T.mounted);
  }

  /** One living man of the baked figures: where he stands, what his body does, what he does to the ground. */
  private pose(L: LiveMesh, m: Mover, i: number, s: SoldierView, crowd: TroopCrowd, dt: number, t: number, y: number): void {
    const H = this.H, mt = !!s.u.T.mounted, mire = this.mire!, churn = mire.at(s.x, s.z), sp = Math.hypot(s.vx, s.vz);
    const threw = m.frame(i, s, crowd, dt, churn, this.marks), dn = s.down > 0 ? s.down : 0, a = m.heading(i, s);
    if (threw) this.dust.puff(s.x, y, s.z, t, 3);
    if (dn) { if (threw) L.downT[i] = dn; setY(crowd.buf, i * 16, s.x, y + thrownHeight(L.downT[i]! - dn), s.z, s.a); return; }
    if (dt > 0) mire.tread(s.x, s.z, (sp * (mt ? 0.055 : 0.014) + (s.state === 'fight' ? (mt ? 0.03 : 0.016) : 0)) * dt);
    if (mt && sp > 4.5 && t >= L.dustT[i]!) { // hooves throw up clods, more once the turf is broken
      L.dustT[i] = t + (s.surge > 0 ? 0.12 : 0.30 + 0.3 * rand(i, 5));
      this.bits!.clods(s.x - Math.sin(a) * 0.8, y, s.z - Math.cos(a) * 0.8, a, t, s.surge > 0 ? 4 : churn > 0.2 ? 3 : 2);
      if (s.surge > 0) this.dust.puff(s.x - Math.sin(s.a) * 0.9, y, s.z - Math.cos(s.a) * 0.9, t, 2);
    } else if (t < L.dustT[i]! - 2) L.dustT[i] = 0;
    const x = s.x + s.vx * this.lead + strayed(L, i, 0), z = s.z + s.vz * this.lead + strayed(L, i, 1);
    setY(crowd.buf, i * 16, x, this.lead || L.loose ? H(x, z) : y, z, a + strayed(L, i, 2) * 0.35);
  }

  private readonly marks: Marks = {
    blow: (s, i) => { // the man he struck at raises his shield; now and then the blow draws blood
      const e = s.target, q = e && this.slot.get(e); if (!e || !q || !e.alive) return;
      const [L, j] = q; L.mover!.block(j, (L.crowd as TroopCrowd).motion);
      if (rand(i, Math.floor(this.lastT * 7)) < 0.22) { L.mover!.splash(j, 0.08); this.bits!.blood(e.x, this.H(e.x, e.z), e.u.T.mounted ? 1.7 : 1.2, e.z, s.a, this.lastT, 5); }
    },
  };

  /** A man of the baked figures has died: pick his fall, open the wound, and stain whoever stands over him. */
  private fell(s: SoldierView, crowd: TroopCrowd, idx: number, t: number): void {
    const H = this.H, q = this.slot.get(s), X = s.x + (q ? strayed(q[0], q[1], 0) : 0), Z = s.z + (q ? strayed(q[0], q[1], 1) : 0), h = H(X, Z), mt = !!s.u.T.mounted, m = q?.[0].mover, lying = m && q ? m.lying(q[1]) : 0, pick = rand(idx, 3), o = idx * 4;
    const act: Action = m && q && !lying && m.atMachine(q[1]) ? 'dieMachine' : mt ? (s.dieDir > 0 ? 'fallL' : 'fallR') : lying ? (lying > 0 ? 'dieFront' : 'dieBack') : s.dieDir > 0 ? (pick < 0.6 ? 'dieFront' : 'dieSide') : pick < 0.45 ? 'dieBack' : pick < 0.8 ? 'dieSpin' : 'dieSide';
    this.falls.push({ crowd, idx, t0: t, from: lying ? 0.85 : 0, act, x: X, z: Z, a: m && q ? m.heading(q[1], s) : s.a, gx: (H(X + 0.7, Z) - H(X - 0.7, Z)) / 1.4, gz: (H(X, Z + 0.7) - H(X, Z - 0.7)) / 1.4 });
    if (crowd.kit) crowd.kit[idx] = kitCode(s.u.kit); // he falls in what he wore
    crowd.dirt[o] = Math.min(1, (m && q ? m.mud[q[1]]! : 0.1) + 0.22); crowd.dirt[o + 1] = Math.min(1, (m && q ? m.blood[q[1]]! : 0) + 0.35); crowd.dirt[o + 2] = rand(idx, 11) * 9; crowd.dirt[o + 3] = 0.6 + 0.5 * rand(idx, 4);
    this.mire!.bleed(X, Z, mt ? 0.36 : 0.20); this.pools!.add(X - Math.sin(s.a) * (act === 'dieBack' ? 0.6 : 0) + Math.sin(s.a) * (act === 'dieFront' ? 0.6 : 0), Z - Math.cos(s.a) * (act === 'dieBack' ? 0.6 : 0) + Math.cos(s.a) * (act === 'dieFront' ? 0.6 : 0), t, mt ? 1.25 : 0.68);
    this.bits!.blood(X, h, mt ? 1.5 : 1.2, Z, s.a + (s.dieDir > 0 ? 0 : Math.PI), t, 12);
    for (const L of this.live) {
      if (!L.mover || L.list[0]!.side === s.side) continue;
      for (let j = 0; j < L.list.length; j++) { const e = L.list[j]!; if (e.alive && e.state === 'fight' && (e.x - s.x) ** 2 + (e.z - s.z) ** 2 < 4) L.mover.splash(j, 0.06 + 0.12 * rand(j, idx)); }
    }
  }
}

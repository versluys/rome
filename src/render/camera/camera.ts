// The battle camera: an orbit camera over the field with drag-to-pan that keeps the ground under
// the finger, rotate and tilt, zoom, pan inertia and smooth fly-to. It knows nothing about which
// gesture or key drives it; input profiles in src/render/input/ call these methods.
// In first person (#227) the camera stands inside a formation instead: everything that would pan the
// map turns the view, and anything that flies somewhere else swoops back out to the drone view first.
import type { Scene } from '@babylonjs/core/scene';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Camera } from '@babylonjs/core/Cameras/camera';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import '@babylonjs/core/Culling/ray';
import type { Side } from '../../shared/battle';
import type { UnitView } from '../sim-view';
import type { EyeLevel } from '../input/pick';
import { FirstPerson, type Pose } from './first-person';
import { dipFor, startView, type View } from './over-land';

type HeightFn = (x: number, z: number) => number;

/** Before a city's wall (#301): a little farther out and flatter, so that the gate shows on a phone too, under the bars at the top. */
const SIEGE = { x: 0, z: -84, alpha: -Math.PI / 2, beta: 1.17, radius: 130 };
/** Where the camera starts each battle: behind the player's army, side 0 in the south looking north and side 1 the other way. */
const homeOf = (me: Side, siege: boolean) => siege && !me ? SIEGE : ({ x: 0, z: me ? 95 : -95, alpha: me ? Math.PI / 2 : -Math.PI / 2, beta: 1.12, radius: 115 });

/** The drone camera: what it looks at, from how far, and from where. */
interface Orbit { x: number; z: number; r: number; alpha: number; beta: number }
/** Babylon's camera limits in the drone view, and near clip distances. */
const LIMITS = { rMin: 10, rMax: 520, bMin: 0.2, bMax: 1.45 }, NEAR = 0.4, NEAR_FP = 0.12;
/** In first person the camera orbits a point 1 m ahead of the eye, so every ray and projection still works. */
const ARM = 1;
/** Turning speed of the keys and the window edge in first person, radians a second. */
const TURN = 1.3;
/** The drone view after first person is at least this far out, however close it was before, metres. */
const EXIT_R = 45;

interface Flight { t: number; d: number; fx: number; fz: number; tx: number; tz: number; fr: number; tr: number; fa: number; ta: number; fb: number; tb: number }

function angD(a: number, b: number): number { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }

export class BattleCamera {
  readonly cam: ArcRotateCamera;
  /** `wide`: how much wider the field is than the ordinary one (#369). */
  private readonly flat: View;
  private home: View;
  /** Over real ground (#229): the units it starts from seeing. Null on the open field, where the camera is as it always was. */
  private land = false;
  /** How far the ground has tilted the view down from where the player left it, radians. */
  private dip = 0; private sinceStep = 0;
  private readonly panVel = { x: 0, y: 0 };
  private fly: Flight | null = null;
  private fp: FirstPerson | null = null;
  /** The drone distance and tilt to go back to after first person. */ private before: { r: number; beta: number };
  /** Where the drone view goes when first person ends. */ private after: Orbit | null = null;

  constructor(private readonly scene: Scene, private readonly canvas: HTMLCanvasElement, private readonly H: HeightFn, private readonly active: (u: UnitView) => boolean, me: Side = 0, siege = false, private readonly wide = 1) {
    const home = wide > 1 ? { ...homeOf(me, siege), radius: 115 * wide * 1.7 } : homeOf(me, siege), HOME = this.home = this.flat = home;
    this.before = { r: HOME.radius, beta: HOME.beta };
    const cam = new ArcRotateCamera('cam', HOME.alpha, HOME.beta, HOME.radius, new Vector3(0, H(HOME.x, HOME.z), HOME.z), scene);
    cam.lowerRadiusLimit = LIMITS.rMin; cam.upperRadiusLimit = LIMITS.rMax * wide; cam.lowerBetaLimit = LIMITS.bMin; cam.upperBetaLimit = LIMITS.bMax;
    cam.wheelDeltaPercentage = 0.012; cam.pinchDeltaPercentage = 0.004; cam.panningSensibility = 35;
    cam.angularSensibilityX = 1100; cam.angularSensibilityY = 1100; cam.inertia = 0.82; cam.panningInertia = 0.82;
    cam.mapPanning = true; cam.minZ = NEAR; cam.maxZ = 3000;
    // Babylon keeps only its mouse-wheel zoom; drag and keys are handled by the input profile.
    cam.inputs.removeByType('ArcRotateCameraKeyboardMoveInput');
    cam.inputs.removeByType('ArcRotateCameraPointersInput');
    cam.attachControl(canvas, true);
    this.cam = cam;
    this.fitFov();
  }

  /** Pixels a panel covers down the left side (#63): what the camera goes to comes to the middle of the rest, and it starts a little farther out. */
  aside = 0;
  private beside(x: number, z: number, radius: number, alpha: number): [number, number] {
    if (!this.aside) return [x, z];
    const c = this.cam, ref = c.fovMode === Camera.FOVMODE_HORIZONTAL_FIXED ? this.canvas.clientWidth : this.canvas.clientHeight, d = this.aside / 2 * 2 * radius * Math.tan(c.fov / 2) / (ref || 1);
    return [x + Math.sin(alpha) * d, z - Math.cos(alpha) * d];
  }
  /** How much farther out than the picture alone would ask for. */
  private get out(): number { return this.aside ? 1.28 : 1; }

  /** The ground has changed: real land with these units on it, or the open field. Then go to the start. */
  setLand(units: readonly { readonly mx: number; readonly mz: number }[] | null): void {
    this.land = !!units; this.dip = 0;
    const h = this.canvas.clientHeight || 1, low = h < 500;
    this.home = units ? startView(this.H, this.flat, units, { tan: Math.tan(this.cam.fov / 2), top: low ? 0.14 : 0.08, bottom: low ? 0.12 : 0.1 }) : this.flat;
    this.reset();
  }

  private get lowerR(): number { return this.cam.lowerRadiusLimit ?? 0; }
  private get upperR(): number { return this.cam.upperRadiusLimit ?? Infinity; }
  private get lowerB(): number { return this.cam.lowerBetaLimit ?? 0; }
  private get upperB(): number { return this.cam.upperBetaLimit ?? Math.PI; }

  /** Portrait screens fix the horizontal field of view, landscape the vertical one. */
  fitFov(): void {
    const c = this.cam, portrait = this.canvas.clientHeight > this.canvas.clientWidth;
    c.fovMode = portrait ? Camera.FOVMODE_HORIZONTAL_FIXED : Camera.FOVMODE_VERTICAL_FIXED; c.fov = portrait ? 1.25 : 0.85;
  }

  /** World metres per CSS pixel at the camera target. */
  private pxScale(): number {
    const c = this.cam, ref = c.fovMode === Camera.FOVMODE_HORIZONTAL_FIXED ? this.canvas.clientWidth : this.canvas.clientHeight;
    return 2 * c.radius * Math.tan(c.fov / 2) / ref;
  }

  /** Ground point (x, z) under a client pixel, on the plane at the target's height; null near the horizon. */
  private groundAt(cx: number, cy: number): [number, number] | null {
    const rc = this.canvas.getBoundingClientRect(), r = this.scene.createPickingRay(cx - rc.left, cy - rc.top, Matrix.Identity(), this.cam);
    if (r.direction.y > -0.02) return null;
    const t = (this.cam.target.y - r.origin.y) / r.direction.y;
    return t > 0 && t < 1500 ? [r.origin.x + r.direction.x * t, r.origin.z + r.direction.z * t] : null;
  }

  /** Corners of the visible ground, for the minimap's view outline. */
  footprint(): [number, number][] {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, fp = this.fp, pts: [number, number][] = [];
    // from the ground, a short wedge the way the viewer looks; the true view runs to the horizon
    const ty = fp ? this.H(fp.x, fp.z) : this.cam.target.y, far = fp ? 160 : 1200;
    for (const [sx, sy] of [[0, h * 0.08], [w, h * 0.08], [w, h], [0, h]] as const) {
      const r = this.scene.createPickingRay(sx, sy, Matrix.Identity(), this.cam);
      let t = r.direction.y < -0.002 ? (ty - r.origin.y) / r.direction.y : far; t = Math.min(t, far);
      pts.push([r.origin.x + r.direction.x * t, r.origin.z + r.direction.z * t]);
    }
    return pts;
  }

  /**
   * Pan by a screen drag of (dx, dy) CSS pixels. With the pointer position (cx, cy) the ground under
   * the pointer stays under it; without, the pan is scaled by zoom and tilt.
   */
  pan(dx: number, dy: number, cx?: number, cy?: number): void {
    const c = this.cam;
    if (this.fp) { this.fp.turn(-dx * this.radPerPx()); return; } // the scene stays under the finger
    if (cx !== undefined && cy !== undefined) {
      const a = this.groundAt(cx - dx, cy - dy), b = this.groundAt(cx, cy);
      if (a && b) {
        let mx = a[0] - b[0], mz = a[1] - b[1];
        const m = Math.hypot(mx, mz), cap = this.pxScale() * Math.hypot(dx, dy) * 2.2;
        if (m > cap) { mx *= cap / m; mz *= cap / m; }
        c.target.x += mx; c.target.z += mz; return;
      }
    }
    const sc = this.pxScale(), fx = -Math.cos(c.alpha), fz = -Math.sin(c.alpha), k = 1 / Math.max(0.45, Math.cos(c.beta));
    c.target.x += (-fz * dx + fx * dy * k) * sc; c.target.z += (fx * dx + fz * dy * k) * sc;
  }

  /** Rotate by a screen drag of (dx, dy) pixels: horizontal turns, vertical tilts. */
  rotate(dx: number, dy: number): void {
    const c = this.cam;
    if (this.fp) { const k = this.radPerPx(); this.fp.turn(-dx * k, dy * k); return; }
    this.dip = 0; // what he sees is what he turns
    c.alpha -= dx * 0.006; c.beta = Math.max(this.lowerB, Math.min(this.upperB, c.beta - dy * 0.005));
  }

  /**
   * Zoom by a factor (below 1 is closer) toward the client pixel (cx, cy): the ground under the
   * pointer stays under it, as far as the zoom limits allow. Used by the desktop wheel.
   */
  zoomAt(factor: number, cx: number, cy: number): void {
    if (this.fp) return;
    const c = this.cam, before = this.groundAt(cx, cy), r0 = c.radius;
    this.setRadius(r0 * factor);
    if (!before || c.radius === r0) return;
    c.getViewMatrix(true);
    const after = this.groundAt(cx, cy);
    if (!after) return;
    c.target.x += before[0] - after[0]; c.target.z += before[1] - after[1];
  }

  /** The camera's forward direction on the ground, as a unit vector (x, z). */
  forward(): [number, number] { const a = this.cam.alpha; return [-Math.cos(a), -Math.sin(a)]; }

  /** Client pixel of a world point, or null if it is behind the camera. */
  project(x: number, y: number, z: number): [number, number] | null {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, c = this.cam;
    const m = c.getViewMatrix().multiply(c.getProjectionMatrix());
    const p = Vector3.Project(new Vector3(x, y, z), Matrix.IdentityReadOnly, m, c.viewport.toGlobal(w, h));
    if (p.z < 0 || p.z > 1) return null;
    const rc = this.canvas.getBoundingClientRect();
    return [p.x + rc.left, p.y + rc.top];
  }

  /**
   * Babylon's own wheel zoom (toward the screen centre, with inertia) is what the touch profile
   * has always used with a mouse. The desktop profile turns it off and zooms toward the cursor.
   */
  setBuiltInWheel(on: boolean): void {
    const has = !!this.cam.inputs.attached['mousewheel'];
    if (on && !has) { this.cam.inputs.addMouseWheel(); this.cam.wheelDeltaPercentage = 0.012; }
    if (!on && has) this.cam.inputs.removeByType('ArcRotateCameraMouseWheelInput');
  }

  /** Turn about the target at a rate in radians per second, for dt seconds. */
  spin(rate: number, dt: number): void { if (this.fp) this.fp.turn(-dt * rate); else this.cam.alpha += dt * rate; }

  /** Camera distance from its target, metres. */
  get radius(): number { return this.cam.radius; }
  /** Zoomed in as far as the drone view goes. */
  get closest(): boolean { return !this.fp && this.cam.radius <= LIMITS.rMin * 1.02; }
  /** Set the camera distance, within the zoom limits. */
  setRadius(r: number): void { if (!this.fp) this.cam.radius = Math.max(this.lowerR, Math.min(this.upperR, r)); }

  /** Move the target along the view direction (f) and to the right (r), speed scaled by zoom. */
  strafe(f: number, r: number, dt: number): void {
    if (!f && !r) return;
    if (this.fp) { this.fp.turn(r * dt * TURN); return; }
    const c = this.cam, fx = -Math.cos(c.alpha), fz = -Math.sin(c.alpha), sp = dt * (30 + c.radius * 0.9);
    c.target.x += (fx * f + fz * r) * sp; c.target.z += (fz * f - fx * r) * sp;
  }

  /** Blend the pan velocity (pixels per second) toward a new drag sample. */
  trackPanVelocity(vx: number, vy: number): void { this.panVel.x = this.panVel.x * 0.6 + vx * 0.4; this.panVel.y = this.panVel.y * 0.6 + vy * 0.4; }
  /** Drop pan inertia. */
  stopInertia(): void { this.panVel.x = this.panVel.y = 0; }
  /** Drop pan inertia and any fly-to in progress. */
  stopMotion(): void { this.fly = null; this.stopInertia(); }

  /** Smoothly fly to a target point; distance, heading and tilt stay as they are unless given. */
  flyTo(x: number, z: number, r?: number, alpha?: number, beta?: number): void {
    const c = this.cam;
    if (this.fp) { this.leaveFirstPerson({ x, z, r: r ?? Math.max(EXIT_R, this.before.r), alpha: alpha ?? c.alpha, beta: beta ?? this.before.beta }); return; }
    [x, z] = this.beside(x, z, r ?? c.radius, alpha ?? c.alpha);
    this.fly = { t: 0, d: 0.7, fx: c.target.x, fz: c.target.z, tx: x, tz: z, fr: c.radius, tr: r === undefined ? c.radius : r,
      fa: c.alpha, ta: alpha === undefined ? c.alpha : c.alpha + angD(c.alpha, alpha), fb: c.beta + this.dip, tb: beta === undefined ? c.beta + this.dip : beta };
    this.stopInertia();
  }

  /** Fly to frame the given units, looking from behind the first one. */
  focusUnits(units: readonly UnitView[]): void {
    const us = units.filter(u => this.active(u) && u.n > 0); if (!us.length) return;
    let x = 0, z = 0; for (const u of us) { x += u.mx; z += u.mz; } x /= us.length; z /= us.length;
    let spread = 0; for (const u of us) spread = Math.max(spread, Math.hypot(u.mx - x, u.mz - z));
    const a = us[0]!.a;
    this.flyTo(x, z, Math.max(38, Math.min(260, spread * 2.2 + 38)), Math.atan2(-Math.cos(a), -Math.sin(a)), 1.1);
  }

  /** The start-of-battle view from farther out, for setting up the whole army (#124). */
  overview(): void { const h = this.home; this.flyTo(h.x, h.z, h.radius * 1.4 * (this.aside ? 1.05 : 1), h.alpha, h.beta); }

  /** What works out a view from high up needs: how it looks from the start, the picture, and how far out it may go (#369). */
  get frame(): { readonly alpha: number; readonly w: number; readonly h: number; readonly tan: number; readonly most: number } {
    const w = this.canvas.clientWidth || 1, h = this.canvas.clientHeight || 1, across = this.cam.fovMode === Camera.FOVMODE_HORIZONTAL_FIXED;
    return { alpha: this.home.alpha, w, h, tan: Math.tan(this.cam.fov / 2) * (across ? h / w : 1), most: LIMITS.rMax * this.wide };
  }
  /** To such a view. `fly`: go there, and not at once. */
  high(v: View, fly: boolean): void {
    if (fly) { this.flyTo(v.x, v.z, v.radius, v.alpha, v.beta); return; }
    this.reset(); const c = this.cam; c.target.set(v.x, this.H(v.x, v.z) + 1, v.z); c.beta = v.beta; c.radius = v.radius;
  }

  /** Back to the start-of-battle view. */
  reset(): void {
    const c = this.cam, HOME = this.home, radius = HOME.radius * this.out, [x, z] = this.beside(HOME.x, HOME.z, radius, HOME.alpha);
    this.endFirstPerson(); this.dip = 0;
    c.target.set(x, this.H(x, z), z); c.alpha = HOME.alpha; c.beta = HOME.beta; c.radius = radius;
  }

  /** Per frame: pan inertia (only while no pointer is down), then any fly-to in progress. */
  step(dt: number, pointersDown: boolean): void {
    const c = this.cam, v = this.panVel;
    this.sinceStep = dt;
    if (this.dip) c.beta = Math.min(this.upperB, c.beta + this.dip); // back to where the player left it, before anything moves
    if (!pointersDown && (Math.abs(v.x) > 5 || Math.abs(v.y) > 5)) { this.pan(v.x * dt * 0.7, v.y * dt * 0.7); const k = Math.exp(-dt * 6); v.x *= k; v.y *= k; }
    if (this.fp) { this.stand(this.fp, dt); return; }
    const f = this.fly;
    if (f) {
      f.t += dt; const p = Math.min(1, f.t / f.d), e = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
      c.target.x = f.fx + (f.tx - f.fx) * e; c.target.z = f.fz + (f.tz - f.fz) * e;
      c.radius = f.fr + (f.tr - f.fr) * e; c.alpha = f.fa + (f.ta - f.fa) * e; c.beta = f.fb + (f.tb - f.fb) * e;
      if (p >= 1) this.fly = null;
    }
  }

  // ---------- first person (#227) ----------

  /** The unit the player is standing in, or null in the drone view (and on the way back to it). */
  get riding(): UnitView | null { return this.fp && !this.fp.leaving ? this.fp.unit : null; }
  /** In first person, or swooping out of it. */
  get eye(): FirstPerson | null { return this.fp; }
  /** What pickAt needs in first person, or null in the drone view. */
  get eyeLevel(): EyeLevel | null { const unit = this.riding; return unit && { unit, H: this.H }; }

  /** Swoop down into a unit. */
  enterFirstPerson(u: UnitView): void {
    const c = this.cam, from = this.poseNow();
    if (!this.fp) this.before = { r: c.radius, beta: c.beta };
    this.stopMotion(); this.after = null;
    this.fp = new FirstPerson(u, from, this.H);
    c.lowerRadiusLimit = c.upperRadiusLimit = ARM; c.lowerBetaLimit = 0.05; c.upperBetaLimit = Math.PI - 0.05; c.minZ = NEAR_FP;
    c.inertialRadiusOffset = c.inertialAlphaOffset = c.inertialBetaOffset = 0;
  }

  /** Swoop back out: over the unit, looking the same way, as far out as before. Or to the given view. */
  leaveFirstPerson(to?: Orbit): void {
    const fp = this.fp; if (!fp || fp.leaving) return;
    const o = this.after = to ?? { x: fp.x, z: fp.z, r: Math.max(EXIT_R, this.before.r), alpha: -Math.PI / 2 - fp.yaw, beta: Math.min(1.25, this.before.beta) };
    this.stopInertia();
    const y = this.H(o.x, o.z) + 1, sb = Math.sin(o.beta);
    fp.leave({ x: o.x + o.r * Math.cos(o.alpha) * sb, y: y + o.r * Math.cos(o.beta), z: o.z + o.r * Math.sin(o.alpha) * sb, yaw: -Math.PI / 2 - o.alpha, pitch: o.beta - Math.PI / 2 }, this.poseNow());
  }

  /** Back to the drone camera at once. */
  private endFirstPerson(): void {
    if (!this.fp) return;
    const c = this.cam, o = this.after;
    this.fp = this.after = null;
    c.lowerRadiusLimit = LIMITS.rMin; c.upperRadiusLimit = LIMITS.rMax * this.wide; c.lowerBetaLimit = LIMITS.bMin; c.upperBetaLimit = LIMITS.bMax; c.minZ = NEAR;
    if (o) { c.target.x = o.x; c.target.z = o.z; c.radius = o.r; c.alpha = o.alpha; c.beta = o.beta; }
  }

  /** The sim has moved on by dt seconds: carry the viewer with his formation. */
  advance(dt: number): void { if (dt > 0) this.fp?.advance(dt); }

  /** Battle seconds from the last sim tick to the moment being drawn, set before step(): 0, or a little below while a battle runs. */
  lead = 0;

  private stand(fp: FirstPerson, dt: number): void {
    const p = fp.pose(dt, this.lead), c = this.cam, cp = Math.cos(p.pitch);
    if (fp.done) { this.endFirstPerson(); return; }
    c.target.set(p.x + Math.sin(p.yaw) * cp * ARM, p.y + Math.sin(p.pitch) * ARM, p.z + Math.cos(p.yaw) * cp * ARM);
    c.radius = ARM; c.alpha = -Math.PI / 2 - p.yaw; c.beta = Math.PI / 2 + p.pitch;
  }

  /** Where the eye is and looks now, in either view. */
  private poseNow(): Pose {
    const c = this.cam, sb = Math.sin(c.beta);
    return { x: c.target.x + c.radius * Math.cos(c.alpha) * sb, y: c.target.y + c.radius * Math.cos(c.beta), z: c.target.z + c.radius * Math.sin(c.alpha) * sb, yaw: -Math.PI / 2 - c.alpha, pitch: c.beta - Math.PI / 2 };
  }

  /** Radians the view turns per CSS pixel, so the scene stays under the finger. */
  private radPerPx(): number {
    const c = this.cam; return c.fov / (c.fovMode === Camera.FOVMODE_HORIZONTAL_FIXED ? this.canvas.clientWidth : this.canvas.clientHeight);
  }

  /** Keep the target on the field and on the ground. Runs after input and step. */
  clampTarget(): void {
    const c = this.cam;
    if (this.fp) { this.dip = 0; return; }
    if (this.land) { this.overLand(); return; }
    const lim = 600 * this.wide;
    c.target.x = Math.max(-lim, Math.min(lim, c.target.x)); c.target.z = Math.max(-lim, Math.min(lim, c.target.z));
    c.target.y = this.H(c.target.x, c.target.z) + 1;
  }
  /** Keep the target on the land and the eye above it, and look over a hill that stands in the way. */
  private overLand(): void {
    const c = this.cam, lim = 430, H = this.H;
    c.target.x = Math.max(-lim, Math.min(lim, c.target.x)); c.target.z = Math.max(-lim, Math.min(lim, c.target.z));
    c.target.y = H(c.target.x, c.target.z) + 1;
    const need = dipFor(H, { x: c.target.x, z: c.target.z, alpha: c.alpha, beta: c.beta, radius: c.radius }), k = 1 - Math.exp(-this.sinceStep * (need > this.dip ? 14 : 4));
    this.dip += (need - this.dip) * k;
    if (Math.abs(need - this.dip) < 0.002) this.dip = need;
    // never under the ground, whatever the easing says
    const under = (d: number): boolean => { const b = c.beta - d, s = Math.sin(b) * c.radius; return c.target.y + c.radius * Math.cos(b) < H(c.target.x + s * Math.cos(c.alpha), c.target.z + s * Math.sin(c.alpha)) + 2; };
    if (this.dip < need && under(this.dip)) this.dip = need;
    c.beta -= this.dip;
  }
}

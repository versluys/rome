// The battle camera: an orbit camera over the field with drag-to-pan that keeps the ground under
// the finger, rotate and tilt, zoom, pan inertia and smooth fly-to. It knows nothing about which
// gesture or key drives it; input profiles in src/render/input/ call these methods.
import type { Scene } from '@babylonjs/core/scene';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Camera } from '@babylonjs/core/Cameras/camera';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import '@babylonjs/core/Culling/ray';
import type { UnitView } from '../sim-view';

type HeightFn = (x: number, z: number) => number;

/** Where the camera starts each battle: behind the player's army, looking north. */
const HOME = { x: 0, z: -95, alpha: -Math.PI / 2, beta: 1.12, radius: 115 };

interface Flight { t: number; d: number; fx: number; fz: number; tx: number; tz: number; fr: number; tr: number; fa: number; ta: number; fb: number; tb: number }

function angD(a: number, b: number): number { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }

export class BattleCamera {
  readonly cam: ArcRotateCamera;
  private readonly panVel = { x: 0, y: 0 };
  private fly: Flight | null = null;

  constructor(private readonly scene: Scene, private readonly canvas: HTMLCanvasElement, private readonly H: HeightFn, private readonly active: (u: UnitView) => boolean) {
    const cam = new ArcRotateCamera('cam', HOME.alpha, HOME.beta, HOME.radius, new Vector3(0, H(HOME.x, HOME.z), HOME.z), scene);
    cam.lowerRadiusLimit = 10; cam.upperRadiusLimit = 520; cam.lowerBetaLimit = 0.2; cam.upperBetaLimit = 1.45;
    cam.wheelDeltaPercentage = 0.012; cam.pinchDeltaPercentage = 0.004; cam.panningSensibility = 35;
    cam.angularSensibilityX = 1100; cam.angularSensibilityY = 1100; cam.inertia = 0.82; cam.panningInertia = 0.82;
    cam.mapPanning = true; cam.minZ = 0.4; cam.maxZ = 3000;
    // Babylon keeps only its mouse-wheel zoom; drag and keys are handled by the input profile.
    cam.inputs.removeByType('ArcRotateCameraKeyboardMoveInput');
    cam.inputs.removeByType('ArcRotateCameraPointersInput');
    cam.attachControl(canvas, true);
    this.cam = cam;
    this.fitFov();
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
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, ty = this.cam.target.y, pts: [number, number][] = [];
    for (const [sx, sy] of [[0, h * 0.08], [w, h * 0.08], [w, h], [0, h]] as const) {
      const r = this.scene.createPickingRay(sx, sy, Matrix.Identity(), this.cam);
      let t = r.direction.y < -0.002 ? (ty - r.origin.y) / r.direction.y : 1200; t = Math.min(t, 1200);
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
    c.alpha -= dx * 0.006; c.beta = Math.max(this.lowerB, Math.min(this.upperB, c.beta - dy * 0.005));
  }

  /**
   * Zoom by a factor (below 1 is closer) toward the client pixel (cx, cy): the ground under the
   * pointer stays under it, as far as the zoom limits allow. Used by the desktop wheel.
   */
  zoomAt(factor: number, cx: number, cy: number): void {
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
  spin(rate: number, dt: number): void { this.cam.alpha += dt * rate; }

  /** Camera distance from its target, metres. */
  get radius(): number { return this.cam.radius; }
  /** Set the camera distance, within the zoom limits. */
  setRadius(r: number): void { this.cam.radius = Math.max(this.lowerR, Math.min(this.upperR, r)); }

  /** Move the target along the view direction (f) and to the right (r), speed scaled by zoom. */
  strafe(f: number, r: number, dt: number): void {
    if (!f && !r) return;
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
    this.fly = { t: 0, d: 0.7, fx: c.target.x, fz: c.target.z, tx: x, tz: z, fr: c.radius, tr: r === undefined ? c.radius : r,
      fa: c.alpha, ta: alpha === undefined ? c.alpha : c.alpha + angD(c.alpha, alpha), fb: c.beta, tb: beta === undefined ? c.beta : beta };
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

  /** Back to the start-of-battle view. */
  reset(): void {
    const c = this.cam;
    c.target.set(HOME.x, this.H(HOME.x, HOME.z), HOME.z); c.alpha = HOME.alpha; c.beta = HOME.beta; c.radius = HOME.radius;
  }

  /** Per frame: pan inertia (only while no pointer is down), then any fly-to in progress. */
  step(dt: number, pointersDown: boolean): void {
    const c = this.cam, v = this.panVel;
    if (!pointersDown && (Math.abs(v.x) > 5 || Math.abs(v.y) > 5)) { this.pan(v.x * dt * 0.7, v.y * dt * 0.7); const k = Math.exp(-dt * 6); v.x *= k; v.y *= k; }
    const f = this.fly;
    if (f) {
      f.t += dt; const p = Math.min(1, f.t / f.d), e = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
      c.target.x = f.fx + (f.tx - f.fx) * e; c.target.z = f.fz + (f.tz - f.fz) * e;
      c.radius = f.fr + (f.tr - f.fr) * e; c.alpha = f.fa + (f.ta - f.fa) * e; c.beta = f.fb + (f.tb - f.fb) * e;
      if (p >= 1) this.fly = null;
    }
  }

  /** Keep the target on the field and on the ground. Runs after input and step. */
  clampTarget(): void {
    const c = this.cam;
    c.target.x = Math.max(-600, Math.min(600, c.target.x)); c.target.z = Math.max(-600, Math.min(600, c.target.z));
    c.target.y = this.H(c.target.x, c.target.z) + 1;
  }
}

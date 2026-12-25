// The campaign map camera: a three-quarter view looking north. It never turns; it slides over the
// map (pan) and moves along its view line (zoom), and the tilt steepens toward the horizon as it
// zooms in (TILT_FAR_DEG to TILT_NEAR_DEG). World units are kilometres,
// x east and z north, ground at y = 0.
import type { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

/**
 * Camera angle from straight down, in degrees, set by zoom (Eric, Dec 21). Zoomed all the way out it
 * is TILT_FAR_DEG. Zooming in it stays near that for most of the way, then sweeps up to
 * TILT_NEAR_DEG by the time about TILT_NEAR_HEXES hexes fill the window from top to bottom, and
 * stays there closer in. These are the places to change it.
 */
export const TILT_FAR_DEG = 55;
export const TILT_NEAR_DEG = 65;
/** Hexes from the top to the bottom of the window (counted at the middle of the screen) where the tilt reaches TILT_NEAR_DEG. */
export const TILT_NEAR_HEXES = 15;
/**
 * Shape of the sweep: tilt = far + (near - far) * s^TILT_EASE, where s runs 0 to 1 in log distance
 * from the whole-map view to the TILT_NEAR_HEXES view. Above 1 holds the far tilt longer: at 2.5,
 * halfway through the zoom the tilt is still under 57 degrees.
 */
export const TILT_EASE = 2.5;
/** How far ground outside the window can lie and still show, km: tall peaks seen at a low angle. */
const RISE_KM = 30;
/** Range accepted from `?tilt=`. */
const TILT_MIN = 20, TILT_MAX = 80;

/** A fixed tilt from `?tilt=<degrees>` (for comparison; turns the zoom sweep off), or null. */
export function tiltFromUrl(search: string): number | null {
  const raw = new URLSearchParams(search).get('tilt');
  const t = raw === null || raw.trim() === '' ? NaN : Number(raw);
  return Number.isFinite(t) ? Math.min(TILT_MAX, Math.max(TILT_MIN, t)) : null;
}

/**
 * Tilt in degrees at camera distance `dist`, for a sweep from `farDist` (whole map, TILT_FAR_DEG)
 * to `nearDist` (TILT_NEAR_DEG). Pure, so it is unit tested.
 */
export function tiltForDistance(dist: number, farDist: number, nearDist: number): number {
  if (!(farDist > nearDist)) return TILT_NEAR_DEG;
  const s = Math.min(1, Math.max(0, Math.log(farDist / dist) / Math.log(farDist / nearDist)));
  return TILT_FAR_DEG + (TILT_NEAR_DEG - TILT_FAR_DEG) * s ** TILT_EASE;
}

/** Drawn ground height at world x, z, for picking on the relief. */
export interface Terrain { yAt(x: number, z: number): number; minY: number; maxY: number }

export interface Rect { minX: number; maxX: number; minZ: number; maxZ: number }

export class MapCamera {
  readonly cam: FreeCamera;
  /** The ground point the camera looks at. */
  tx = 0; tz = 0;
  /** Distance from the camera to that point, km. */
  dist = 2000;
  minDist = 100; maxDist = 4000;
  private bounds: Rect = { minX: -1, maxX: 1, minZ: -1, maxZ: 1 };
  /** Fixed tilt in radians from `?tilt=`, or null for the zoom sweep. */
  private readonly fixedTilt: number | null;
  /** Distance where the sweep reaches TILT_NEAR_DEG (set from the hex size in setLimits). */
  private nearDist = 0;
  /** True while fitView searches: the whole-map view is always framed at TILT_FAR_DEG. */
  private fitting = false;
  /** Screen space (CSS px) the whole-map view keeps clear at the top and bottom, for the page's bars. */
  insets = { top: 0, bottom: 0 };
  /** A film may come nearer than the player can: this near, km. */
  nearest: number | null = null;
  /** The tilt at a distance, radians. */
  tiltAt(dist: number): number { return this.fixedTilt ?? (tiltForDistance(dist, this.maxDist, this.nearDist) * Math.PI) / 180; }
  /** Called after every move, so the view can redraw only when something changed. */
  onChange: () => void = () => {};

  constructor(private readonly scene: Scene, private readonly canvas: HTMLCanvasElement, fixedTiltDeg: number | null = null) {
    this.fixedTilt = fixedTiltDeg === null ? null : (fixedTiltDeg * Math.PI) / 180;
    this.cam = new FreeCamera('mapCam', new Vector3(0, 1000, -1000), scene);
    this.cam.fov = 0.75;
    this.cam.inputs.clear();
    scene.activeCamera = this.cam;
  }

  /** Pan limits (the grid's extent) and zoom limits (whole map out, about five hexes across in). */
  setLimits(bounds: Rect, hexSpacingKm: number): void {
    this.bounds = bounds;
    const t = Math.tan(this.cam.fov / 2);
    const aspect = this.wide / Math.max(1, this.high);
    this.minDist = (5 * hexSpacingKm) / (2 * t * aspect);
    // At the middle of the screen a row of hexes (one spacing north to south on the ground) shows
    // foreshortened by cos(tilt), and the window spans 2 * dist * tan(fov / 2) there.
    this.nearDist = (TILT_NEAR_HEXES * hexSpacingKm * Math.cos((TILT_NEAR_DEG * Math.PI) / 180)) / (2 * t);
    this.maxDist = Infinity;
    const f = this.fitView();
    this.maxDist = Math.max(this.minDist, f.dist * 1.08);
    this.apply();
  }

  /** Current tilt in degrees (for the QA scripts and the tests). */
  get tiltDeg(): number { return (this.tiltRad() * 180) / Math.PI; }

  private tiltRad(): number {
    if (this.fixedTilt !== null) return this.fixedTilt;
    if (this.fitting || !Number.isFinite(this.maxDist)) return (TILT_FAR_DEG * Math.PI) / 180;
    return (tiltForDistance(this.dist, this.maxDist, this.nearDist) * Math.PI) / 180;
  }

  /** Whole map in view. */
  fit(): void {
    const f = this.fitView();
    this.tx = f.tx; this.tz = f.tz; this.dist = f.dist;
    this.apply();
  }

  /**
   * The closest view that shows the whole pan area. The tilted view draws the near (south) edge
   * larger than the far (north) edge, so this searches numerically: for each distance, slide the
   * target north or south until both edges sit the same distance from the screen edges.
   */
  private fitView(): { tx: number; tz: number; dist: number } {
    const b = this.bounds, tx = (b.minX + b.maxX) / 2;
    const corners = [[b.minX, b.minZ], [b.maxX, b.minZ], [b.minX, b.maxZ], [b.maxX, b.maxZ]] as const;
    const save = { tx: this.tx, tz: this.tz, dist: this.dist, max: this.maxDist };
    this.maxDist = Infinity;
    this.fitting = true;
    const screen = (dist: number, tz: number) => {
      this.tx = tx; this.tz = tz; this.dist = dist;
      this.place();
      const vp = this.cam.getViewMatrix(true).multiply(this.cam.getProjectionMatrix(true));
      let left = Infinity, right = -Infinity, top = -Infinity, bottom = Infinity;
      for (const [x, z] of corners) {
        const p = Vector3.TransformCoordinates(new Vector3(x, 0, z), vp);
        left = Math.min(left, p.x); right = Math.max(right, p.x); top = Math.max(top, p.y); bottom = Math.min(bottom, p.y);
      }
      return { left, right, top, bottom };
    };
    const h = Math.max(1, this.high);
    const topLim = 1 - (2 * this.insets.top) / h, botLim = -1 + (2 * this.insets.bottom) / h;
    const centreTz = (dist: number) => {
      let lo = b.minZ - (b.maxZ - b.minZ), hi = b.maxZ + (b.maxZ - b.minZ);
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2, s = screen(dist, mid);
        // Moving the target north moves the map down the screen.
        if (s.top - topLim + s.bottom - botLim > 0) lo = mid; else hi = mid;
      }
      return (lo + hi) / 2;
    };
    // Clip-space limits that keep the map clear of the top bar and a small margin elsewhere.
    const fits = (dist: number) => { const s = screen(dist, centreTz(dist)); return s.left > -0.98 && s.right < 0.98 && s.top < topLim && s.bottom > botLim; };
    let lo = 1, hi = 50000;
    for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
    const out = { tx, tz: centreTz(hi), dist: hi };
    this.tx = save.tx; this.tz = save.tz; this.dist = save.dist; this.maxDist = save.max;
    this.fitting = false;
    return out;
  }

  /** Position the camera for the current target and distance, without limits or callbacks. */
  private place(): void {
    const c = this.cam, tilt = this.tiltRad();
    c.position.set(this.tx, this.dist * Math.cos(tilt), this.tz - this.dist * Math.sin(tilt));
    c.setTarget(new Vector3(this.tx, 0, this.tz));
    // Near plane scales with distance so depth stays precise for lines lying just above the ground.
    c.minZ = this.dist * 0.15; c.maxZ = this.dist * 8;
  }

  apply(): void {
    const b = this.bounds;
    this.dist = Math.min(this.maxDist, Math.max(Math.min(this.minDist, this.nearest ?? Infinity), this.dist));
    this.tx = Math.min(b.maxX, Math.max(b.minX, this.tx));
    this.tz = Math.min(b.maxZ, Math.max(b.minZ, this.tz));
    this.place();
    this.onChange();
  }

  /** The ground point under a screen position (CSS pixels from the canvas's top left), or null above the horizon. */
  groundAt(px: number, py: number): Vector3 | null {
    const w = this.wide, h = this.high;
    const nx = (2 * px) / w - 1, ny = 1 - (2 * py) / h;
    const inv = this.cam.getViewMatrix(true).multiply(this.cam.getProjectionMatrix(true));
    inv.invert();
    // Two points on the pick ray: any two depths inside the frustum work for either depth convention.
    const a = Vector3.TransformCoordinates(new Vector3(nx, ny, 0.1), inv);
    const b = Vector3.TransformCoordinates(new Vector3(nx, ny, 0.9), inv);
    const dy = b.y - a.y;
    if (Math.abs(dy) < 1e-9) return null;
    const s = -a.y / dy;
    if (s < 0) return null;
    return new Vector3(a.x + (b.x - a.x) * s, 0, a.z + (b.z - a.z) * s);
  }

  /**
   * A test for whether a circle on the ground (world km) can be in the window. It works on the ground,
   * not the screen: close in, a tile under the bottom edge has its centre far below the screen. The
   * near edge is let out by `RISE_KM`, because high ground in front of the view still rises into it.
   */
  footprint(): (x: number, z: number, r: number) => boolean {
    const w = this.wide, h = this.high;
    const sw = this.groundAt(0, h), se = this.groundAt(w, h);
    if (!sw || !se) return () => true;
    // The side edges run out from the point on the ground below the camera's eye line; a second pair of
    // points partway up the window fixes their slope even when the top edge is above the horizon.
    let mw: Vector3 | null = null, me: Vector3 | null = null;
    for (const f of [0, 0.25, 0.5, 0.75]) { mw = this.groundAt(0, h * f); me = this.groundAt(w, h * f); if (mw && me) break; }
    if (!mw || !me || mw.z - sw.z < 1e-6) return () => true;
    const top = this.groundAt(0, 0), farZ = top ? top.z : Infinity;
    const left = (mw.x - sw.x) / (mw.z - sw.z), right = (me.x - se.x) / (me.z - se.z);
    const lk = Math.hypot(1, left), rk = Math.hypot(1, right);
    return (x, z, r) => {
      if (z < sw.z - r - RISE_KM || z > farZ + r) return false;
      const d = z - sw.z;
      return (sw.x + left * d - x) / lk < r + RISE_KM / 2 && (x - se.x - right * d) / rk < r + RISE_KM / 2;
    };
  }

  /**
   * The point on the relief under a screen position: march along the pick ray between the highest
   * and lowest ground, then refine by bisection. Used for hover and tap; panning stays on the flat
   * plane (groundAt) so a drag across a mountain does not jump.
   */
  pickAt(px: number, py: number, t: Terrain): Vector3 | null {
    const w = this.wide, h = this.high;
    const nx = (2 * px) / w - 1, ny = 1 - (2 * py) / h;
    const inv = this.cam.getViewMatrix(true).multiply(this.cam.getProjectionMatrix(true));
    inv.invert();
    const a = Vector3.TransformCoordinates(new Vector3(nx, ny, 0.1), inv);
    const b = Vector3.TransformCoordinates(new Vector3(nx, ny, 0.9), inv);
    const dy = b.y - a.y;
    if (dy > -1e-9) return null; // ray does not descend
    const atY = (y: number) => (y - a.y) / dy;
    const s0 = Math.max(0, atY(t.maxY + 0.01)), s1 = atY(t.minY - 0.01);
    const point = (s: number) => new Vector3(a.x + (b.x - a.x) * s, a.y + dy * s, a.z + (b.z - a.z) * s);
    const above = (s: number) => { const p = point(s); return p.y > t.yAt(p.x, p.z); };
    const steps = 96;
    let lo = s0, hi = s1;
    for (let i = 1; i <= steps; i++) {
      const s = s0 + ((s1 - s0) * i) / steps;
      if (!above(s)) { hi = s; lo = s0 + ((s1 - s0) * (i - 1)) / steps; break; }
    }
    for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (above(m)) lo = m; else hi = m; }
    return point(hi);
  }

  /**
   * Reads the size of the canvas, once at the start of a frame and when the window changes. Asking the page for it at
   * every name on the map made the browser lay the page out again each time: 4 to 7 ms a frame on a slow phone.
   */
  measure(): void { this.size = { w: this.canvas.clientWidth, h: this.canvas.clientHeight }; }
  private size: { w: number; h: number } | null = null;
  private get wide(): number { return this.size?.w ?? this.canvas.clientWidth; }
  private get high(): number { return this.size?.h ?? this.canvas.clientHeight; }

  /** CSS pixel position of a world point, or null when it is behind the camera. */
  toScreen(x: number, y: number, z: number): { x: number; y: number } | null {
    const vp = this.cam.getViewMatrix().multiply(this.cam.getProjectionMatrix());
    const v = Vector3.TransformCoordinates(new Vector3(x, y, z), vp);
    const view = Vector3.TransformCoordinates(new Vector3(x, y, z), this.cam.getViewMatrix());
    if (view.z <= 0) return null;
    return { x: ((v.x + 1) / 2) * this.wide, y: ((1 - v.y) / 2) * this.high };
  }

  /** The same into `out`, with nothing made anew, for what is asked many times a frame. False when it is behind the camera. */
  project(x: number, y: number, z: number, out: { x: number; y: number }): boolean {
    const v = this.cam.getViewMatrix().m, p = this.cam.getProjectionMatrix().m;
    const a = x * v[0]! + y * v[4]! + z * v[8]! + v[12]!, b = x * v[1]! + y * v[5]! + z * v[9]! + v[13]!, c = x * v[2]! + y * v[6]! + z * v[10]! + v[14]!;
    if (c <= 0) return false;
    const w = a * p[3]! + b * p[7]! + c * p[11]! + p[15]!;
    out.x = (((a * p[0]! + b * p[4]! + c * p[8]! + p[12]!) / w + 1) / 2) * this.wide; out.y = ((1 - (a * p[1]! + b * p[5]! + c * p[9]! + p[13]!) / w) / 2) * this.high;
    return true;
  }

  panBy(dx: number, dz: number): void { this.tx += dx; this.tz += dz; this.apply(); }

  /** Zoom by a factor (below 1 moves in), keeping the ground point under px, py where it is. */
  zoomAt(factor: number, px: number, py: number): void {
    const before = this.groundAt(px, py);
    this.dist *= factor;
    this.apply();
    const after = this.groundAt(px, py);
    if (before && after) this.panBy(before.x - after.x, before.z - after.z);
  }
}

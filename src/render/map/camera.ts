// The campaign map camera: a fixed three-quarter view looking north. It never rotates; it only
// slides over the map (pan) and moves along its view line (zoom). World units are kilometres,
// x east and z north, ground at y = 0.
import type { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

/**
 * Camera angle from straight down, in degrees (issue #151 asked for 50 to 60). This is the one
 * place to change it. `?tilt=<degrees>` on the map page overrides it for a look without a new build.
 */
export const TILT_DEG = 55;
/** Range accepted from `?tilt=`. */
const TILT_MIN = 20, TILT_MAX = 80;

/** The tilt for this page load: `?tilt=` when it is a number in range, else TILT_DEG. */
export function tiltFromUrl(search: string): number {
  const raw = new URLSearchParams(search).get('tilt');
  const t = raw === null || raw.trim() === '' ? NaN : Number(raw);
  return Number.isFinite(t) ? Math.min(TILT_MAX, Math.max(TILT_MIN, t)) : TILT_DEG;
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
  private readonly tilt: number;
  /** Screen space (CSS px) the whole-map view keeps clear at the top and bottom, for the page's bars. */
  insets = { top: 0, bottom: 0 };
  /** Called after every move, so the view can redraw only when something changed. */
  onChange: () => void = () => {};

  constructor(private readonly scene: Scene, private readonly canvas: HTMLCanvasElement, tiltDeg = TILT_DEG) {
    this.tilt = (tiltDeg * Math.PI) / 180;
    this.cam = new FreeCamera('mapCam', new Vector3(0, 1000, -1000), scene);
    this.cam.fov = 0.75;
    this.cam.inputs.clear();
    scene.activeCamera = this.cam;
  }

  /** Pan limits (the grid's extent) and zoom limits (whole map out, about five hexes across in). */
  setLimits(bounds: Rect, hexSpacingKm: number): void {
    this.bounds = bounds;
    const t = Math.tan(this.cam.fov / 2);
    const aspect = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight);
    this.minDist = (5 * hexSpacingKm) / (2 * t * aspect);
    this.maxDist = Infinity;
    const f = this.fitView();
    this.maxDist = Math.max(this.minDist, f.dist * 1.08);
    this.apply();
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
    const h = Math.max(1, this.canvas.clientHeight);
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
    return out;
  }

  /** Position the camera for the current target and distance, without limits or callbacks. */
  private place(): void {
    const c = this.cam;
    c.position.set(this.tx, this.dist * Math.cos(this.tilt), this.tz - this.dist * Math.sin(this.tilt));
    c.setTarget(new Vector3(this.tx, 0, this.tz));
    // Near plane scales with distance so depth stays precise for lines lying just above the ground.
    c.minZ = this.dist * 0.15; c.maxZ = this.dist * 8;
  }

  apply(): void {
    const b = this.bounds;
    this.dist = Math.min(this.maxDist, Math.max(this.minDist, this.dist));
    this.tx = Math.min(b.maxX, Math.max(b.minX, this.tx));
    this.tz = Math.min(b.maxZ, Math.max(b.minZ, this.tz));
    this.place();
    this.onChange();
  }

  /** The ground point under a screen position (CSS pixels from the canvas's top left), or null above the horizon. */
  groundAt(px: number, py: number): Vector3 | null {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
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
   * The point on the relief under a screen position: march along the pick ray between the highest
   * and lowest ground, then refine by bisection. Used for hover and tap; panning stays on the flat
   * plane (groundAt) so a drag across a mountain does not jump.
   */
  pickAt(px: number, py: number, t: Terrain): Vector3 | null {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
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

  /** CSS pixel position of a world point, or null when it is behind the camera. */
  toScreen(x: number, y: number, z: number): { x: number; y: number } | null {
    const vp = this.cam.getViewMatrix().multiply(this.cam.getProjectionMatrix());
    const v = Vector3.TransformCoordinates(new Vector3(x, y, z), vp);
    const view = Vector3.TransformCoordinates(new Vector3(x, y, z), this.cam.getViewMatrix());
    if (view.z <= 0) return null;
    return { x: ((v.x + 1) / 2) * this.canvas.clientWidth, y: ((1 - v.y) / 2) * this.canvas.clientHeight };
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

// Map input. Mouse: drag pans (the ground stays under the cursor), wheel zooms toward the cursor,
// hover shows a hex, click pins it. Touch: one finger pans, two fingers pinch-zoom around their
// midpoint, a tap pins a hex. Keys: WASD or arrows pan, + and - zoom, Home or 0 shows the whole map.
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { MapCamera } from './camera';

export interface MapInputHandlers {
  /** Pointer hovering (mouse only) at canvas position, or null when it leaves. */
  hover(px: number, py: number): void;
  hoverEnd(): void;
  /** A click or tap that did not move. `touch` is true for a finger or pen. */
  tap(px: number, py: number, touch: boolean): void;
  /** Pressed and held in one spot, or clicked with Shift, to pick more than one. False when there is nothing to pick there: then it is a tap when the finger lifts. */
  hold?(px: number, py: number, touch: boolean): boolean;
  /** The player slid the map himself, by drag, fingers or keys. */
  panned?(): void;
}

/** Movement (CSS px) past which a press becomes a drag and is no longer a tap. */
const TAP_SLOP = 8;
const PAN_KEYS: Record<string, [number, number]> = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};

/** A finger that rests this long in one spot is held, not tapped (milliseconds). */
export const HOLD_MS = 450;

export class MapInput {
  private readonly pts = new Map<number, { x: number; y: number }>();
  private anchor: Vector3 | null = null;
  private down: { x: number; y: number } | null = null;
  private moved = false;
  private holding = 0;
  private pinch: { d: number; mx: number; my: number } | null = null;
  private readonly held = new Set<string>();
  private zoomKey = 0;

  /** False while something covers the map: keys do nothing. */
  get enabled(): boolean { return this.on; }
  set enabled(on: boolean) { this.on = on; this.held.clear(); this.zoomKey = 0; }
  private on = true;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly cam: MapCamera, private readonly h: MapInputHandlers, signal: AbortSignal) {
    const c = canvas;
    c.addEventListener('pointerdown', e => this.onDown(e));
    c.addEventListener('pointermove', e => this.onMove(e));
    c.addEventListener('pointerup', e => this.onUp(e));
    c.addEventListener('pointercancel', e => this.onUp(e, true));
    c.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !this.pts.size) h.hoverEnd(); });
    c.addEventListener('wheel', e => this.onWheel(e), { passive: false });
    c.addEventListener('contextmenu', e => e.preventDefault());
    // iOS Safari: stop page pinch and double-tap zoom over the map.
    c.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
    document.addEventListener('gesturestart', e => e.preventDefault(), { signal });
    window.addEventListener('keydown', e => this.onKey(e, true), { signal });
    window.addEventListener('keyup', e => this.onKey(e, false), { signal });
    window.addEventListener('blur', () => { this.held.clear(); this.zoomKey = 0; }, { signal });
  }

  private pos(e: PointerEvent | WheelEvent): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private onDown(e: PointerEvent): void {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.canvas.setPointerCapture(e.pointerId);
    const p = this.pos(e);
    this.pts.set(e.pointerId, p);
    if (this.pts.size === 1) {
      this.down = p; this.moved = false;
      this.anchor = this.cam.groundAt(p.x, p.y);
      clearTimeout(this.holding);
      this.holding = window.setTimeout(() => { if (this.pts.size === 1 && !this.moved && this.h.hold?.(p.x, p.y, e.pointerType !== 'mouse')) this.moved = true; }, HOLD_MS);
    } else {
      this.moved = true; // a second finger means this is a gesture, not a tap
      this.startPinch();
    }
  }

  private startPinch(): void {
    const [a, b] = [...this.pts.values()];
    if (!a || !b) { this.pinch = null; return; }
    this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  }

  private onMove(e: PointerEvent): void {
    const p = this.pos(e);
    if (!this.pts.has(e.pointerId)) {
      if (e.pointerType === 'mouse') this.h.hover(p.x, p.y);
      return;
    }
    this.pts.set(e.pointerId, p);
    if (this.pts.size === 1) {
      if (this.down && Math.hypot(p.x - this.down.x, p.y - this.down.y) > TAP_SLOP) this.moved = true;
      if (!this.moved || !this.anchor) return;
      const g = this.cam.groundAt(p.x, p.y);
      this.h.panned?.();
      if (g) this.cam.panBy(this.anchor.x - g.x, this.anchor.z - g.z);
      if (e.pointerType === 'mouse') this.h.hover(p.x, p.y);
    } else if (this.pts.size === 2 && this.pinch) {
      const [a, b] = [...this.pts.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      // Keep the ground under the old midpoint under the new one, and scale distance by the finger spread.
      this.h.panned?.();
      const before = this.cam.groundAt(this.pinch.mx, this.pinch.my);
      if (d > 4) this.cam.dist *= this.pinch.d / d;
      this.cam.apply();
      const after = this.cam.groundAt(mx, my);
      if (before && after) this.cam.panBy(before.x - after.x, before.z - after.z);
      this.pinch = { d, mx, my };
    }
  }

  private onUp(e: PointerEvent, cancel = false): void {
    if (!this.pts.has(e.pointerId)) return;
    const p = this.pos(e);
    const wasSingle = this.pts.size === 1;
    this.pts.delete(e.pointerId);
    clearTimeout(this.holding);
    if (wasSingle && !this.moved && !cancel && !(e.shiftKey && this.h.hold?.(p.x, p.y, false))) this.h.tap(p.x, p.y, e.pointerType !== 'mouse');
    if (this.pts.size === 1) {
      // Back to one finger after a pinch: keep panning from where that finger is now.
      const q = [...this.pts.values()][0]!;
      this.anchor = this.cam.groundAt(q.x, q.y);
      this.pinch = null;
    } else if (this.pts.size === 0) {
      this.anchor = null; this.pinch = null; this.down = null;
    } else this.startPinch();
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault();
    const p = this.pos(e);
    // Trackpad pinch arrives as ctrl+wheel with small deltas; mouse wheels give about 100 per notch.
    const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
    const k = e.ctrlKey ? 0.01 : 0.0015;
    this.cam.zoomAt(Math.exp(Math.max(-0.6, Math.min(0.6, dy * k))), p.x, p.y);
  }

  private onKey(e: KeyboardEvent, isDown: boolean): void {
    if (!this.on) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (PAN_KEYS[e.code]) { e.preventDefault(); if (isDown) this.held.add(e.code); else this.held.delete(e.code); return; }
    const zoomIn = e.key === '+' || e.key === '=' || e.code === 'NumpadAdd' || e.code === 'PageUp';
    const zoomOut = e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract' || e.code === 'PageDown';
    if (zoomIn || zoomOut) { e.preventDefault(); this.zoomKey = isDown ? (zoomIn ? -1 : 1) : 0; return; }
    if (isDown && (e.code === 'Home' || e.key === '0')) { e.preventDefault(); this.cam.fit(); }
  }

  /** True while keys are moving the camera, so the frame loop keeps drawing. */
  get active(): boolean { return this.held.size > 0 || this.zoomKey !== 0; }

  /** Applies held keys for a frame of `dt` seconds. */
  update(dt: number): void {
    if (!this.active) return;
    let dx = 0, dz = 0;
    for (const k of this.held) { const v = PAN_KEYS[k]!; dx += v[0]; dz += v[1]; }
    // Pan speed scales with zoom: about 60% of the view width per second.
    const speed = this.cam.dist * 0.6 * dt;
    if (dx || dz) { this.h.panned?.(); this.cam.panBy(dx * speed, dz * speed); }
    if (this.zoomKey) {
      const w = this.canvas.clientWidth, hgt = this.canvas.clientHeight;
      this.cam.zoomAt(Math.exp(this.zoomKey * 1.4 * dt), w / 2, hgt / 2);
    }
  }
}

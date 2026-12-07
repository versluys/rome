// The desktop profile: what the mouse does when the desktop scheme is on (issue #62).
// It maps mouse input to BattleActions, as default-profile.ts does for touch. Touch input on the
// same device still goes to the touch profile, so hybrid devices keep both. The keyboard is the
// same in both profiles (keyboard.ts).
//
// Only one mouse press is tracked at a time. A press ends on pointerup or pointercancel anywhere in
// the window, on lost pointer capture, when its button is no longer held (a chord released in the
// wrong order, or a release outside the window), and when a new press starts. So a lost pointerup
// can never leave the profile stuck in a drag (the same class of bug as issue #81 on touch).
import type { Scene } from '@babylonjs/core/scene';
import type { BattleCamera } from '../camera/camera';
import { $ } from '../dom';
import { startShown } from '../hud/overlays';
import type { Selection } from '../selection';
import type { Session } from '../session';
import type { UnitView } from '../sim-view';
import type { BattleActions } from './actions';
import { DragPreview } from './drag-preview';
import { formSpacing, layoutLine, lineFacing, type Placement } from './formation-drag';
import { pickAt } from './pick';
import type { InputPrefs } from './prefs';

/** The mouse controls, for the controls overlay. Keep in step with the code below. */
export const MOUSE_CONTROLS: readonly (readonly [string, string])[] = [
  ['Left click', 'Select a unit. Shift or Ctrl adds or removes it. Click open ground to clear.'],
  ['Left drag', 'Draw a box: select every unit of yours inside it. Shift adds to the selection.'],
  ['Double left click', 'Select a unit and fly the camera to it'],
  ['Right click', 'Move there, or attack the enemy unit under the cursor'],
  ['Double right click', 'Move at the run'],
  ['Right drag', 'Draw the line the selected units form up on. They face away from you; a longer line makes a wider front.'],
  ['Wheel', 'Zoom toward the cursor'],
  ['Middle drag', 'Move the map (the ground stays under the cursor)'],
  ['Alt or Ctrl + drag', 'Rotate and tilt the view. Right drag does the same when nothing is selected.'],
  ['Window edge', 'Move the map (can be turned off below)'],
  ['Hover', 'A small card for the unit under the cursor, without selecting it'],
];

export interface DesktopDeps {
  readonly canvas: HTMLCanvasElement; readonly scene: Scene; readonly camera: BattleCamera;
  readonly session: Session; readonly sel: Selection; readonly prefs: InputPrefs; readonly H: (x: number, z: number) => number;
}

export interface DesktopProfile {
  /** Per frame: edge scrolling and the hover card. */ frame(dt: number): void;
  /** True while a mouse button is down on the battlefield. */ pointersDown(): boolean;
  /** Drop any press in progress (the profile was switched). */ reset(): void;
}

/** Pixels the mouse may move before a press becomes a drag. */
const DRAG_PX = 6;
/** Milliseconds and pixels within which a second click counts as a double click. */
const DBL_MS = 350, DBL_PX = 8;
/** Width of the window edge band that pans, pixels. */
const EDGE_PX = 10;
/** MouseEvent.buttons bit for each MouseEvent.button. */
const BUTTON_BIT = [1, 4, 2];

type Mode = 'press' | 'box' | 'line' | 'rotate' | 'pan';

interface Press {
  id: number; button: number; x0: number; y0: number; x: number; y: number; mode: Mode;
  shift: boolean; ctrl: boolean; ground: { x: number; z: number } | null;
}

export function installDesktopProfile(act: BattleActions, d: DesktopDeps): DesktopProfile {
  const { canvas, scene, camera, session, sel, prefs } = d;
  const box = $('selBox'), tip = $('hoverTip');
  const preview = new DragPreview(scene, d.H);
  let press: Press | null = null;
  let lastClick = { button: -1, x: 0, y: 0, t: 0 };
  let placements: Placement[] = [];
  const mouse = { x: -1, y: -1, overCanvas: false, inWindow: false };
  let hoverT = 0;

  const live = (): boolean => session.S.started && !startShown();
  const pick = (cx: number, cy: number) => { const rc = canvas.getBoundingClientRect(); return pickAt(scene, camera.cam, session.S, cx - rc.left, cy - rc.top); };

  // ---------- clicks ----------
  const leftClick = (cx: number, cy: number, e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }, dbl: boolean): void => {
    if (!live()) return;
    const u = pick(cx, cy).unit;
    if (u && u.side === 0) {
      if (dbl) { act.select(u); act.focus([u]); return; }
      if (e.shiftKey || e.ctrlKey || e.metaKey) act.toggleSelection(u); else act.select(u);
      return;
    }
    if (u) { act.inspect(u); return; }
    if (!e.shiftKey && !e.ctrlKey && !e.metaKey) act.selectNone();
  };
  const rightClick = (cx: number, cy: number, dbl: boolean): void => {
    if (!live()) return;
    const r = pick(cx, cy), u = r.unit;
    if (!sel.ready().length) { if (u) act.inspect(u); return; }
    if (u && u.side === 1) { act.attack(u); return; }
    if (r.point) act.move(r.point.x, r.point.z, dbl);
  };

  // ---------- box select ----------
  const drawBox = (p: Press): void => {
    const x = Math.min(p.x0, p.x), y = Math.min(p.y0, p.y);
    Object.assign(box.style, { left: x + 'px', top: y + 'px', width: Math.abs(p.x - p.x0) + 'px', height: Math.abs(p.y - p.y0) + 'px' });
    box.hidden = false;
  };
  const unitsInBox = (p: Press): UnitView[] => {
    const x0 = Math.min(p.x0, p.x), x1 = Math.max(p.x0, p.x), y0 = Math.min(p.y0, p.y), y1 = Math.max(p.y0, p.y);
    const inside = (x: number, y: number, z: number): boolean => { const s = camera.project(x, y, z); return !!s && s[0] >= x0 && s[0] <= x1 && s[1] >= y0 && s[1] <= y1; };
    return session.S.units.filter(u => u.side === 0 && u.state === 'ready' && u.n > 0
      && (inside(u.mx, d.H(u.mx, u.mz) + 1, u.mz) || u.soldiers.some(s => s.alive && inside(s.x, d.H(s.x, s.z) + 1, s.z))));
  };

  // ---------- right-drag line ----------
  const linePlacements = (p: Press): Placement[] => {
    const a = p.ground, b = pick(p.x, p.y).point;
    if (!a || !b) return [];
    const [fx, fz] = camera.forward(), face = lineFacing(a.x, a.z, b.x, b.z, fx, fz);
    const us = sel.ready().map(u => {
      const f = formSpacing(u.form, u.loose);
      return { id: u.id, n: u.n, sp: u.T.sp * f.sp, rk: u.T.rk * f.rk, mx: u.mx, mz: u.mz };
    });
    return layoutLine(us, a.x, a.z, b.x, b.z, face);
  };

  // ---------- one press at a time ----------
  const finish = (p: Press, e: { clientX: number; clientY: number; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }): void => {
    if (p.mode === 'box') act.selectUnits(unitsInBox(p), p.shift || e.shiftKey);
    else if (p.mode === 'line') { const ps = linePlacements(p); if (ps.length) act.deploy(ps, false); }
    else if (p.mode === 'press' && p.button !== 1) {
      const now = performance.now();
      const dbl = lastClick.button === p.button && now - lastClick.t < DBL_MS && Math.hypot(e.clientX - lastClick.x, e.clientY - lastClick.y) < DBL_PX;
      lastClick = { button: p.button, x: e.clientX, y: e.clientY, t: now }; // a third quick click counts as double too: run stays run
      if (p.button === 0) leftClick(e.clientX, e.clientY, e, dbl); else rightClick(e.clientX, e.clientY, dbl);
    }
  };
  /** End the press in progress; with an event it completes (click, box or line), without it is dropped. */
  const endPress = (e?: { clientX: number; clientY: number; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }): void => {
    const p = press; if (!p) return;
    press = null; placements = []; box.hidden = true; preview.hide();
    try { if (canvas.hasPointerCapture(p.id)) canvas.releasePointerCapture(p.id); } catch { /* already released */ }
    if (e) finish(p, e);
  };

  // ---------- pointer events (mouse only; touch and pen go to the touch profile) ----------
  const mine = (e: PointerEvent): boolean => e.pointerType === 'mouse' && prefs.desktop;
  canvas.addEventListener('pointerdown', e => {
    if (!mine(e) || e.button > 2) return;
    // A new press while one is tracked means its end was lost: drop it, never finish it.
    endPress();
    const mod = e.altKey;
    const mode: Mode = e.button === 1 ? (mod || e.ctrlKey ? 'rotate' : 'pan') : e.button === 0 && mod ? 'rotate' : 'press';
    press = { id: e.pointerId, button: e.button, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, mode, shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, ground: null };
    if (e.button === 2 && live() && sel.ready().length) { const pt = pick(e.clientX, e.clientY).point; press.ground = pt ? { x: pt.x, z: pt.z } : null; }
    try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer may already be gone */ }
    camera.stopMotion(); tip.hidden = true;
  });
  canvas.addEventListener('mousedown', e => { if (e.button === 1 && prefs.desktop) e.preventDefault(); }); // no autoscroll or paste on middle click
  window.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    mouse.x = e.clientX; mouse.y = e.clientY; mouse.inWindow = true; mouse.overCanvas = e.target === canvas;
    const p = press; if (!p) return;
    // The pressed button was let go without a pointerup reaching us (a chord, or a release outside the window).
    if (!(e.buttons & (BUTTON_BIT[p.button] ?? 0))) { endPress(e); return; }
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (p.mode === 'rotate') { act.rotate(dx, dy); return; }
    if (p.mode === 'pan') { act.pan(dx, dy, e.clientX, e.clientY); return; }
    if (p.mode === 'press' && Math.hypot(p.x - p.x0, p.y - p.y0) > DRAG_PX) {
      if (p.button === 0) p.mode = p.ctrl || e.ctrlKey ? 'rotate' : live() ? 'box' : 'pan';
      else if (p.button === 2) p.mode = p.ground ? 'line' : 'rotate'; // nothing to order: a right drag turns the view instead
      if (p.mode === 'rotate') { act.rotate(p.x - p.x0, p.y - p.y0); return; }
      if (p.mode === 'pan') { act.pan(p.x - p.x0, p.y - p.y0, p.x, p.y); return; }
    }
    if (p.mode === 'box') drawBox(p);
    if (p.mode === 'line') { placements = linePlacements(p); preview.show(placements); }
  }, { passive: true });
  // Heard on the window, so a release over the HUD or outside the canvas still ends the press.
  window.addEventListener('pointerup', e => { if (press && e.pointerId === press.id) endPress(e); });
  window.addEventListener('pointercancel', e => { if (press && e.pointerId === press.id) endPress(); });
  canvas.addEventListener('lostpointercapture', e => { if (press && e.pointerId === press.id) endPress(); });
  window.addEventListener('blur', () => { endPress(); mouse.inWindow = false; tip.hidden = true; });

  // ---------- wheel: zoom toward the cursor ----------
  canvas.addEventListener('wheel', e => {
    if (!prefs.desktop) return;
    e.preventDefault(); // also stops a trackpad pinch (a wheel with Ctrl) from zooming the page
    const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    act.zoomAt(Math.exp(Math.max(-300, Math.min(300, px)) * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX, e.clientY);
  }, { passive: false });

  document.addEventListener('mouseout', e => { if (!e.relatedTarget) { mouse.inWindow = false; tip.hidden = true; } });

  // ---------- hover card ----------
  const hover = (): void => {
    if (!mouse.overCanvas || !mouse.inWindow || press || !live()) { tip.hidden = true; return; }
    const u = pick(mouse.x, mouse.y).unit;
    if (!u) { tip.hidden = true; return; }
    const side = u.side === 0 ? 'Yours' : 'Enemy', st = u.state === 'routing' ? 'Routing' : u.mlabel;
    const name = document.createElement('b'), line = document.createElement('span');
    name.className = 's' + u.side; name.textContent = u.name;
    line.textContent = `${side}. ${u.n} of ${u.start} men. ${st}.${sel.has(u) ? ' Selected.' : ''}`;
    tip.replaceChildren(name, line);
    const w = tip.offsetWidth || 180, h = tip.offsetHeight || 44;
    tip.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, mouse.x + 16)) + 'px';
    tip.style.top = Math.max(8, mouse.y - h - 12) + 'px';
    tip.hidden = false;
  };

  return {
    frame(dt) {
      if (!prefs.desktop) { tip.hidden = true; return; }
      if (prefs.edgeScroll && mouse.inWindow && mouse.overCanvas && !press && document.hasFocus()) {
        const w = window.innerWidth, h = window.innerHeight;
        const r = mouse.x <= EDGE_PX ? -1 : mouse.x >= w - 1 - EDGE_PX ? 1 : 0;
        const f = mouse.y <= EDGE_PX ? 1 : mouse.y >= h - 1 - EDGE_PX ? -1 : 0;
        if (r || f) act.strafe(f, r, dt);
      }
      hoverT -= dt;
      if (hoverT <= 0) { hoverT = 0.1; hover(); }
      // Units move while the line is held: keep the ghosts on the line as they do.
      if (press?.mode === 'line' && placements.length) preview.show(placements);
    },
    pointersDown: () => press !== null,
    reset() { endPress(); tip.hidden = true; },
  };
}

// The desktop profile: what the mouse does when the desktop scheme is on (issue #62).
// It maps mouse input to BattleActions, as default-profile.ts does for touch. Touch input on the
// same device still goes to the touch profile, so hybrid devices keep both.
//
//   Left click        select a unit (Shift or Ctrl adds or removes); click open ground to clear
//   Left drag         draw a box: select every unit of yours inside it (Shift adds)
//   Double left click select a unit and fly the camera to it
//   Right click       move there, or attack the enemy unit under the cursor
//   Double right click the same at the run
//   Right drag        draw the line the selected units form up on; they face across it
//   Middle drag       rotate and tilt (Alt + left drag does the same, for trackpads)
//   Wheel             zoom toward the cursor
//   Window edge       pan (can be turned off in the controls overlay)
//   Hover             a small card for the unit under the cursor, without selecting it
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

export interface DesktopDeps {
  readonly canvas: HTMLCanvasElement; readonly scene: Scene; readonly camera: BattleCamera;
  readonly session: Session; readonly sel: Selection; readonly prefs: InputPrefs; readonly H: (x: number, z: number) => number;
}

export interface DesktopProfile {
  /** Per frame: edge scrolling and the hover card. */ frame(dt: number): void;
  /** True while a mouse button is down on the battlefield. */ pointersDown(): boolean;
}

/** Pixels the mouse may move before a press becomes a drag. */
const DRAG_PX = 6;
/** Milliseconds and pixels within which a second click counts as a double click. */
const DBL_MS = 350, DBL_PX = 8;
/** Width of the window edge band that pans, pixels. */
const EDGE_PX = 10;

type Mode = 'none' | 'press' | 'box' | 'line' | 'rotate';

interface Press { button: number; x0: number; y0: number; x: number; y: number; mode: Mode; shift: boolean; ground: { x: number; z: number } | null }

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
    return session.S.units.filter(u => u.side === 0 && (u.state === 'ready' || u.state === 'routing') && u.n > 0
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

  // ---------- pointer events (mouse only; touch goes to the touch profile) ----------
  const mine = (e: PointerEvent): boolean => e.pointerType === 'mouse' && prefs.desktop;
  canvas.addEventListener('pointerdown', e => {
    if (!mine(e) || press) return;
    const rotate = e.button === 1 || (e.button === 0 && e.altKey);
    if (e.button > 2) return;
    press = { button: e.button, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, mode: rotate ? 'rotate' : 'press', shift: e.shiftKey, ground: null };
    if (e.button === 2 && live() && sel.ready().length) { const pt = pick(e.clientX, e.clientY).point; press.ground = pt ? { x: pt.x, z: pt.z } : null; }
    try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer may already be gone */ }
    camera.stopMotion(); tip.hidden = true;
  });
  canvas.addEventListener('mousedown', e => { if (e.button === 1 && prefs.desktop) e.preventDefault(); }); // no autoscroll or paste on middle click
  canvas.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    mouse.x = e.clientX; mouse.y = e.clientY;
    const p = press; if (!p || !mine(e)) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (p.mode === 'rotate') { act.rotate(dx, dy); return; }
    if (p.mode === 'press' && Math.hypot(p.x - p.x0, p.y - p.y0) > DRAG_PX) {
      if (p.button === 0 && live()) p.mode = 'box';
      else if (p.button === 2 && p.ground) p.mode = 'line';
      else if (p.button === 2) p.mode = 'rotate'; // nothing to order: a right drag turns the view instead
    }
    if (p.mode === 'box') drawBox(p);
    if (p.mode === 'line') { placements = linePlacements(p); preview.show(placements); }
  });
  const end = (e: PointerEvent, cancel: boolean): void => {
    const p = press; if (!p || e.pointerType !== 'mouse' || e.button !== p.button) return;
    press = null; box.hidden = true; preview.hide();
    if (cancel) return;
    if (p.mode === 'box') {
      act.selectUnits(unitsInBox(p), p.shift || e.shiftKey);
    } else if (p.mode === 'line') {
      const ps = linePlacements(p); placements = [];
      if (ps.length) act.deploy(ps, false);
    } else if (p.mode === 'press' && p.button !== 1) {
      const now = performance.now();
      const dbl = lastClick.button === p.button && now - lastClick.t < DBL_MS && Math.hypot(e.clientX - lastClick.x, e.clientY - lastClick.y) < DBL_PX;
      lastClick = dbl ? { button: -1, x: 0, y: 0, t: 0 } : { button: p.button, x: e.clientX, y: e.clientY, t: now };
      if (p.button === 0) leftClick(e.clientX, e.clientY, e, dbl); else rightClick(e.clientX, e.clientY, dbl);
    }
  };
  canvas.addEventListener('pointerup', e => end(e, false));
  canvas.addEventListener('pointercancel', e => end(e, true));
  // A press that started on the canvas and was released off it (pointer capture failed).
  window.addEventListener('blur', () => { press = null; box.hidden = true; preview.hide(); mouse.inWindow = false; });

  // ---------- wheel: zoom toward the cursor ----------
  canvas.addEventListener('wheel', e => {
    if (!prefs.desktop) return;
    e.preventDefault();
    const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    act.zoomAt(Math.exp(Math.max(-300, Math.min(300, px)) * 0.0015), e.clientX, e.clientY);
  }, { passive: false });

  // ---------- where the mouse is, for edge scrolling and the hover card ----------
  window.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    mouse.x = e.clientX; mouse.y = e.clientY; mouse.inWindow = true; mouse.overCanvas = e.target === canvas;
  }, { passive: true });
  document.addEventListener('mouseout', e => { if (!e.relatedTarget) { mouse.inWindow = false; tip.hidden = true; } });

  const hover = (): void => {
    if (!mouse.overCanvas || !mouse.inWindow || press || !live()) { tip.hidden = true; return; }
    const u = pick(mouse.x, mouse.y).unit;
    if (!u) { tip.hidden = true; return; }
    const side = u.side === 0 ? 'Yours' : 'Enemy', st = u.state === 'routing' ? 'Routing' : u.mlabel;
    tip.innerHTML = `<b class="s${u.side}"></b><span></span>`;
    (tip.firstChild as HTMLElement).textContent = u.name;
    (tip.lastChild as HTMLElement).textContent = `${side}. ${u.n} of ${u.start} men. ${st}.${sel.has(u) ? ' Selected.' : ''}`;
    const w = tip.offsetWidth || 180, h = tip.offsetHeight || 44;
    tip.style.left = Math.min(window.innerWidth - w - 8, mouse.x + 16) + 'px';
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
      if (press?.mode === 'line' && placements.length) preview.show(placements);
    },
    pointersDown: () => press !== null,
  };
}

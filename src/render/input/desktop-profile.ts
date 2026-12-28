// The desktop profile: what the mouse does when the desktop scheme is on (issue #62).
// It maps mouse input to BattleActions, as default-profile.ts does for touch. Touch input on the
// same device still goes to the touch profile, so hybrid devices keep both. The keyboard is the
// same in both profiles (keyboard.ts).
//
// Only one mouse press is tracked at a time. A press ends on pointerup or pointercancel anywhere in
// the window, on lost pointer capture, when its button is no longer held (a chord released in the
// wrong order, or a release outside the window), and when a new press starts. So a lost pointerup
// can never leave the profile stuck in a drag (the same class of bug as issue #81 on touch).
import type { Siege } from '../siege';
import { stateWords } from '../hud/elite-mark';
import type { Scene } from '@babylonjs/core/scene';
import type { BattleCamera } from '../camera/camera';
import { $ } from '../dom';
import { startShown } from '../hud/overlays';
import { whileOpen } from '../page';
import type { Selection } from '../selection';
import type { Session } from '../session';
import type { UnitView } from '../sim-view';
import type { BattleActions } from './actions';
import { DragPreview } from './drag-preview';
import { formSpacing, layoutLine, lineFacing, type Placement } from './formation-drag';
import { clickIntent, dragMode, nextClick, pressMode, type ClickRecord, type DragMode, type Hit } from './mouse-map';
import { pickAt } from './pick';
import { OUTSIDE, simPlaces, type Placer } from './placer';
import { lineInside, seatLine, within } from './placing';
import type { FieldTaps } from '../command';
import type { InputPrefs } from './prefs';

/** How a unit stands, in the words of the order buttons. Of the enemy he sees it too. */
const FORMS = { testudo: 'Testudo', wall: 'Shield wall', phalanx: 'Phalanx' } as const;

/** The mouse controls, for the controls overlay. Keep in step with mouse-map.ts. */
export const MOUSE_CONTROLS: readonly (readonly [string, string])[] = [
  ['Left click', 'Your unit: select it (Shift or Ctrl adds or removes it). Ground: move there. Enemy: attack it. Missile units shoot from range.'],
  ['Double left click', 'Ground: run there. Enemy: charge it. Your unit: fly the camera to it.'],
  ['Left drag', 'Draw a box: select every unit of yours inside it. Shift adds to the selection; an empty box clears it.'],
  ['Setting up', 'Before the battle, left drag one of your units to put it somewhere else, with the others you have selected. A click on the ground or a drawn line places them at once too. Esc puts back what you hold.'],
  ['Right drag', 'Draw the line the selected units form up on. Its length sets how wide they stand; they face across it, away from you.'],
  ['Right click', 'The selected units turn to face that spot where they stand'],
  ['Wheel', 'Zoom toward the cursor'],
  ['Middle drag', 'Move the map (the ground stays under the cursor)'],
  ['Alt + drag', 'Rotate and tilt the view. With nothing selected, a right drag does the same; so does Ctrl + left drag.'],
  ['Grand battle', 'Click one of your armies or press 1, 2 or 3, then click what the order is about: an enemy army to attack it, Left or Right to go round it, another of yours to support it, open ground to take it, ground behind the army to fall back, the same army to hold. Left drag moves the map. Esc lets go of the army.'],
  ['Window edge', 'Move the map (can be turned off below)'],
  ['First person', 'Select a unit, then press I or keep zooming in. Left or middle drag, A and D, or the window edge turn your head; Alt + drag also looks up and down. Clicks give orders as usual. Esc, I, or zooming out leaves.'],
  ['Hover', 'A small card for the unit under the cursor, without selecting it'],
];

export interface DesktopDeps {
  readonly canvas: HTMLCanvasElement; readonly scene: Scene; readonly camera: BattleCamera;
  readonly session: Session; readonly sel: Selection; readonly prefs: InputPrefs; readonly placer: Placer; readonly H: (x: number, z: number) => number;
  /** Why no unit in ranks can go to a spot, as a name and a sentence, or null when it can (#229). */ readonly closed: (x: number, z: number) => readonly [string, string] | null;
  /** The generals hear a click first, in a battle that has them (#369). */ generals?(): FieldTaps | null;
  /** The siege of this battle, if it has one (#373). */ readonly siege: () => Siege | null;
}

export interface DesktopProfile {
  /** Per frame: edge scrolling and the hover card. */ frame(dt: number): void;
  /** True while a mouse button is down on the battlefield. */ pointersDown(): boolean;
  /** Drawing a line for the selected units, or pointing with them at ground they cannot enter (#229). */ warns(): boolean;
  /** The line he draws runs out of his zone (#124). */ outside(): boolean;
  /** Drop any press in progress (the profile was switched). */ reset(): void;
}

/** Pixels the mouse may move before a press becomes a drag. */
const DRAG_PX = 6;
/** Width of the window edge band that pans, pixels. */
const EDGE_PX = 10;
/** MouseEvent.buttons bit for each MouseEvent.button. */
const BUTTON_BIT = [1, 4, 2];

type Mode = 'press' | 'army' | DragMode;

interface Press {
  id: number; button: number; x0: number; y0: number; x: number; y: number; mode: Mode;
  shift: boolean; ctrl: boolean; ground: { x: number; z: number } | null;
  /** Setting up (#124): the unit of his under the press, and whether it was its banner. */ own: UnitView | null; banner: boolean;
}

export function installDesktopProfile(act: BattleActions, d: DesktopDeps): DesktopProfile {
  const { canvas, scene, camera, session, sel, prefs, placer } = d;
  const box = $('selBox'), tip = $('hoverTip');
  const preview = new DragPreview(scene, d.H);
  let press: Press | null = null;
  let lastClick: ClickRecord | null = null;
  let placements: Placement[] = [];
  const mouse = { x: -1, y: -1, overCanvas: false, inWindow: false };
  let hoverT = 0, overClosed = false, lineOut = false;

  const live = (): boolean => session.commanding && !startShown();
  const pick = (cx: number, cy: number) => { const rc = canvas.getBoundingClientRect(); return pickAt(scene, camera.cam, session.S, cx - rc.left, cy - rc.top, camera.eyeLevel); };

  // ---------- clicks (the mapping itself is in mouse-map.ts) ----------
  const hitAt = (cx: number, cy: number): Hit => {
    const r = pick(cx, cy), u = r.unit, p = r.point;
    if (u) return { kind: u.side === session.me ? 'own' : 'enemy', id: u.id, x: p ? p.x : u.mx, z: p ? p.z : u.mz };
    return p ? { kind: 'ground', x: p.x, z: p.z } : { kind: 'none' };
  };
  const click = (button: number, e: { clientX: number; clientY: number; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }): void => {
    if (!startShown() && d.generals?.()?.tap(e.clientX, e.clientY)) return;
    if (!live()) return;
    if (button === 0 && !e.shiftKey && !e.ctrlKey && !e.metaKey && d.siege()?.tap(e.clientX, e.clientY)) return;
    lastClick = nextClick(lastClick, button, e.clientX, e.clientY, performance.now(), hitAt(e.clientX, e.clientY));
    const it = clickIntent(lastClick, { add: e.shiftKey || e.ctrlKey || e.metaKey, canOrder: sel.ready().length > 0 });
    const unit = (id: number): UnitView | undefined => session.S.units[id];
    switch (it.do) {
      case 'select': { const u = unit(it.id); if (u) act.select(u); break; }
      case 'toggle': { const u = unit(it.id); if (u) act.toggleSelection(u); break; }
      case 'focus': { const u = unit(it.id); if (u) { act.select(u); act.focus([u]); } break; }
      case 'inspect': { const u = unit(it.id); if (u) act.inspect(u); break; }
      case 'attack': { const u = unit(it.id); if (u) { if (it.charge) act.charge(u); else act.attack(u); } break; }
      case 'move': act.move(it.x, it.z, it.run); break;
      case 'face': act.faceToward(it.x, it.z); break;
      case 'none': break;
    }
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
    return session.S.units.filter(u => u.side === session.me && u.state === 'ready' && u.n > 0
      && (inside(u.mx, d.H(u.mx, u.mz) + 1, u.mz) || u.soldiers.some(s => s.alive && inside(s.x, d.H(s.x, s.z) + 1, s.z))));
  };

  // ---------- right-drag line ----------
  const linePlacements = (p: Press): Placement[] => {
    let a = p.ground, b: { x: number; z: number } | undefined = pick(p.x, p.y).point;
    if (!a || !b) return [];
    const [fx, fz] = camera.forward(), face = lineFacing(a.x, a.z, b.x, b.z, fx, fz);
    // Before the battle the line counts only as far as his zone goes (#124).
    const zone = session.placing ? session.S.zones?.[session.me] : undefined;
    lineOut = !!zone && !(within(session.mayStand, a.x, a.z) && within(session.mayStand, b.x, b.z));
    if (zone) { const [ax, az, bx, bz] = lineInside(a.x, a.z, b.x, b.z, zone); a = { x: ax, z: az }; b = { x: bx, z: bz }; }
    const us = sel.ready().map(u => {
      const f = formSpacing(u.form, u.loose);
      return { id: u.id, n: u.n, sp: u.T.sp * f.sp, rk: u.T.rk * f.rk, mx: u.mx, mz: u.mz };
    });
    const ps = layoutLine(us, a.x, a.z, b.x, b.z, face);
    return zone ? seatLine(ps, simPlaces(session)) : ps;
  };

  // ---------- one press at a time ----------
  const finish = (p: Press, e: { clientX: number; clientY: number; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }): void => {
    if (p.mode === 'place') placer.drop();
    else if (p.mode === 'army') d.generals?.()?.drop(true);
    else if (p.mode === 'box') act.selectUnits(unitsInBox(p), p.shift || e.shiftKey);
    else if (p.mode === 'line') { const ps = linePlacements(p); if (ps.length) act.deploy(ps, false); }
    else if (p.mode === 'press' && p.button !== 1) click(p.button, e);
  };
  /** End the press in progress; with an event it completes (click, box or line), without it is dropped. */
  const endPress = (e?: { clientX: number; clientY: number; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }): void => {
    const p = press; if (!p) return;
    press = null; placements = []; box.hidden = true; preview.hide();
    try { if (canvas.hasPointerCapture(p.id)) canvas.releasePointerCapture(p.id); } catch { /* already released */ }
    if (p.mode === 'line') placer.say('');
    if (e) finish(p, e); else if (p.mode === 'place') placer.cancel(); else if (p.mode === 'army') d.generals?.()?.drop(false);
  };

  // ---------- pointer events (mouse only; touch and pen go to the touch profile) ----------
  const mine = (e: PointerEvent): boolean => e.pointerType === 'mouse' && prefs.desktop;
  canvas.addEventListener('pointerdown', e => {
    if (!mine(e) || e.button > 2) return;
    // A new press while one is tracked means its end was lost: drop it, never finish it.
    endPress();
    const mode: Mode = pressMode(e.button, { alt: e.altKey, ctrl: e.ctrlKey || e.metaKey });
    press = { id: e.pointerId, button: e.button, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, mode, shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, ground: null, own: null, banner: false };
    if (e.button === 0 && session.placing && live()) { const at = pick(e.clientX, e.clientY); if (at.unit?.side === session.me && at.unit.state === 'ready') { press.own = at.unit; press.banner = !at.point; } }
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
      // A right drag with nothing to order turns the view instead of drawing a line.
      p.mode = dragMode(p.button, { alt: false, ctrl: p.ctrl || e.ctrlKey || e.metaKey, live: live(), canLine: !!p.ground, look: !!camera.riding, own: !!p.own });
      const g = d.generals?.(); // under generals a drag moves the map, or before the battle an army
      if (g?.above && p.mode !== 'rotate') p.mode = !p.button && g.grab(p.x0, p.y0) ? 'army' : 'pan';
      if (p.mode === 'place') { if (!sel.has(p.own!)) act.select(p.own!); placer.begin(p.x0, p.y0, p.banner ? p.own : null); }
      if (p.mode === 'rotate') { act.rotate(p.x - p.x0, p.y - p.y0); return; }
      if (p.mode === 'pan') { act.pan(p.x - p.x0, p.y - p.y0, p.x, p.y); return; }
    }
    if (p.mode === 'place') placer.move(p.x, p.y);
    if (p.mode === 'army') d.generals?.()?.drag(p.x, p.y);
    if (p.mode === 'box') drawBox(p);
    if (p.mode === 'line') { placements = linePlacements(p); preview.show(placements, lineOut); placer.say(lineOut ? OUTSIDE : '', p.x, p.y); }
  }, whileOpen({ passive: true }));
  // Heard on the window, so a release over the HUD or outside the canvas still ends the press.
  window.addEventListener('pointerup', e => { if (press && e.pointerId === press.id) endPress(e); }, whileOpen());
  window.addEventListener('pointercancel', e => { if (press && e.pointerId === press.id) endPress(); }, whileOpen());
  canvas.addEventListener('lostpointercapture', e => { if (press && e.pointerId === press.id) endPress(); });
  window.addEventListener('blur', () => { endPress(); mouse.inWindow = false; tip.hidden = true; }, whileOpen());

  // ---------- wheel: zoom toward the cursor ----------
  canvas.addEventListener('wheel', e => {
    if (!prefs.desktop) return;
    e.preventDefault(); // also stops a trackpad pinch (a wheel with Ctrl) from zooming the page
    const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    act.zoomAt(Math.exp(Math.max(-300, Math.min(300, px)) * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX, e.clientY);
  }, { passive: false });

  document.addEventListener('mouseout', e => { if (!e.relatedTarget) { mouse.inWindow = false; tip.hidden = true; } }, whileOpen());

  // ---------- hover card ----------
  const hover = (): void => {
    overClosed = false;
    if (!mouse.overCanvas || !mouse.inWindow || press || !live()) { tip.hidden = true; d.siege()?.leave(); return; }
    const at = pick(mouse.x, mouse.y), work = d.siege()?.hover(mouse.x, mouse.y) ?? null, u = work ? null : at.unit, shut = work ?? (!u && at.point && sel.ready().length ? d.closed(at.point.x, at.point.z) : null);
    overClosed = !!shut && !work;
    if (!u && !shut) { tip.hidden = true; return; }
    const name = document.createElement('b'), line = document.createElement('span');
    if (u) {
      const mine = u.side === session.me, side = mine ? 'Yours' : 'Enemy', st = u.state === 'routing' ? 'Routing' : stateWords(u);
      name.className = mine ? 's0' : 's1'; name.textContent = u.name;
      line.textContent = `${side}. ${u.n} of ${u.start} men. ${st}.${u.form === 'normal' ? '' : ` ${FORMS[u.form]}.`}${sel.has(u) ? ' Selected.' : ''}`;
    } else [name.textContent, line.textContent] = shut!;
    tip.replaceChildren(name, line);
    const w = tip.offsetWidth || 180, h = tip.offsetHeight || 44;
    tip.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, mouse.x + 16)) + 'px';
    tip.style.top = Math.max(8, mouse.y - h - 12) + 'px';
    tip.hidden = false;
  };

  return {
    frame(dt) {
      if (!prefs.desktop) { tip.hidden = true; return; }
      if (prefs.edgeScroll && mouse.inWindow && mouse.overCanvas && (!press || press.mode === 'place') && document.hasFocus()) {
        const w = window.innerWidth, h = window.innerHeight;
        const r = mouse.x <= EDGE_PX ? -1 : mouse.x >= w - 1 - EDGE_PX ? 1 : 0;
        const f = mouse.y <= EDGE_PX ? 1 : mouse.y >= h - 1 - EDGE_PX ? -1 : 0;
        if (r || f) act.strafe(f, r, dt);
      }
      hoverT -= dt;
      if (hoverT <= 0) { hoverT = 0.1; hover(); }
      // Units move while the line is held: keep the ghosts on the line as they do.
      if (press?.mode === 'line' && placements.length) preview.show(placements, lineOut);
    },
    warns: () => press?.mode === 'line' || (overClosed && !press),
    outside: () => press?.mode === 'line' && lineOut,
    pointersDown: () => press !== null,
    reset() { endPress(); tip.hidden = true; },
  };
}

// The touch profile, and the HUD wiring both profiles share (order buttons, unit cards, minimap,
// start and end screens). It maps gestures and buttons to BattleActions and holds no game logic.
// The desktop profile (desktop-profile.ts) is a second mapping onto the same actions; the
// keyboard (keyboard.ts) is shared by both.
//
// Touch: one finger drags the map, two fingers rotate and tilt, pinch zooms. Tap a unit to select,
// tap ground to move (double-tap to run), tap an enemy to attack.
// Touch gestures work whichever profile is on, so a touch laptop or an iPad with a keyboard keeps
// them. The mouse follows this profile only when the touch profile is chosen: left-drag pans,
// other buttons rotate, wheel zooms (Babylon's own wheel input), click selects and orders.
import type { Siege } from '../siege';
import type { Scene } from '@babylonjs/core/scene';
import { PointerEventTypes } from '@babylonjs/core/Events/pointerEvents';
import type { IMouseEvent } from '@babylonjs/core/Events/deviceInputEvents';
import { SIM } from '../../sim';
import type { BattleCamera } from '../camera/camera';
import { $, $canvas } from '../dom';
import type { Hud } from '../hud/hud';
import type { Minimap } from '../hud/minimap';
import { startShown } from '../hud/overlays';
import { whileOpen } from '../page';
import type { Selection } from '../selection';
import type { Session } from '../session';
import type { UnitView } from '../sim-view';
import type { BattleActions } from './actions';
import { pickAt } from './pick';
import type { Placer } from './placer';
import type { FieldTaps } from '../command';
import type { InputPrefs } from './prefs';
import { guardSecondPress } from './second-press';

/** The touch controls, for the controls overlay. Keep in step with the code below. */
export const TOUCH_CONTROLS: readonly (readonly [string, string])[] = [
  ['Tap', 'Select a unit (its soldiers, banner or card). Tap more cards to add. Tap ground to move, an enemy to attack. Missile units shoot from range.'],
  ['Double tap', 'Ground: move at the run. Your unit or card: select it and fly the camera there.'],
  ['One finger drag', 'Move the map'],
  ['Setting up', 'Before the battle, tap a unit and then drag it, or several, to a new place. A drag that starts anywhere else moves the map. A second finger puts them back.'],
  ['Grand battle', 'Tap one of your armies or its card, then what the order is about: an enemy army to attack it, Left or Right to go round it, another of yours to support it, open ground to take it, ground behind the army to fall back, the same army to hold. Tap the card twice to fly there. Before the battle, drag an army to move it.'],
  ['Two fingers', 'Drag to rotate and tilt, pinch to zoom'],
  ['First person', 'Select a unit, then tap First person or keep pinching in. One finger turns your head, two also look up and down. Tap the ground or an enemy to order the unit. Exit first person, or pinch out, to leave.'],
  ['Minimap', 'Tap to fly there. The corner button opens the full map.'],
  ['Mouse (this profile)', 'Left drag moves the map, right or middle drag rotates, wheel zooms, click selects and orders'],
];

export interface InputProfile {
  /** True while a finger or mouse button is down on the battlefield (pauses pan inertia). */
  pointersDown(): boolean;
  /** Forget every pointer (the profile was switched). */
  reset(): void;
}

export interface ProfileDeps {
  readonly canvas: HTMLCanvasElement; readonly scene: Scene; readonly camera: BattleCamera;
  readonly session: Session; readonly sel: Selection; readonly hud: Hud; readonly minimap: Minimap;
  readonly prefs: InputPrefs; readonly placer: Placer;
  /** The generals hear a tap first, in a battle that has them (#369). */ generals?(): FieldTaps | null;
  /** The siege of this battle, if it has one (#373). */ readonly siege: () => Siege | null;
}

/** Pixels a finger may move on a unit before it drags it: the engine's own limit for a tap. */
const GRAB_PX = 10;

interface Ptr { x: number; y: number; b: number; type: string; t: number }

export function installDefaultProfile(act: BattleActions, d: ProfileDeps): InputProfile {
  const { canvas, scene, camera, session, sel, hud, minimap, prefs, placer } = d;
  /** With the desktop profile on, the mouse belongs to desktop-profile.ts; touch and pen stay here. */
  const ignored = (pointerType: string | undefined): boolean => pointerType === 'mouse' && prefs.desktop;

  const pressed = guardSecondPress(); // before every other listener, so that they never see the press it stops

  // ---------- battlefield pointer gestures: camera ----------
  const ptrs = new Map<number, Ptr>();
  let lastMid: { x: number; y: number } | null = null, lastDist = 0;
  /** Setting up (#124): the finger that came down on a unit he has selected, and the banner it touched if it was one. */
  let grab: { id: number; x: number; y: number; by: UnitView | null } | null = null;
  /** Before a grand battle (#369): the finger that came down on one of his armies. */
  let army: { id: number; x: number; y: number; on: boolean } | null = null;
  const letGo = (): void => { grab = null; if (placer.active) placer.cancel(); if (army) { army = null; d.generals?.()?.drop(false); } };
  canvas.addEventListener('pointerdown', e => {
    if (ignored(e.pointerType)) return;
    // A primary pointerdown starts a fresh gesture: no other finger or button is down. Anything still
    // in the map lost its pointerup (iOS can drop it when a native scroll, such as the card row, takes
    // the touch). Left there, a ghost entry makes every later one-finger drag rotate and zoom instead
    // of pan (issue #81), so forget it.
    if (e.isPrimary) ptrs.clear();
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button, type: e.pointerType, t: performance.now() });
    try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer may already be gone */ }
    camera.stopMotion(); lastMid = null;
    // A second finger is a camera gesture, whatever the first one had in hand.
    letGo();
    if (ptrs.size === 1 && e.button === 0 && d.generals?.()?.grab(e.clientX, e.clientY)) army = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false };
    if (session.placing && ptrs.size === 1 && e.button === 0) {
      const rc = canvas.getBoundingClientRect(), r = pickAt(scene, camera.cam, session.S, e.clientX - rc.left, e.clientY - rc.top), by = r.point ? null : r.unit ?? null;
      if (placer.holds(e.clientX, e.clientY, by)) grab = { id: e.pointerId, x: e.clientX, y: e.clientY, by };
    }
  });
  canvas.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y, now = performance.now(), dt = Math.max(1, now - p.t) / 1000;
    p.x = e.clientX; p.y = e.clientY; p.t = now;
    if (army?.id === e.pointerId) { army.on ||= Math.hypot(e.clientX - army.x, e.clientY - army.y) > GRAB_PX; if (army.on) d.generals?.()?.drag(e.clientX, e.clientY); return; }
    if (grab?.id === e.pointerId) {
      // Under the threshold it may still be a tap, which selects.
      if (!placer.active && Math.hypot(e.clientX - grab.x, e.clientY - grab.y) > GRAB_PX && !placer.begin(grab.x, grab.y, grab.by)) grab = null;
      placer.move(e.clientX, e.clientY);
      return;
    }
    if (ptrs.size === 1) {
      if (p.type === 'mouse' && p.b !== 0) act.rotate(dx, dy);
      else { act.pan(dx, dy, e.clientX, e.clientY); camera.trackPanVelocity(dx / dt, dy / dt); }
    } else if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()] as [Ptr, Ptr], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, dd = Math.hypot(a.x - b.x, a.y - b.y);
      if (lastMid) { act.rotate(mx - lastMid.x, my - lastMid.y); if (lastDist > 10 && dd > 10) act.zoom(lastDist, dd); }
      lastMid = { x: mx, y: my }; lastDist = dd; camera.stopInertia();
    }
  });
  const ptrEnd = (e: PointerEvent): void => {
    const p = ptrs.get(e.pointerId); ptrs.delete(e.pointerId); lastMid = null;
    if (army?.id === e.pointerId) { const on = army.on && e.type === 'pointerup'; army = null; d.generals?.()?.drop(on); camera.stopInertia(); return; }
    if (p && grab?.id === e.pointerId) { if (e.type === 'pointerup' && placer.active) placer.drop(); letGo(); camera.stopInertia(); return; }
    if (p && performance.now() - p.t > 80) camera.stopInertia();
    if (ptrs.size) camera.stopInertia();
  };
  // Listen on the window, not the canvas, so a pointerup that lands on another element still ends the
  // gesture. Losing pointer capture ends it too.
  window.addEventListener('pointerup', ptrEnd, whileOpen()); window.addEventListener('pointercancel', ptrEnd, whileOpen());
  canvas.addEventListener('lostpointercapture', ptrEnd);
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  // A second finger on a button, a card or the small map puts the held units back too (#124). The first finger is then
  // forgotten, so it does not drag the map away. A browser makes no click of a tap while another finger is down, so the
  // tap is passed on here; should one come after all, it is not counted twice.
  let tap: { id: number; x: number; y: number; on: Element } | null = null, passed: { on: Element; t: number } | null = null;
  window.addEventListener('pointerdown', e => {
    if (!grab || e.pointerId === grab.id || e.target === canvas) return;
    letGo(); ptrs.clear(); lastMid = null;
    if (e.pointerType === 'touch' && !e.isPrimary && e.target instanceof Element && !e.target.closest(':disabled')) tap = { id: e.pointerId, x: e.clientX, y: e.clientY, on: e.target };
  }, whileOpen({ capture: true }));
  const tapEnd = (e: PointerEvent): void => {
    const t = tap; if (t?.id !== e.pointerId) return;
    tap = null;
    if (e.type !== 'pointerup' || Math.hypot(e.clientX - t.x, e.clientY - t.y) > GRAB_PX) return;
    passed = { on: t.on, t: e.timeStamp };
    t.on.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY, detail: 1 }));
  };
  window.addEventListener('pointerup', tapEnd, whileOpen()); window.addEventListener('pointercancel', tapEnd, whileOpen());
  window.addEventListener('click', e => { if (e.isTrusted && passed && e.target === passed.on && e.timeStamp - passed.t < 400) { passed = null; e.stopImmediatePropagation(); } }, whileOpen({ capture: true }));

  // ---------- battlefield taps: selection and orders ----------
  const handleTap = (evt: IMouseEvent, dbl: boolean): void => {
    if (!startShown() && d.generals?.()?.tap(evt.clientX, evt.clientY)) return;
    if (!session.commanding || startShown()) return;
    if (evt.button !== 2 && !dbl && d.siege()?.tap(evt.clientX, evt.clientY)) return;
    const r = pickAt(scene, camera.cam, session.S, scene.pointerX, scene.pointerY, camera.eyeLevel), right = evt.button === 2;
    const u = r.unit;
    const mine = u?.side === session.me;
    if (u && mine && !right && dbl) { act.select(u); act.focus([u]); return; }
    if (u && mine && !right) {
      if (evt.shiftKey || evt.ctrlKey || evt.metaKey) act.toggleSelection(u);
      else if (sel.has(u) && sel.all().every(o => o === u || (u.group && o.group === u.group))) act.selectNone();
      else act.select(u);
      return;
    }
    if (!sel.ready().length) { if (u) act.inspect(u); return; }
    if (u && !mine) { act.attack(u); return; }
    if (r.point) act.move(r.point.x, r.point.z, dbl);
  };
  scene.onPointerObservable.add(pi => {
    if (ignored((pi.event as { pointerType?: string }).pointerType)) return;
    if (pi.type === PointerEventTypes.POINTERTAP) handleTap(pi.event, false);
    else if (pi.type === PointerEventTypes.POINTERDOUBLETAP) handleTap(pi.event, true);
  });

  // ---------- unit cards: tap toggles, double-tap selects and flies there ----------
  const lastTap = new WeakMap<Element, number>();
  $('cards').addEventListener('click', e => {
    const el = (e.target as Element | null)?.closest('.card');
    const u = el ? hud.unitOfCard(el) : undefined;
    if (!el || !u) return;
    if (!SIM.active(u)) return;
    const now = performance.now(), lt = lastTap.get(el) ?? 0;
    if (lt && now - lt < 450) { lastTap.set(el, 0); act.addToSelection(u); act.focus([u]); return; }
    lastTap.set(el, now); act.toggleSelection(u);
  });

  // ---------- order buttons ----------
  const on = (id: string, f: () => void): void => { $(id).onclick = f; };
  on('oHalt', act.halt); on('oRun', act.toggleRun); on('oGuard', act.toggleGuard); on('oLoose', act.toggleLoose);
  on('oTest', act.toggleTestudo); on('oWall', act.toggleShieldWall); on('oPhx', act.togglePhalanx); on('oFire', act.toggleFireAtWill); on('oSkirm', act.toggleSkirmish);
  on('oRally', act.rally); on('oWave', act.nextWave); on('oWide', act.wider); on('oDeep', act.deeper); on('oTL', act.turnLeft); on('oTR', act.turnRight);
  on('oForm', act.toggleFormationMenu); on('fClose', act.closeFormationMenu);
  for (const b of document.querySelectorAll<HTMLElement>('[data-pre]')) b.onclick = () => act.applyFormation(b.dataset.pre ?? '', b.textContent ?? '');
  on('oGroup', act.toggleGroup); on('oAll', act.selectAll); on('oNone', act.selectNone); on('oFocus', act.focusSelection); on('oFpv', act.toggleFirstPerson); on('fpExit', act.leaveFirstPerson); on('oAuto', act.toggleAuto);
  for (const b of document.querySelectorAll<HTMLElement>('[data-sp]')) b.onclick = () => act.setSpeed(Number(b.dataset.sp));

  // ---------- overlays ----------
  // These change what lies under the finger or the cursor, so the second half of a double press must not count.
  const turnsPage = (id: string, f: () => void): void => { $(id).onclick = e => { pressed(e); f(); }; };
  turnsPage('bBegin', () => act.begin(false)); turnsPage('bSetup', act.setUp); turnsPage('sBegin', () => act.begin(false)); turnsPage('bWatch', () => act.begin(true)); on('sReset', act.resetLayout);
  on('bKeep', act.closeEndScreen); on('bAgain', () => { act.closeEndScreen(); act.restart(); }); on('restart', act.restart);

  // ---------- minimap: tap to fly there; the corner button opens the full map ----------
  const mapTap = (cv: HTMLCanvasElement, e: PointerEvent, close: boolean): void => {
    const [x, z] = minimap.toWorld(cv, e.clientX, e.clientY); act.jumpTo(x, z);
    if (close) act.closeFullMap();
  };
  const mmc = $canvas('mmc'), mmBigC = $canvas('mmBigC'), mmOv = $('mmOv');
  mmc.addEventListener('pointerdown', e => { e.stopPropagation(); mapTap(mmc, e, false); });
  mmBigC.addEventListener('pointerdown', e => { e.stopPropagation(); mapTap(mmBigC, e, true); });
  on('mmBig', act.openFullMap); on('mmClose', act.closeFullMap);
  mmOv.addEventListener('pointerdown', e => { if (e.target === mmOv) act.closeFullMap(); });

  return {
    pointersDown: () => ptrs.size > 0,
    reset() { ptrs.clear(); lastMid = null; letGo(); },
  };
}

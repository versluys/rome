// Every battle action the player can take, defined once. Input profiles (the touch-first default
// in default-profile.ts now, a desktop mouse-and-keyboard profile later, issue #62) only map
// gestures, keys and buttons to these calls. Orders reach the sim only through SIM's order functions.
import { SIM } from '../../sim';
import type { BattleCamera } from '../camera/camera';
import type { Hud } from '../hud/hud';
import type { Minimap } from '../hud/minimap';
import { hideEnd, hideStart, showStart } from '../hud/overlays';
import type { OrderMarker } from '../scene/marker';
import type { Selection } from '../selection';
import type { Session } from '../session';
import type { UnitView } from '../sim-view';
import type { Armies } from '../soldiers/armies';
import type { Banners } from '../soldiers/banners';

export interface BattleActions {
  // Selection
  /** Select only this unit (and its group). */ select(u: UnitView): void;
  /** Add a unit (and its group) to the selection. */ addToSelection(u: UnitView): void;
  /** Add the unit if it is not selected, remove it if it is. */ toggleSelection(u: UnitView): void;
  /** Select every ready unit of the player's army. */ selectAll(): void;
  selectNone(): void;
  /** Show a unit's name, men and morale without selecting it. */ inspect(u: UnitView): void;

  // Orders to the selected units that can take them
  move(x: number, z: number, run: boolean): void;
  attack(target: UnitView): void;
  halt(): void;
  toggleRun(): void;
  toggleGuard(): void;
  toggleLoose(): void;
  toggleTestudo(): void;
  toggleShieldWall(): void;
  toggleFireAtWill(): void;
  toggleSkirmish(): void;
  wider(): void;
  deeper(): void;
  turnLeft(): void;
  turnRight(): void;
  toggleFormationMenu(): void;
  closeFormationMenu(): void;
  /** Apply a formation preset ('line', 'double', 'missiles'); label is shown as a toast. */ applyFormation(kind: string, label: string): void;
  toggleGroup(): void;
  /** The captain rallies routing units near him. */ rally(): void;
  /** Hand the player's army to the AI, or take it back. */ toggleAuto(): void;

  // Camera
  /** Fly to frame these units. */ focus(units: readonly UnitView[]): void;
  /** Fly to the selected ready units, or to all selected if none is ready. */ focusSelection(): void;
  /** Fly to a ground point, keeping distance and heading. */ jumpTo(x: number, z: number): void;
  /** Pan by a screen drag in CSS pixels; with a pointer position the ground stays under it. */ pan(dx: number, dy: number, cx?: number, cy?: number): void;
  /** Rotate (dx) and tilt (dy) by a screen drag in pixels. */ rotate(dx: number, dy: number): void;
  /** Zoom as a pinch whose span went from `from` to `to` pixels: wider means closer. */ zoom(from: number, to: number): void;
  /** Turn the view at rate radians per second for dt seconds. */ spin(rate: number, dt: number): void;
  /** Move the view forward (f) and right (r), each -1..1, for dt seconds. */ strafe(f: number, r: number, dt: number): void;

  // Battle flow
  setSpeed(v: number): void;
  togglePause(): void;
  begin(auto: boolean): void;
  restart(): void;
  openFullMap(): void;
  closeFullMap(): void;
  toggleFullMap(): void;
  closeEndScreen(): void;
}

export interface ActionDeps {
  readonly session: Session; readonly sel: Selection; readonly hud: Hud; readonly camera: BattleCamera;
  readonly minimap: Minimap; readonly marker: OrderMarker; readonly armies: Armies; readonly banners: Banners;
}

export function createActions(d: ActionDeps): BattleActions {
  const { session, sel, hud, camera, minimap, marker } = d;
  const ready = () => sel.ready();
  const refresh = () => hud.refreshSel();
  const a: BattleActions = {
    select(u) { sel.clear(); sel.add(u); refresh(); },
    addToSelection(u) { sel.add(u); refresh(); },
    toggleSelection(u) { if (sel.has(u)) sel.remove(u); else sel.add(u); refresh(); },
    selectAll() { sel.clear(); session.S.units.filter(u => u.side === 0 && u.state === 'ready').forEach(u => sel.addOnly(u)); refresh(); },
    selectNone() { sel.clear(); refresh(); },
    inspect(u) { hud.toast(`${u.name}: ${u.n} men, ${u.mlabel}`); },

    move(x, z, run) { SIM.orderMove(ready(), x, z, run); marker.show(x, z, false); },
    attack(target) { SIM.orderAttack(ready(), target); marker.show(target.mx, target.mz, true); hud.toast(`Attack ${target.name}`); },
    halt() { SIM.orderHalt(ready()); },
    toggleRun() { const us = ready(); SIM.setRun(us, !us.every(u => u.runToggle)); refresh(); },
    toggleGuard() { const us = ready(); SIM.setGuard(us, !us.every(u => u.guard)); refresh(); },
    toggleLoose() { const us = ready().filter(u => u.T.cls !== 'cap'); SIM.setLoose(us, !us.every(u => u.loose && u.form === 'normal')); refresh(); },
    toggleTestudo() { const us = ready().filter(u => u.T.special === 'testudo'); SIM.setSpecial(us, !us.every(u => u.form === 'testudo')); refresh(); },
    toggleShieldWall() { const us = ready().filter(u => u.T.special === 'wall'); SIM.setSpecial(us, !us.every(u => u.form === 'wall')); refresh(); },
    toggleFireAtWill() { const us = ready().filter(u => u.T.mis); SIM.setFire(us, !us.every(u => u.fireAtWill)); refresh(); },
    toggleSkirmish() { const us = ready().filter(u => u.T.mis); SIM.setSkirm(us, !us.every(u => u.skirmish)); refresh(); },
    wider() { SIM.setWidth(ready(), 4); },
    deeper() { SIM.setWidth(ready(), -4); },
    turnLeft() { SIM.turnUnits(ready(), -Math.PI / 4); },
    turnRight() { SIM.turnUnits(ready(), Math.PI / 4); },
    toggleFormationMenu() { hud.toggleFormationMenu(); },
    closeFormationMenu() { hud.closeFormationMenu(); },
    applyFormation(kind, label) { SIM.applyPreset(ready(), kind); hud.closeFormationMenu(); hud.toast(label); },
    toggleGroup() { const g = SIM.setGroup(ready()); hud.toast(g ? 'Grouped: they now move together' : 'Ungrouped'); refresh(); hud.update(); },
    rally() { SIM.captainRally(0); hud.refreshRally(); },
    toggleAuto() { const S = session.S; SIM.setAI(0, !S.aiSides[0]); refresh(); hud.toast(session.S.aiSides[0] ? 'The AI now commands your army' : 'You have command'); },

    focus(units) { camera.focusUnits(units); },
    focusSelection() { camera.focusUnits(ready().length ? ready() : sel.all()); },
    jumpTo(x, z) { camera.flyTo(x, z); },
    pan(dx, dy, cx, cy) { camera.pan(dx, dy, cx, cy); },
    rotate(dx, dy) { camera.rotate(dx, dy); },
    zoom(from, to) { camera.setRadius(camera.radius * from / to); },
    spin(rate, dt) { camera.spin(rate, dt); },
    strafe(f, r, dt) { camera.strafe(f, r, dt); },

    setSpeed(v) { session.speed = v; hud.showSpeed(v); },
    togglePause() { a.setSpeed(session.speed ? 0 : 1); },
    begin(auto) { SIM.setAI(0, auto); SIM.start(); hideStart(); a.setSpeed(1); refresh(); hud.toast(auto ? 'Watching the AI fight' : 'Select a unit, then tap where it should go'); },
    restart() {
      session.reinit(); sel.clear(); hud.reset();
      d.armies.rebuild(session.S, d.banners); hud.buildCards(); refresh(); hud.update(); a.setSpeed(1);
      camera.reset();
      showStart();
    },
    openFullMap() { minimap.openFull(); },
    closeFullMap() { minimap.closeFull(); },
    toggleFullMap() { minimap.toggleFull(); },
    closeEndScreen() { hideEnd(); },
  };
  return a;
}

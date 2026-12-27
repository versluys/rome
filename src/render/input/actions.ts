// Every battle action the player can take, defined once. Input profiles (touch in default-profile.ts,
// mouse in desktop-profile.ts, keys in keyboard.ts) only map gestures, keys and buttons to these
// calls. Orders reach the sim only through SIM's order functions, which log them with their tick.
// Selection, control groups, the camera and the HUD are view state and never enter the order log.
import { SIM } from '../../sim';
import type { BattleCamera } from '../camera/camera';
import { ZoomPush } from '../camera/viewpoint';
import type { Hud } from '../hud/hud';
import { eliteWords, stateWords } from '../hud/elite-mark';
import { kitWords } from '../hud/kit-marks';
import { waveOf, waveSaid } from '../hud/wave';
import type { Minimap } from '../hud/minimap';
import { hideEnd, hideStart, showStart } from '../hud/overlays';
import type { OrderMarker } from '../scene/marker';
import type { Selection } from '../selection';
import type { Session } from '../session';
import { bannerHolder, type UnitView } from '../sim-view';
import type { Armies } from '../soldiers/armies';
import type { Banners } from '../soldiers/banners';
import { angleTo, type Placement } from './formation-drag';
import { outlineOf, seatShift, spotOf, touches, within, type Spot } from './placing';
import { OUTSIDE, simPlaces } from './placer';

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
  /** Attack at the run from the start (a double click on an enemy), instead of walking up and running only the last stretch. */ charge(target: UnitView): void;
  /** Turn each selected unit to face the spot, where it stands (or where it is marching to). */ faceToward(x: number, z: number): void;
  halt(): void;
  toggleRun(): void;
  toggleGuard(): void;
  toggleLoose(): void;
  toggleTestudo(): void;
  toggleShieldWall(): void;
  togglePhalanx(): void;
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
  /** At a gate, tired units out and fresh ones in (#319). Goes by the whole army, not the selection. */ nextWave(): void;
  /** Hand the player's army to the AI, or take it back. */ toggleAuto(): void;
  /** Testudo, shield wall or phalanx, whichever the selected units can form. */ toggleSpecial(): void;
  /** Send each unit to its placement from a right-drag: move, turn to face, set its front rank. */ deploy(ps: readonly Placement[], run: boolean): void;

  // Setting up the army before the battle (#124). Then every order above that places or shapes a unit shows at once.
  /** Close the first card and let the player place his units inside his zone. */ setUp(): void;
  /** Stand each unit on its spot, at once. */ place(spots: readonly Spot[]): void;
  /** Back to the layout the army came with. */ resetLayout(): void;

  // Selection helpers for the mouse and keyboard
  /** Select these units (a drag box); with add, keep the current selection too. */ selectUnits(units: readonly UnitView[], add: boolean): void;
  /** Remember the selection as control group n (1 to 9). */ saveGroup(n: number): void;
  /** Select control group n, or the units grouped as n if none is saved; a second call within half a second also flies the camera there. */ recallGroup(n: number): void;
  /** Select the next (dir 1) or previous (dir -1) ready unit of the army and fly there. */ cycleUnit(dir: 1 | -1): void;

  // Camera
  /** Fly to frame these units. */ focus(units: readonly UnitView[]): void;
  /** Fly to the selected ready units, or to all selected if none is ready. */ focusSelection(): void;
  /** Fly to a ground point, keeping distance and heading. */ jumpTo(x: number, z: number): void;
  /** Pan by a screen drag in CSS pixels; with a pointer position the ground stays under it. */ pan(dx: number, dy: number, cx?: number, cy?: number): void;
  /** Rotate (dx) and tilt (dy) by a screen drag in pixels. */ rotate(dx: number, dy: number): void;
  /** Zoom as a pinch whose span went from `from` to `to` pixels: wider means closer. */ zoom(from: number, to: number): void;
  /** Turn the view at rate radians per second for dt seconds. */ spin(rate: number, dt: number): void;
  /** Move the view forward (f) and right (r), each -1..1, for dt seconds. */ strafe(f: number, r: number, dt: number): void;
  /** Zoom by a factor toward a client pixel (the desktop wheel). */ zoomAt(factor: number, cx: number, cy: number): void;
  /** Back to the start-of-battle view. */ resetCamera(): void;
  /** Stand at eye level inside the selected unit, or go back to the drone view (#227). */ toggleFirstPerson(): void;
  /** Back to the drone view, over the unit. */ leaveFirstPerson(): void;

  // Battle flow
  setSpeed(v: number): void;
  /** One step up or down through 1x, 2x and 4x; up from pause resumes at 1x. */ speedStep(dir: 1 | -1): void;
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
  /** The player begins (true) or ends (false) setting up his army (#124). */ placing?(on: boolean): void;
  /** The player has sent units to these spots: show what stands in their way there (#229). */ ordered?(spots: readonly { readonly x: number; readonly z: number }[]): void;
}

const SPEEDS = [1, 2, 4];
/** How near an enemy a click counts as meant for him, pixels. */
const FOE_PX = 22;

/** The sim knows where this player may set up his army (#124). */
export const canSetUp = (session: Pick<Session, 'S' | 'me'>): boolean => !!SIM.placeAt && !!SIM.orderPlace && !!session.S.zones?.[session.me];

export function createActions(d: ActionDeps): BattleActions {
  const { session, sel, hud, camera, minimap, marker } = d;
  const ready = () => sel.ready();
  const refresh = () => hud.refreshSel();
  // Control groups: view state only, forgotten on restart.
  const groups = new Map<number, UnitView[]>();
  let lastRecall = { n: 0, t: 0 };
  // Zooming in past the closest drone view goes into first person; zooming out leaves it (#227).
  const pushIn = new ZoomPush(), pushOut = new ZoomPush();
  /** The selected unit to stand in: one that can fight on, nearest the middle of the view. */
  const toRide = (): UnitView | undefined => {
    const us = sel.all().filter(u => SIM.active(u) && u.n > 0), able = us.filter(u => u.state === 'ready'), t = camera.cam.target;
    const far = (u: UnitView): number => (u.mx - t.x) ** 2 + (u.mz - t.z) ** 2;
    return (able.length ? able : us).sort((p, q) => far(p) - far(q))[0];
  };
  /** Take a zoom step for first person. True if it was used up. */
  const zoomThrough = (factor: number): boolean => {
    const now = performance.now();
    if (camera.riding) { if (pushOut.push(factor, now)) a.leaveFirstPerson(); return true; }
    if (camera.closest && factor < 1 && session.S.started && toRide()) { if (pushIn.push(1 / factor, now)) a.toggleFirstPerson(); return true; }
    return false;
  };
  /**
   * Setting up (#124): whether a spot on the ground is so near an enemy on the screen that the player pointed at him. Seen
   * from his own lines a whole unit is a few pixels high, so most clicks meant for it land between or behind its men.
   */
  const atFoe = (x: number, z: number): boolean => {
    const p = camera.project(x, SIM.H(x, z), z);
    return !!p && touches(function* () { for (const s of session.S.soldiers) if (s.alive && s.side !== session.me) { const y = SIM.H(s.x, s.z); yield camera.project(s.x, y, s.z); yield camera.project(s.x, y + 1.8, s.z); } }(), p[0], p[1], FOE_PX);
  };
  const setPlacing = (on: boolean): void => { if (session.placing === on) return; session.placing = on; d.placing?.(on); };
  const a: BattleActions = {
    select(u) { sel.clear(); sel.add(u); refresh(); },
    addToSelection(u) { sel.add(u); refresh(); },
    toggleSelection(u) { if (sel.has(u)) sel.remove(u); else sel.add(u); refresh(); },
    selectAll() { sel.clear(); session.S.units.filter(u => u.side === session.me && u.state === 'ready').forEach(u => sel.addOnly(u)); refresh(); },
    selectNone() { sel.clear(); refresh(); },
    inspect(u) { const now = [eliteWords(u.T), stateWords(u), kitWords(u.kit)].filter(Boolean).join(', '); hud.toast(`${u.name}: ${u.n} men, ${now}`); },

    move(x, z, run) {
      const us = ready(); if (!us.length) return;
      if (session.placing) {
        // A click has no preview to show where the units will end up, so outside the zone it does nothing but say so.
        const zone = session.S.zones?.[session.me], at = us.map(spotOf); if (!zone) return;
        if (!within(session.mayStand, x, z)) { if (!atFoe(x, z)) hud.toast(OUTSIDE); return; }
        const mid = (k: 'x' | 'z'): number => at.reduce((s, p) => s + p[k], 0) / at.length;
        a.place(seatShift(at, x - mid('x'), z - mid('z'), zone, simPlaces(session)));
        return;
      }
      SIM.orderMove(us, x, z, run); marker.show(x, z, false); d.ordered?.([{ x, z }]);
    },
    attack(target) {
      const us = ready(); if (!us.length) return;
      if (session.placing) { a.inspect(target); return; }
      SIM.orderAttack(us, target); marker.show(target.mx, target.mz, true); hud.toast(`Attack ${target.name}`);
    },
    charge(target) {
      const us = ready(); if (!us.length || !SIM.active(target) || session.placing) return;
      // Two existing orders in the same tick: a move at the run sets the units running, and the attack
      // that replaces it keeps their pace (orderAttack leaves running alone). Units already in melee
      // skip the move, which would pull them out of the fight first.
      const free = us.filter(u => !u.engaged && u.side !== target.side);
      if (free.length) SIM.orderMove(free, target.mx, target.mz, true);
      SIM.orderAttack(us, target); marker.show(target.mx, target.mz, true); hud.toast(`Charge ${target.name}`);
    },
    faceToward(x, z) {
      let n = 0;
      for (const u of ready()) {
        // An attack order steers the unit's facing every tick, so a turn would be lost: leave those alone.
        if (u.order.kind === 'attack') continue;
        const mv = u.order.kind === 'move' ? u.order : null;
        const dx = x - (mv?.x ?? u.mx), dz = z - (mv?.z ?? u.mz);
        if (dx * dx + dz * dz < 1) continue;
        const da = angleTo(u.ta, Math.atan2(dx, dz));
        if (Math.abs(da) > 1e-3) { SIM.turnUnits([u], da); n++; }
      }
      if (n) hud.toast('Turn to face');
    },
    halt() { const us = ready(); if (us.length && !session.placing) SIM.orderHalt(us); },
    toggleRun() { const us = ready(); if (!us.length) return; SIM.setRun(us, !us.every(u => u.runToggle)); refresh(); },
    toggleGuard() { const us = ready(); if (!us.length) return; SIM.setGuard(us, !us.every(u => u.guard)); refresh(); },
    toggleLoose() { const us = ready().filter(u => u.T.cls !== 'cap'); if (!us.length) return; SIM.setLoose(us, !us.every(u => u.loose && u.form === 'normal')); refresh(); },
    toggleTestudo() { const us = ready().filter(u => u.T.special === 'testudo'); if (!us.length) return; SIM.setSpecial(us, !us.every(u => u.form === 'testudo')); refresh(); },
    toggleShieldWall() { const us = ready().filter(u => u.T.special === 'wall'); if (!us.length) return; SIM.setSpecial(us, !us.every(u => u.form === 'wall')); refresh(); },
    togglePhalanx() { const us = ready().filter(u => u.T.special === 'phalanx'); if (!us.length) return; SIM.setSpecial(us, !us.every(u => u.form === 'phalanx')); refresh(); },
    toggleFireAtWill() { const us = ready().filter(u => u.T.mis); if (!us.length) return; SIM.setFire(us, !us.every(u => u.fireAtWill)); refresh(); },
    toggleSkirmish() { const us = ready().filter(u => u.T.mis); if (!us.length) return; SIM.setSkirm(us, !us.every(u => u.skirmish)); refresh(); },
    wider() { const us = ready(); if (us.length) SIM.setWidth(us, 4); },
    deeper() { const us = ready(); if (us.length) SIM.setWidth(us, -4); },
    turnLeft() { const us = ready(); if (us.length) SIM.turnUnits(us, -Math.PI / 4); },
    turnRight() { const us = ready(); if (us.length) SIM.turnUnits(us, Math.PI / 4); },
    toggleFormationMenu() { hud.toggleFormationMenu(); },
    closeFormationMenu() { hud.closeFormationMenu(); },
    applyFormation(kind, label) { const us = ready(); if (us.length) SIM.applyPreset(us, kind); hud.closeFormationMenu(); hud.toast(label); },
    toggleGroup() { const us = ready(); if (!us.length) return; const g = SIM.setGroup(us); hud.toast(g ? 'Grouped' : 'Ungrouped'); refresh(); hud.update(); },
    rally() {
      // The same conditions under which the Rally button is enabled, so a hotkey never logs an order that cannot act.
      const S = session.S, me = session.me, cu = S.captain[me];
      if (!cu || cu.state !== 'ready' || !bannerHolder(cu) || S.rallyCd[me] > 0 || session.placing) return;
      SIM.captainRally(me); hud.refreshRally();
    },
    nextWave() {
      const w = waveOf(SIM, session.me); if (!w) return;
      SIM.orderNextWave?.(session.S.units.filter(u => u.side === session.me)); hud.toast(waveSaid(w)); hud.refreshWave();
    },
    toggleAuto() { if (session.placing) return; const me = session.me; SIM.setAI(me, !session.S.aiSides[me]); refresh(); hud.toast(session.S.aiSides[me] ? 'The AI now commands your army' : 'You have command'); },
    toggleSpecial() {
      const us = ready();
      if (us.some(u => u.T.special === 'testudo')) a.toggleTestudo();
      if (us.some(u => u.T.special === 'wall')) a.toggleShieldWall();
      if (us.some(u => u.T.special === 'phalanx')) a.togglePhalanx();
    },
    deploy(ps, run) {
      const byId = new Map(ready().map(u => [u.id, u]));
      for (const p of ps) {
        const u = byId.get(p.id); if (!u) continue;
        if (session.placing) { SIM.orderPlace?.(u, p.x, p.z, p.face, p.files); continue; }
        const files = u.curFiles || u.files;
        if (p.files !== files) SIM.setWidth([u], p.files - files);
        SIM.orderMove([u], p.x, p.z, run);
        // orderMove faces the unit along its path; turn it the rest of the way (read after the order).
        const da = angleTo(u.ta, p.face);
        if (Math.abs(da) > 1e-3) SIM.turnUnits([u], da);
      }
      if (ps.length && !session.placing) { const m = ps[Math.floor(ps.length / 2)]!; marker.show(m.x, m.z, false); d.ordered?.(ps); }
      refresh();
    },

    setUp() {
      const S = session.S; if (S.started || !canSetUp(session)) return;
      const mine = S.units.filter(u => u.side === session.me), mean = (k: 'cx' | 'cz'): number => mine.reduce((s, u) => s + u[k], 0) / mine.length;
      session.mayStand = outlineOf(S.zones![session.me], S.walls, { x: mean('cx'), z: mean('cz') });
      hideStart(); setPlacing(true); refresh(); hud.update();
    },
    place(spots) {
      if (!session.placing) return;
      const byId = new Map(ready().map(u => [u.id, u]));
      for (const p of spots) { const u = byId.get(p.id); if (u && Math.hypot(p.x - u.cx, p.z - u.cz) > 0.05) SIM.orderPlace?.(u, p.x, p.z); }
      refresh();
    },
    resetLayout() {
      if (!session.placing) return;
      session.resetLayout(); sel.follow(session.S.units);
      for (const [n, us] of groups) groups.set(n, us.map(u => session.S.units[u.id]!));
      d.armies.rebuild(session.S, d.banners); hud.buildCards(); refresh(); hud.update();
    },

    selectUnits(units, add) {
      if (!add) sel.clear();
      for (const u of units) sel.add(u);
      refresh();
    },
    saveGroup(n) {
      const us = sel.all(); if (!us.length) { hud.toast('No units selected to save'); return; }
      groups.set(n, us); hud.toast(`Saved as group ${n}`);
    },
    recallGroup(n) {
      const us = (groups.get(n) ?? session.S.units.filter(u => u.side === session.me && u.group === n)).filter(u => SIM.active(u)); // none saved under it: the units that G has grouped as this number
      if (!us.length) { hud.toast(`Group ${n} is empty`); return; }
      sel.clear(); for (const u of us) sel.addOnly(u); refresh();
      const now = performance.now();
      if (lastRecall.n === n && now - lastRecall.t < 500) a.focus(us);
      lastRecall = { n, t: now };
    },
    cycleUnit(dir) {
      const us = session.S.units.filter(u => u.side === session.me && u.state === 'ready');
      if (!us.length) return;
      const cur = sel.all()[0], i = cur ? us.indexOf(cur) : -1;
      const next = us[((i < 0 ? (dir > 0 ? -1 : 0) : i) + dir + us.length) % us.length]!;
      sel.clear(); sel.add(next); refresh(); a.focus([next]);
    },

    focus(units) { camera.focusUnits(units); },
    focusSelection() { camera.focusUnits(ready().length ? ready() : sel.all()); },
    jumpTo(x, z) { camera.flyTo(x, z); },
    pan(dx, dy, cx, cy) { camera.pan(dx, dy, cx, cy); },
    rotate(dx, dy) { camera.rotate(dx, dy); },
    zoom(from, to) { if (!zoomThrough(from / to)) camera.setRadius(camera.radius * from / to); },
    spin(rate, dt) { camera.spin(rate, dt); },
    strafe(f, r, dt) { camera.strafe(f, r, dt); },
    zoomAt(factor, cx, cy) { if (zoomThrough(factor)) return; camera.stopMotion(); camera.zoomAt(factor, cx, cy); },
    resetCamera() { camera.stopMotion(); camera.reset(); },
    toggleFirstPerson() {
      if (camera.riding) { a.leaveFirstPerson(); return; }
      if (!session.S.started) return;
      const u = toRide();
      if (!u) { hud.toast('Select a unit first'); return; }
      camera.enterFirstPerson(u);
    },
    leaveFirstPerson() { camera.leaveFirstPerson(); },

    setSpeed(v) { session.speed = v; hud.showSpeed(v); },
    togglePause() { if (!session.placing) a.setSpeed(session.speed ? 0 : 1); },
    speedStep(dir) {
      if (session.placing) return;
      const i = SPEEDS.indexOf(session.speed);
      if (session.speed === 0) a.setSpeed(1);
      else a.setSpeed(SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, (i < 0 ? 0 : i) + dir))]!);
      hud.toast(`Speed ${session.speed}x`);
    },
    begin(watch) {
      const auto = watch || (!!session.setup.grand && !session.S.commands?.[session.me].length); // a grand battle whose sim knows no generals is on Auto until he takes over (#369)
      setPlacing(false);
      SIM.setAI(session.me, auto);
      // The sim gives side 1 to the AI unless told otherwise. When that is the player's, the AI takes side 0.
      if (session.me === 1) SIM.setAI(0, true);
      SIM.start(); hideStart(); a.setSpeed(1); refresh(); if (auto) hud.toast(watch ? 'Watching the AI fight' : 'The AI now commands your army');
    },
    restart() {
      setPlacing(false);
      session.reinit(); sel.clear(); groups.clear(); hud.reset();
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

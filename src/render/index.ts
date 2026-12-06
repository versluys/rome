// Battle view: builds the scene, camera, soldiers, HUD and input, then runs the frame loop.
// Owned by the Render / UI agent. Talks to the simulation only through src/sim/index.ts.
//
// Layout:
//   scene/     engine, lights, terrain, trees, mesh helpers, order marker
//   camera/    the orbit camera and its movement (no input handling)
//   soldiers/  thin-instance soldiers, corpses, missiles, banners
//   hud/       bars, cards, order buttons, log, toast, minimap, start and end screens
//   input/     battle actions defined once (actions.ts) and the input profile that maps to them
import { SIM } from '../sim';
import { $, $canvas } from './dom';
import { createEngine, createLights, createScene } from './scene/scene';
import { buildTerrain, buildTrees } from './scene/terrain';
import { createMeshKit } from './scene/mesh-kit';
import { OrderMarker } from './scene/marker';
import { BattleCamera } from './camera/camera';
import { Armies } from './soldiers/armies';
import { Banners } from './soldiers/banners';
import { Hud } from './hud/hud';
import { Minimap } from './hud/minimap';
import { showEnd, showStart } from './hud/overlays';
import { createActions } from './input/actions';
import { installDefaultProfile } from './input/default-profile';
import { Selection } from './selection';
import { Session } from './session';

export function startBattleView(): void {
  const H = SIM.H, active = SIM.active;
  const session = new Session();
  const state = () => session.S;

  const canvas = $canvas('c');
  const engine = createEngine(canvas);
  const scene = createScene(engine);
  const camera = new BattleCamera(scene, canvas, H, active);
  createLights(scene);

  buildTerrain(scene, H);
  const kit = createMeshKit(scene);
  buildTrees(kit, H);
  const armies = new Armies(kit, H);

  const sel = new Selection(state, active);
  const banners = new Banners(scene, u => sel.has(u));
  const marker = new OrderMarker(scene, H);
  const hud = new Hud(state, sel);
  const minimap = new Minimap(state, sel, () => camera.footprint());

  const actions = createActions({ session, sel, hud, camera, minimap, marker, armies, banners });
  const input = installDefaultProfile(actions, { canvas, scene, camera, session, sel, hud, minimap });

  // ---------- frame loop ----------
  let acc = 0, hudT = 0;
  scene.onBeforeRenderObservable.add(() => {
    const S = session.S, dt = Math.min(engine.getDeltaTime() / 1000, 0.1);
    if (S.started && session.speed > 0) {
      acc += dt * session.speed; let k = 0;
      while (acc >= SIM.DT && k < 10) { SIM.step(SIM.DT); acc -= SIM.DT; k++; }
      if (k >= 10) acc = 0;
    }
    input.frame(dt); camera.step(dt, input.pointersDown()); camera.clampTarget();
    armies.frame(S);
    banners.frame(H, active, camera.radius);
    marker.frame(dt);
    hud.frame(dt);
    hudT -= dt; if (hudT <= 0) { hudT = 0.2; hud.update(); minimap.place(); }
    minimap.frame(dt);
    if (S.over && !session.endShown) {
      if (session.overAt < 0) session.overAt = S.t;
      if (S.t - session.overAt > 3 || session.speed === 0) { session.endShown = true; showEnd(S); }
    }
  });

  armies.rebuild(session.S, banners); hud.buildCards(); hud.refreshSel(); hud.update();
  engine.runRenderLoop(() => scene.render());
  window.addEventListener('resize', () => { engine.resize(); camera.fitFov(); minimap.place(); });
  $('loading').remove(); showStart();

  // Hook for QA scripts (scripts/qa/visual.ts) and debugging in the browser console.
  (window as unknown as { __battle: unknown }).__battle = {
    get S() { return session.S; }, scene, cam: camera.cam, SIM, setSpeed: actions.setSpeed, begin: actions.begin,
  };
}

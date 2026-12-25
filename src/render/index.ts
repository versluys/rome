// Battle view: builds the scene, camera, soldiers, HUD and input, then runs the frame loop.
// Owned by the Render / UI agent. Talks to the simulation only through src/sim/index.ts.
//
// Layout:
//   scene/     engine, lights, terrain, trees, a city's walls, mesh helpers, order marker
//   camera/    the orbit camera and its movement (no input handling)
//   soldiers/  thin-instance soldiers, corpses, missiles, banners
//   hud/       bars, cards, order buttons, log, toast, minimap, start and end screens
//   input/     battle actions defined once (actions.ts) and the profiles that map devices to them:
//              touch (default-profile.ts), mouse (desktop-profile.ts), keys (keyboard.ts)
//   page/      the HTML and styles, put on the page when a battle opens and taken away when it closes
//   setup.ts   armies, sides and colors: the sandbox's, or a campaign battle's (campaign/fight.ts)
import { SIM } from '../sim';
import { h } from '../ui/aar/dom';
import { mark } from '../ui/tip';
import { $, $canvas } from './dom';
import { createEngine, createLights, createScene } from './scene/scene';
import { buildTerrain, buildTrees } from './scene/terrain';
import { createMeshKit } from './scene/mesh-kit';
import { buildCity } from './scene/walls';
import { OrderMarker } from './scene/marker';
import { BattleCamera } from './camera/camera';
import { CLEAR_FOOT, CLEAR_SADDLE } from './camera/first-person';
import { Armies } from './soldiers/armies';
import { figuresOf } from './soldiers/figures';
import { loadTroops } from './style/troops/load';
import { Banners } from './soldiers/banners';
import { Hud } from './hud/hud';
import { applySideCss, dressSides } from './hud/faction-colors';
import { Minimap } from './hud/minimap';
import { offerKeepWatching, showEnd, showStart, type BattleEnd } from './hud/overlays';
import { createActions } from './input/actions';
import { installDefaultProfile } from './input/default-profile';
import { installDesktopProfile } from './input/desktop-profile';
import { HelpOverlay } from './input/help';
import { installKeyboard, labelButtons } from './input/keyboard';
import { InputPrefs } from './input/prefs';
import { startShown } from './hud/overlays';
import { battlePage, closeBattlePage, mountBattlePage, whileOpen } from './page';
import { Selection } from './selection';
import { Session } from './session';
import { joinSound } from './sound';
import { SANDBOX, type BattleSetup } from './setup';
import { resultOf } from './campaign/outcome';
import { lockOrdersDuringReplay, ReplayMode } from './replay-mode';

/** Banner size in first person, as a drone distance: big enough to read across the field. */
const EYE_BANNERS = 110;

export interface BattleView {
  /** Stop drawing, stepping and input, and hide, while a menu covers the battle. */
  pause(on: boolean): void;
  /** Take the battle off the page and free it. */
  close(): void;
}

/** Opens a battle: the sandbox's at `/`, or the one a campaign gives it. */
export async function startBattleView(setup: BattleSetup = SANDBOX): Promise<BattleView> {
  mountBattlePage();
  const page = battlePage(), { me, campaign } = setup;
  if (campaign) dressForCampaign(setup);
  offerKeepWatching(!campaign);
  // The baked figures (#201) of the units that fight, and no others (#319). Without them the battle runs with the box figures.
  const baked = await loadTroops(figuresOf(setup.config().armies ?? SIM.ARMIES, setup.factions, SIM.TYPES));
  if (page.gone.aborted) return { pause: () => undefined, close: () => undefined }; // closed while they loaded
  dressSides(setup.factions);
  applySideCss(me); // faction colors from src/render/style/ for the page and the battle log
  const H = SIM.H, active = SIM.active;
  const session = new Session(setup);
  const state = () => session.S;

  const canvas = $canvas('c');
  const engine = createEngine(canvas);
  const scene = createScene(engine);
  const camera = new BattleCamera(scene, canvas, H, active, me, session.S.walls.length > 0);
  createLights(scene);

  buildTerrain(scene, H);
  const kit = createMeshKit(scene);
  buildTrees(kit, H, buildCity(kit, session.S, H));
  const armies = new Armies(kit, H, baked);

  const sel = new Selection(state, active, () => !session.replaying);
  const banners = new Banners(scene, u => sel.has(u));
  const marker = new OrderMarker(scene, H);
  const hud = new Hud(state, sel, me);
  const minimap = new Minimap(state, sel, () => camera.footprint());

  // ---------- input: two profiles and the keyboard, all mapping to the same actions ----------
  const prefs = new InputPrefs();
  // Orders are locked during a post-battle replay (issue #71): every action that would give an order
  // is wrapped before any profile reads the actions, and ReplayMode owns the replay's own buttons.
  const actions = lockOrdersDuringReplay(createActions({ session, sel, hud, camera, minimap, marker, armies, banners }), session);
  const replay = new ReplayMode({ session, sel, hud, camera, armies, banners }, actions);
  const touch = installDefaultProfile(actions, { canvas, scene, camera, session, sel, hud, minimap, prefs });
  const desk = installDesktopProfile(actions, { canvas, scene, camera, session, sel, prefs, H });
  const help = new HelpOverlay(prefs);
  const visible = (id: string): boolean => { const el = document.getElementById(id); return !!el && !el.classList.contains('hide'); };
  const keyboard = installKeyboard({
    act: actions, sel,
    live: () => session.S.started && !startShown(),
    blocked: () => paused || visible('briefOv') || visible('aarOv'),
    helpOpen: () => help.isOpen(), toggleHelp: () => help.toggle(), closeHelp: () => help.close(),
    formationOpen: () => visible('fmenu'),
    preset: n => { const b = document.querySelectorAll<HTMLElement>('[data-pre]')[n - 1]; if (b) actions.applyFormation(b.dataset.pre ?? '', b.textContent ?? ''); },
    replaying: () => session.replaying, leaveReplay: () => replay.leave(), firstPerson: () => !!camera.riding, mapOpen: () => minimap.fullOpen(),
    ...(campaign && { menu: () => campaign.menu() }),
  });
  $('bKeys').onclick = $('bHow').onclick = () => help.toggle();
  labelButtons();
  if (campaign) { $('restart').onclick = () => campaign.menu(); $('bAgain').onclick = () => campaign.leave(); }
  const applyProfile = (): void => {
    document.body.classList.toggle('desk', prefs.desktop);
    camera.setBuiltInWheel(!prefs.desktop);
    touch.reset(); desk.reset();
  };
  prefs.onChange(applyProfile); applyProfile();

  const sound = joinSound(session, camera, campaign && page.root); // Phase 6: listens only, never changes the battle

  // ---------- frame loop ----------
  let acc = 0, hudT = 0, seen = { S: session.S, tick: 0 }, paused = false;
  /** A campaign battle as it stood on the tick it was decided. What happens on the field after that is only for show. */
  let end: BattleEnd | null = null;
  scene.onBeforeRenderObservable.add(() => {
    const S = session.S, dt = Math.min(engine.getDeltaTime() / 1000, 0.1);
    if (session.replaying) replay.frame(dt);
    else {
      replay.idle();
      // While a replay left early catches up, the sim holds its half-way state: that must not run on as the battle.
      if (S.started && session.speed > 0 && session.atLiveEnd) {
        acc += dt * session.speed; let k = 0;
        while (acc >= SIM.DT && k < 10) { SIM.step(SIM.DT); acc -= SIM.DT; k++; if (S.over && campaign && !end) break; }
        if (k >= 10) acc = 0;
      }
      if (S.over && campaign && !end && session.atLiveEnd) {
        // The results show what the campaign is told, so the numbers match what the player finds on the map.
        const result = resultOf(S.units, S.winner), men = [...result.units[0], ...result.units[1]];
        end = { units: S.units.map((u, i) => ({ side: u.side, name: u.name, start: u.start, n: men[i]!.left, killed: men[i]!.killed, fled: men[i]!.fled, kills: u.kills })), winner: S.winner, tick: S.tick };
        campaign.decided(result);
      }
    }
    // first person (#227): carry the viewer with his formation, and draw between ticks while the battle runs
    if (seen.S !== S) seen = { S, tick: S.tick };
    camera.advance((S.tick - seen.tick) * SIM.DT); seen.tick = S.tick;
    const inside = camera.riding;
    if (inside && (!active(inside) || inside.n <= 0)) { actions.leaveFirstPerson(); hud.toast(`${inside.name} left the field`); }
    armies.lead = camera.lead = camera.eye && S.started && !session.replaying && session.atLiveEnd ? acc - SIM.DT : 0;
    keyboard.frame(dt); desk.frame(dt); camera.step(dt, touch.pointersDown() || desk.pointersDown()); camera.clampTarget();
    const eye = camera.eye;
    armies.clear = eye ? eye.mounted ? CLEAR_SADDLE : CLEAR_FOOT : 0;
    sound.frame(dt); // before armies.frame, which empties S.dead and S.newStuck
    armies.frame(S);
    banners.frame(H, active, eye ? EYE_BANNERS : camera.radius, S.t, eye?.unit);
    hud.showFirstPerson(camera.riding);
    marker.frame(dt);
    hud.frame(dt);
    hudT -= dt; if (hudT <= 0) { hudT = 0.2; hud.update(); minimap.place(); replay.update(); }
    minimap.frame(dt);
    if (S.over && !session.endShown && !session.replaying) {
      if (session.overAt < 0) session.overAt = S.t;
      if (S.t - session.overAt > 3 || session.speed === 0) { session.endShown = true; showEnd(end ?? S, session.battleNo, setup); }
    }
  });

  armies.rebuild(session.S, banners); hud.buildCards(); hud.refreshSel(); hud.update();
  const draw = (): void => scene.render(), fit = (): void => { engine.resize(); camera.fitFov(); minimap.place(); };
  engine.runRenderLoop(draw);
  window.addEventListener('resize', fit, whileOpen());
  $('loading').remove(); showStart();

  // Hook for QA scripts (scripts/qa/visual.ts) and debugging in the browser console.
  (window as unknown as { __battle: unknown }).__battle = {
    get S() { return session.S; }, scene, cam: camera.cam, SIM, setSpeed: actions.setSpeed, begin: actions.begin,
    profile: () => prefs.profile, project: (x: number, y: number, z: number) => camera.project(x, y, z),
    get inside() { return camera.riding; }, get ground() { const e = camera.eye; return e && [e.x, e.z, e.yaw]; },
    // Post-battle replay: enter() and leave() are what the end screen and Exit replay buttons call;
    // step() advances a paused replay one tick; check is the hash comparison when a replay ends.
    replay: {
      enter: () => replay.enter(), leave: () => replay.leave(),
      step: () => { const ok = session.replay?.step() ?? false; replay.frame(0); return ok; },
      get active() { return session.replaying; }, get check() { return replay.lastCheck; },
    },
  };
  return {
    pause(on) {
      if (on === paused || page.gone.aborted) return;
      paused = on;
      page.root.style.visibility = on ? 'hidden' : ''; page.root.inert = on;
      sound.quiet(on);
      if (on) engine.stopRenderLoop(draw); else { fit(); engine.runRenderLoop(draw); }
    },
    close() {
      if (page.gone.aborted) return;
      sound.close();
      delete (window as unknown as { __battle?: unknown }).__battle;
      engine.dispose(); // and with it the scene, its meshes, textures and listeners
      closeBattlePage();
    },
  };
}

/** The page's words and buttons for a campaign battle. Everything else is the sandbox's. */
function dressForCampaign({ me, names, campaign }: BattleSetup): void {
  const { root } = battlePage(), box = root.querySelector('#startOv .box')!, { title, sides, warning, help } = campaign!;
  root.classList.add('campaign');
  for (const el of root.querySelectorAll<HTMLElement>('[data-sandbox]')) el.style.display = 'none';
  $('loading').firstChild!.textContent = 'Taking the field';
  box.querySelector('h1')!.replaceChildren(title, ' ', mark(help, 'About this battle'));
  box.querySelector('.sub')!.replaceWith(h('div', { class: 'vs' }, ...sides.map((s, k) => h('div', { class: `b${k}` }, ...s.who.flatMap(w => [h('b', { text: w.name }), h('br'), w.men, h('br')]), s.stand))), ...(warning ? [h('p', { class: 'loss', text: warning })] : []));
  root.querySelector('.legend .foe')!.textContent = names[me === 0 ? 1 : 0];
  $('restart').textContent = 'Menu';
  $('bAgain').textContent = 'Back to the map';
}

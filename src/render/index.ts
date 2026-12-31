// Battle view: builds the scene, camera, soldiers, HUD and input, then runs the frame loop.
// Owned by the Render / UI agent. Talks to the simulation only through src/sim/index.ts.
//
// Layout:
//   scene/     engine, lights, terrain, trees, a city's walls, mesh helpers, order marker
//   camera/    the orbit camera and its movement (no input handling)
//   land/      real ground (#229): fetched and cut (site.ts), its shape, colors, plants and water, its words
//   soldiers/  thin-instance soldiers, corpses, missiles, banners
//   hud/       bars, cards, order buttons, log, toast, minimap, start and end screens
//   input/     battle actions defined once (actions.ts) and the profiles that map devices to them:
//              touch (default-profile.ts), mouse (desktop-profile.ts), keys (keyboard.ts)
//   page/      the HTML and styles, put on the page when a battle opens and taken away when it closes
//   setup.ts   armies, sides and colors: the sandbox's, or a campaign battle's (campaign/fight.ts)
import { SIM } from '../sim';
import { h } from '../ui/aar/dom';
import { mark, term } from '../ui/tip';
import { $, $canvas } from './dom';
import { createEngine, createLights, createScene } from './scene/scene';
import { buildTerrain, buildTrees, drawnGround, groundMaterial } from './scene/terrain';
import { createMeshKit } from './scene/mesh-kit';
import { buildCity, type City } from './scene/walls';
import { siegeOf, type Siege } from './siege';
import { offerSiege } from './siege/setup';
import { offerPass } from './land/pass';
import { OrderMarker } from './scene/marker';
import { ZoneMark } from './scene/zone';
import { BattleCamera } from './camera/camera';
import { CLEAR_FOOT, CLEAR_SADDLE } from './camera/first-person';
import { Armies } from './soldiers/armies';
import { figuresOf } from './soldiers/figures';
import { GENERALS } from './big';
import { gridded } from './soldiers/heights';
import { loadTroops } from './style/troops/load';
import { Banners } from './soldiers/banners';
import { Hud } from './hud/hud';
import { applySideCss, dressSides } from './hud/faction-colors';
import { ELITE_FIGHTS } from './hud/elite-mark';
import { Desk } from './hud/desk';
import { Minimap } from './hud/minimap';
import { offerKeepWatching, showEnd, showStart, type BattleEnd } from './hud/overlays';
import { canSetUp, createActions } from './input/actions';
import { installDefaultProfile } from './input/default-profile';
import { installDesktopProfile } from './input/desktop-profile';
import { HelpOverlay } from './input/help';
import { installKeyboard, labelButtons } from './input/keyboard';
import { InputPrefs } from './input/prefs';
import { Placer } from './input/placer';
import { startShown } from './hud/overlays';
import { Command, hasCommands, underGenerals } from './command';
import { battlePage, closeBattlePage, mountBattlePage, whileOpen } from './page';
import { Selection } from './selection';
import { Session } from './session';
import { joinSound } from './sound';
import { sandboxSetup, type BattleSetup } from './setup';
import { openGround, type LandGround } from './land/site';
import { deepIn, drawLand, type LandScene } from './land/view';
import { closedAt, landPaint } from './land/closed';
import { groundWords, LOST_GROUND } from './land/words';
import { offerGrounds, siteAsked } from './land/picker';
import type { BattleSite } from '../shared/campaign';
import { resultOf } from './campaign/outcome';
import { lockOrdersDuringReplay, ReplayMode } from './replay-mode';

/** Half the width of the ordinary field, metres. A grand battle's is wider, and what is drawn around the men goes with it (#369). */
const FIELD = 320;
/** Banner size in first person, as a drone distance: big enough to read across the field. */
const EYE_BANNERS = 110;

export interface BattleView {
  /** Stop drawing, stepping and input, and hide, while a menu covers the battle. */
  pause(on: boolean): void;
  /** Take the battle off the page and free it. */
  close(): void;
}

/** Opens a battle: the sandbox's at `/`, or the one a campaign gives it. */
export async function startBattleView(setup: BattleSetup = sandboxSetup()): Promise<BattleView> {
  mountBattlePage();
  const page = battlePage(), { me, campaign } = setup;
  if (campaign) dressForCampaign(setup);
  if (setup.grand) dressForGrand(setup);
  if (setup.elites) dressForElites(setup);
  offerKeepWatching(!campaign);
  // The baked figures (#201) of the units that fight, and no others (#319). Without them the battle runs with the box figures.
  const [baked, asked] = await Promise.all([loadTroops(figuresOf(setup.config().armies ?? SIM.ARMIES, setup.factions, SIM.TYPES)), setup.site || campaign || setup.grand ? setup.site ?? null : siteAsked()]);
  // The real ground of this battle (#229). If it does not come, the battle is fought on the open field, and the card says so.
  let ground: LandGround | null = asked && await openGround(asked);
  if (page.gone.aborted) return { pause: () => undefined, close: () => undefined }; // closed while they loaded
  dressSides(setup.banners ?? setup.factions);
  applySideCss(me); // faction colors from src/render/style/ for the page and the battle log
  const active = SIM.active;
  const session = new Session(setup, ground?.ground);
  /** The ground as it is drawn. The open field is the sim's own height. */
  let land: LandScene | null = null;
  /** What a siege adds: gate, engines, rubble, orders (#373). Null in any other battle. */
  let siege: Siege | null = null, city: City | null = null;
  const field = setup.grand ? gridded(SIM.H, SIM.HALF) : SIM.H, H = (x: number, z: number): number => (land ? land.H(x, z) : siege ? field(x, z) + siege.lift(x, z) : field(x, z));
  const state = () => session.S;

  const canvas = $canvas('c');
  const engine = createEngine(canvas);
  const scene = createScene(engine, SIM.HALF / FIELD);
  const camera = new BattleCamera(scene, canvas, H, active, me, session.S.walls.length > 0, SIM.HALF / FIELD);
  createLights(scene);

  const gm = groundMaterial(scene), small = Math.min(canvas.clientWidth, canvas.clientHeight) < 520;
  let kit!: ReturnType<typeof createMeshKit>, open: { dispose(): void }[] = [];
  /** Draw the ground the battle is on now. The sim has to be on it already. */
  const layGround = (): void => {
    land?.dispose(); land = null; for (const m of open) m.dispose(); open = [];
    if (ground) land = drawLand(scene, gm, ground, session.S.units, small);
    else open.push(buildTerrain(scene, SIM.H, gm, SIM.HALF / FIELD));
    kit ??= createMeshKit(scene);
    if (!ground) open.push(buildTrees(kit, SIM.H, (city = buildCity(kit, session.S, SIM.H)).taken, SIM.HALF / FIELD));
    camera.setLand(ground && session.S.units);
  };
  layGround();
  const armies = new Armies(kit, H, baked, SIM.HALF);

  /** A battle under generals (#369), when the sim can fight one. */
  let general: Command | null = null;
  const sel = new Selection(state, active, () => !session.replaying, u => !general || general.mayPick(u));
  const banners = new Banners(scene, u => sel.has(u));
  const marker = new OrderMarker(scene, H);
  const zoneMark = new ZoneMark(scene);
  const hud = new Hud(state, sel, me);
  const minimap = new Minimap(state, sel, () => camera.footprint());
  let deep: (x: number, z: number) => boolean = () => false, warn = 0;
  const closed = (x: number, z: number) => (ground ? closedAt(SIM.tooSteep, deep, x, z) : null);
  const readGround = (): void => { deep = ground ? deepIn(ground) : () => false; minimap.setPaint(ground && landPaint(ground, SIM.tooSteep, deep, SIM.HALF), ground && !ground.site.made ? ground.site.box.facing : null); };
  readGround();

  // ---------- input: two profiles and the keyboard, all mapping to the same actions ----------
  const prefs = new InputPrefs();
  // Orders are locked during a post-battle replay (issue #71): every action that would give an order
  // is wrapped before any profile reads the actions, and ReplayMode owns the replay's own buttons.
  const actions = underGenerals(lockOrdersDuringReplay(createActions({ session, sel, hud, camera, minimap, marker, armies, banners, placing: on => {
    const zone = on ? session.S.zones?.[me] ?? null : null;
    placer.cancel(); hud.showSetup(on); minimap.zone = on ? session.mayStand : null; minimap.place();
    if (zone) zoneMark.show(zone, session.mayStand, land ? H : drawnGround(SIM.H)); else zoneMark.hide();
    if (zone) camera.overview();
  }, ordered: spots => {
    if (!ground) return;
    const at = spots.map(p => closed(p.x, p.z)).find(Boolean);
    if (at) hud.toast(at[1]);
    if (at || spots.some(p => [0, 1, 2, 3, 4, 5, 6, 7].some(k => closed(p.x + 26 * Math.cos(k * 0.785), p.z + 26 * Math.sin(k * 0.785))))) warn = 1.6;
  } }), session), session, () => general);
  const replay = new ReplayMode({ session, sel, hud, camera, armies, banners }, actions);
  const placer = new Placer(actions, { canvas, scene, camera, session, sel, minimap, H, closed });
  const touch = installDefaultProfile(actions, { canvas, scene, camera, session, sel, hud, minimap, prefs, placer, generals: () => general, siege: () => siege });
  const desk = installDesktopProfile(actions, { canvas, scene, camera, session, sel, prefs, placer, H, closed, generals: () => general, siege: () => siege });
  if (city) siege = siegeOf({ scene, kit, camera, session, sel, hud, minimap, city, H: field, baked, phone: small, select: actions.select, coarse: () => !prefs.desktop });
  const help = new HelpOverlay(prefs);
  const visible = (id: string): boolean => { const el = document.getElementById(id); return !!el && !el.classList.contains('hide'); };
  const keyboard = installKeyboard({
    act: actions, sel,
    live: () => (session.commanding || !!general?.before) && !startShown(),
    army: n => general?.key(n) ?? false, dropArmy: () => general?.back() ?? false,
    dropHeld: () => { const held = placer.active; if (held) { touch.reset(); desk.reset(); } return held; },
    blocked: () => paused || visible('briefOv') || visible('aarOv'),
    helpOpen: () => help.isOpen(), toggleHelp: () => help.toggle(), closeHelp: () => help.close(),
    formationOpen: () => visible('fmenu'),
    preset: n => { const b = document.querySelectorAll<HTMLElement>('[data-pre]')[n - 1]; if (b) actions.applyFormation(b.dataset.pre ?? '', b.textContent ?? ''); },
    replaying: () => session.replaying, leaveReplay: () => replay.leave(), firstPerson: () => !!camera.riding, mapOpen: () => minimap.fullOpen(),
    ...(campaign && { menu: () => campaign.menu() }),
  });
  $('bKeys').onclick = $('bHow').onclick = () => help.toggle();
  if (setup.grand && hasCommands(session.S, me)) {
    general = new Command({ scene, canvas, camera, session, sel, hud, banners, act: actions, H, help: () => help.toggle() });
    hud.cards = false; $('bBegin').textContent = 'Take the field';
  }
  labelButtons();
  if (campaign) { $('restart').onclick = () => campaign.menu(); $('bAgain').onclick = () => campaign.leave(); }
  const applyProfile = (): void => {
    document.body.classList.toggle('desk', prefs.desktop);
    camera.setBuiltInWheel(!prefs.desktop);
    touch.reset(); desk.reset();
  };
  prefs.onChange(applyProfile); applyProfile();

  const sound = joinSound(session, camera, campaign && page.root); // Phase 6: listens only, never changes the battle
  const large = new Desk({ hud, sel, setup, state, coarse: () => !prefs.desktop, moved: left => { minimap.place(); camera.aside = left; } });
  if (camera.aside) camera.reset();
  prefs.onChange(() => large.fit());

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
        end = { units: S.units.map((u, i) => ({ side: u.side, name: u.name, start: u.start, n: men[i]!.left, killed: men[i]!.killed, fled: men[i]!.fled, kills: u.kills, ...(u.kit && { kit: u.kit }) })), winner: S.winner, tick: S.tick };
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
    siege?.frame(dt, S.started && !session.replaying && session.atLiveEnd ? acc / SIM.DT : 0);
    armies.frame(S);
    general?.frame(dt);
    banners.frame(H, active, eye ? EYE_BANNERS : camera.radius, S.t, eye?.unit);
    placer.frame(); if (session.placing) zoneMark.warn(placer.outside || desk.outside());
    hud.showFirstPerson(camera.riding);
    marker.frame(dt);
    // What no formation can enter is marked while the player sends units somewhere (#229).
    if (land) { warn -= dt; land.mark(session.placing || (S.started && !S.over && !session.replaying && sel.ready().length > 0 && (warn > 0 || desk.warns()))); land.frame(dt); }
    hud.frame(dt);
    hudT -= dt; if (hudT <= 0) { hudT = 0.2; hud.update(); replay.update(); large.draw(); }
    minimap.frame(dt);
    if (S.over && !session.endShown && !session.replaying) {
      if (session.overAt < 0) session.overAt = S.t;
      if (S.t - session.overAt > 3 || session.speed === 0) { session.endShown = true; showEnd(end ?? S, session.battleNo, setup); }
    }
  });

  armies.rebuild(session.S, banners); hud.buildCards(); hud.refreshSel(); hud.update();
  if (campaign) sayGround(setup.site ? ground ? groundWords(ground.site) : LOST_GROUND : null);
  else if (!setup.grand) { offerSiege(actions.restart); if (setup.pass) offerPass(actions.restart); else if (!siege) offerGrounds(asked && !ground ? null : asked, async (site: BattleSite | null) => {
    const next = site && await openGround(site);
    if (page.gone.aborted || (site && !next)) return !site;
    ground = next; session.ground = next?.ground;
    actions.restart(); // the sim starts again on the new ground, so it can be drawn
    layGround(); readGround();
    return true;
  }); }
  const draw = (): void => scene.render(), fit = (): void => { engine.resize(); camera.fitFov(); minimap.place(); };
  engine.runRenderLoop(draw);
  // The minimap stands on the bottom bar, whose height goes with what is selected.
  const bar = new ResizeObserver(() => minimap.place()); bar.observe($('bottom'), { box: 'border-box' }); page.gone.addEventListener('abort', () => bar.disconnect());
  window.addEventListener('resize', fit, whileOpen());
  $('bSetup').hidden = !!general || !canSetUp(session);
  $('loading').remove(); showStart();

  // Hook for QA scripts (scripts/qa/visual.ts) and debugging in the browser console.
  (window as unknown as { __battle: unknown }).__battle = {
    get S() { return session.S; }, scene, cam: camera.cam, armies, SIM, setSpeed: actions.setSpeed, begin: actions.begin, get general() { return general; }, get siege() { return siege?.count; }, get placing() { return session.placing; }, selected: () => sel.all().map(u => u.id),
    get land() { return ground && { id: ground.site.field, map: ground.site.map, H, closed }; },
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
      touch.reset(); desk.reset(); // nothing stays in hand under the menu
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

/** Where a campaign battle is fought, on its first card. Nothing is said when the campaign names no ground. */
function sayGround(w: { readonly place: string; readonly tip: string } | null): void {
  if (w) battlePage().root.querySelector('#startOv .vs')!.before(h('p', { class: 'where' }, 'Fought on: ', term(w.place, w.tip, true)));
}

/** The first card of a grand battle (#369). */
function dressForGrand({ grand }: BattleSetup): void {
  const box = battlePage().root.querySelector('#startOv .box')!, men = (grand ?? 0).toLocaleString('en-US');
  box.querySelector('h1')!.textContent = 'Grand battle';
  box.querySelector('.sub')!.textContent = `A test: about ${men} men against ${men}`;
  box.querySelector('.vs')!.before(...['Pick an army, then its target: an enemy to attack, a friend to support, or the ground.', 'An army that has stood its ground for a while is much harder to break. A friend close behind makes it firmer still.', 'Let two armies hold the enemy while the third goes round and strikes his side. Whole units will run.'].map(text => h('p', { class: 'how', text })));
  box.querySelectorAll('.vs > div').forEach((d, k) => { d.lastChild!.textContent = `${k ? 'AI' : 'You'}. Three armies under ${GENERALS[k as 0 | 1].join(', ').replace(/, (?=[^,]*$)/, ' and ')}.`; });
}

/** The first card of the battle to try the elites in (#359): who leads which, and how they fight. */
function dressForElites({ me, names, elites }: BattleSetup): void {
  const { root } = battlePage(), box = root.querySelector('#startOv .box')!, types: Readonly<Record<string, { label: string }>> = SIM.TYPES;
  box.querySelector('h1')!.textContent = 'Try the elites';
  box.querySelector('.sub')!.textContent = 'A test battle. Each army has one elite unit, under the wreath';
  box.querySelectorAll('.vs > div').forEach((d, k) => { const t = elites![k as 0 | 1]; d.replaceChildren(h('b', { text: `${names[k as 0 | 1]}: ${types[t]!.label}` }), h('br'), `${k === me ? 'You' : 'AI'}. ${ELITE_FIGHTS[t]!}`); });
  root.querySelector('.legend .foe')!.textContent = names[me === 0 ? 1 : 0];
}

/** The page's words and buttons for a campaign battle. Everything else is the sandbox's. */
function dressForCampaign({ me, names, campaign }: BattleSetup): void {
  const { root } = battlePage(), box = root.querySelector('#startOv .box')!, { title, sides, warning, help } = campaign!;
  root.classList.add('campaign');
  for (const el of root.querySelectorAll<HTMLElement>('[data-sandbox]')) el.style.display = 'none';
  $('loading').firstChild!.textContent = 'Taking the field';
  box.querySelector('h1')!.replaceChildren(title, ' ', mark(help, 'About this battle'));
  box.querySelector('.sub')!.replaceWith(h('div', { class: 'vs' }, ...sides.map((s, k) => h('div', { class: k === me ? 'b0' : 'b1' }, ...s.who.flatMap(w => [h('b', { text: w.name }), h('br'), w.men, h('br')]), s.stand))), ...(warning ? [h('p', { class: 'loss', text: warning })] : []));
  root.querySelector('.legend .foe')!.textContent = names[me === 0 ? 1 : 0];
  $('restart').textContent = 'Menu';
  $('bAgain').textContent = 'Back to the map';
}

// The campaign's armies on the map (#253). It draws what the state says and turns clicks into orders.
// Where an army can go, the way it takes and why it cannot come from the engine (`reach`, `plan` and the
// refusals of `apply`); src/render/map/army/words.ts only adds what slows it.
// It knows only the armies the player sees (seen.ts, #280). The state itself holds everybody, so nothing
// here reads its armies.
import { yearOf, seasonOf, MARCH_UNIT, type CampaignApi, type CampaignEvent, type CampaignState, type PlannedMarch } from '../../shared/campaign';
import type { HexRecord } from '../../shared/hexmap';
import { SEASONS, stepKey, type Path } from '../../shared/march';
import { armyGround, type ArmiesInput, type ArmyGround, type MapArmies } from '../map/army';
import { ArmyPanel, type PanelState, type Tag } from '../map/army/panel';
import { buildRoute, type Route } from '../map/army/route';
import { AT_EASE, Stage, type Figure } from '../map/army/stage';
import { SEASON_WORDS } from '../map/army/words';
import type { ArmyFigure } from '../map/layers/armies';
import { FogLayer } from '../map/layers/fog';
import { MarchLayer } from '../map/layers/march';
import { FACTION_COLORS } from '../map/layers/regions';
import { aimAt, aimWords, type Aim } from './aim';
import { film, type Walk } from './film';
import { cards, inspect, tagText } from './roster';
import { hexesInSight, look, menOf, type OwnArmy, type SeenArmy } from './seen';

interface Marcher extends Figure {
  army: SeenArmy;
  walk: { end: number; pace: number } | null;
}

export interface Commands {
  state(): CampaignState;
  march(army: number, to: string): void;
  halt(army: number): void;
  endTurn(): void;
  /** An event is on show now: say it. */
  tell(e: CampaignEvent): void;
}

type Own = Marcher & { army: OwnArmy };
/** The way to a hex, the army met at the end of it, and why there is none. */
interface Way { to: string; plan: PlannedMarch | null; route: Route | null; foe?: SeenArmy; aim?: Aim; why?: string }

const one = (n: number): string => (Math.round(n * 10) / 10).toFixed(1);

export class CampaignArmies implements MapArmies {
  readonly ground: ArmyGround;
  readonly panel: ArmyPanel;
  private readonly units: Marcher[] = [];
  private readonly stage: Stage<Marcher>;
  private readonly layer: MarchLayer;
  private readonly fog: FogLayer;
  /** The land in play, and the part of it the player sees. */
  private readonly land: readonly string[]; private sight: ReadonlySet<string> = new Set();
  private readonly allowance: number;
  private make: ((c: SeenArmy['faction']) => ArmyFigure) | null = null;
  private sel: Marcher | null = null;
  /** The way being looked at, before the order is given. */
  private look: Way | null = null;
  private changed = true;
  private lit = '';
  /** Armies are walking for the player to see. */
  private playing = false; private skipping = false; private done: (() => void) | null = null;
  private follow: Marcher | null = null;
  /** When the walking last ended. */
  private stopped = -Infinity;
  private held = false;

  constructor(private readonly i: ArmiesInput, private readonly api: CampaignApi, private readonly on: Commands) {
    this.ground = armyGround(i);
    this.allowance = this.ground.map.rules.allowance;
    this.layer = new MarchLayer(i.ctx, this.ground.radiusM);
    this.land = i.network.regions.regions.flatMap(x => x.hexes);
    this.fog = new FogLayer(i.ctx, this.land, this.ground.radiusM);
    this.panel = new ArmyPanel(i.root);
    this.panel.stack = true;
    this.stage = new Stage({ ...i, apart: true }, () => this.units);
    this.panel.onMarch = () => this.go();
    this.panel.onStop = () => { if (this.sel) this.on.halt(this.sel.army.id); };
    this.panel.onClose = () => this.select(null);
    // A press meant for Skip that comes a moment too late must not end the turn.
    this.panel.onEndTurn = () => { if (this.playing) this.skip(); else if (performance.now() - this.stopped > 600) this.on.endTurn(); };
    i.gone.addEventListener('abort', () => this.finish());
    this.sync(on.state());
  }

  // ---- the state ----

  /** Bring the figures in line with what he sees now. An army already drawn in its hex stays where it stands. */
  sync(s: CampaignState): void {
    const seen = look(this.api, s);
    for (const u of [...this.units]) if (!seen.some(a => a.id === u.army.id)) this.drop(u);
    for (const army of seen) this.place(army).route = null;
    this.sight = hexesInSight(this.api, s, this.land);
    this.fog.show(this.sight);
    this.season(s);
    this.look = null;
    this.refresh();
    this.i.onSight?.();
  }
  /** Stand an army in its hex, with a new figure when it was not on the map. */
  private place(army: SeenArmy): Marcher {
    const id = String(army.id);
    let u = this.units.find(x => x.army.id === army.id);
    if (!u) {
      u = { army, pos: this.ground.stand(army.hex), facing: AT_EASE, route: null, s: 0, speed: 0, walk: null, get hex() { return this.army.hex; }, get walking() { return !!this.walk; } };
      this.units.push(u);
      this.panel.addTag(id, '', FACTION_COLORS[army.faction]);
      this.dress(u);
    } else if (u.army.hex !== army.hex) { u.pos = this.ground.stand(army.hex); u.route = null; }
    u.army = army; u.s = 0;
    this.panel.nameTag(id, tagText(army));
    this.changed = true;
    return u;
  }
  private season(s: CampaignState): void {
    this.panel.setTurn(SEASON_WORDS[seasonOf(s.turn)], `Year ${yearOf(s.turn)}`);
    this.i.onSeason(seasonOf(s.turn));
  }
  private drop(u: Marcher): void {
    if (this.sel === u) this.select(null);
    this.units.splice(this.units.indexOf(u), 1);
    this.panel.dropTag(String(u.army.id));
    u.fig?.dispose();
    this.changed = true;
  }
  private dress(u: Marcher): void { u.fig = this.make?.(u.army.faction); u.fig?.setVisible(this.stage.visible); if (u.fig) u.fig.selected = u === this.sel; }

  async load(): Promise<void> {
    try {
      const make = await (await import('../map/layers/armies')).armyMaker(this.i.ctx);
      if (this.i.gone.aborted) return;
      this.make = make;
      for (const u of this.units) this.dress(u);
      this.changed = true;
    } catch (e) { console.warn('map: the armies could not be drawn', e); }
  }

  private mine(u: Marcher): u is Own { return u.army.mine; }
  /** The army picked, when it is one the player commands. */
  private own(): Own | null { return this.sel && this.mine(this.sel) ? this.sel : null; }
  private who(a: SeenArmy) { return { season: seasonOf(this.on.state().turn), faction: a.faction }; }

  // ---- showing what happened ----

  /**
   * Show the events of an order one after the other (film.ts), armies that march at the same time walking
   * together, then the new state. Comes back when that is done, or when the player skips it.
   */
  async play(events: readonly CampaignEvent[], after: CampaignState): Promise<void> {
    this.playing = true; this.skipping = false;
    this.look = null;
    this.season(after);
    this.panel.setButton('Skip');
    this.refresh();
    for (const shot of film(events, this.units.map(u => u.army), after, look(this.api, after))) {
      if (this.i.gone.aborted) break;
      if (shot.do === 'tell') this.on.tell(shot.event);
      else if (shot.do === 'stand') this.place(shot.army);
      else if (shot.do === 'walk') await this.walk(shot.walks);
      else { const u = this.units.find(x => x.army.id === shot.army); if (u) this.drop(u); }
    }
    this.playing = false; this.stopped = performance.now();
    if (this.i.gone.aborted) return;
    this.panel.setButton('End turn');
    this.sync(after);
  }

  private walk(walks: readonly Walk[]): Promise<void> {
    if (this.i.gone.aborted) return Promise.resolve();
    for (const { army, path } of walks) {
      const u = this.units.find(x => x.army.id === army);
      if (!u) continue;
      u.route = this.line(u, path); u.s = 0;
      const end = u.route.cum[u.route.cum.length - 1]!, pace = this.stage.pace(end);
      u.walk = { end, pace };
      u.army = { ...u.army, hex: path[path.length - 1]! };
      if (!this.follow && (u === this.sel || this.mine(u))) this.follow = u;
    }
    if (!this.units.some(u => u.walk)) return Promise.resolve();
    if (this.skipping) this.arriveAll();
    if (!this.units.some(u => u.walk)) return Promise.resolve();
    return new Promise(done => { this.done = done; });
  }
  private arrive(u: Marcher): void { u.s = u.walk!.end; u.walk = null; this.stage.rest(u); if (this.follow === u) this.follow = null; }
  private arriveAll(): void { for (const u of this.units) if (u.walk) this.arrive(u); this.changed = true; }
  private finish(): void { const d = this.done; this.done = null; d?.(); }
  /** Everybody is where he was going, now. */
  skip(): void {
    if (!this.playing) return;
    const u = this.follow, c = this.i.camera;
    this.skipping = true; this.arriveAll();
    if (u) c.panBy(u.pos[0] - c.tx, u.pos[1] - c.tz);
    this.finish();
  }
  get walking(): boolean { return this.playing; }

  // ---- what the pointer does ----

  setVisible(on: boolean): void { if (!on) this.select(null); this.stage.visible = on; for (const u of this.units) u.fig?.setVisible(on); this.fog.setVisible(on); this.changed = true; }
  released(): void { this.follow = null; this.stage.touched(); }

  tap(px: number, py: number, hex: HexRecord | undefined, touch: boolean): boolean {
    this.stage.touched();
    if (this.playing) { this.skip(); return true; }
    const u = this.stage.hit(px, py, touch, this.sel), own = this.own();
    if (u && !(own && !this.mine(u))) { this.select(u === this.sel ? null : u); return true; }
    if (!this.sel) return false;
    // With his own army picked, an enemy is a place to march to.
    const to = u ? u.army.hex : hex?.id;
    if (!own) { this.select(null); return false; }
    if (!to) return true;
    if (to === own.army.hex) { this.select(null); return true; }
    const goal = this.look?.to ?? own.army.goal, sure = goal === to;
    this.preview(to);
    if (!touch || (sure && this.look?.plan)) this.go(); // with a mouse the way was on show while he pointed
    return true;
  }

  hover(px: number, py: number, hex: HexRecord | undefined): boolean {
    this.stage.touched();
    const u = this.stage.hit(px, py, false, this.sel);
    if (this.own() && !this.playing) this.preview(u ? (this.mine(u) ? undefined : u.army.hex) : hex?.id);
    return !!u;
  }
  hoverEnd(): void { if (!this.playing) this.preview(undefined); }

  // ---- orders ----

  select(u: Marcher | null): void {
    if (u === this.sel) return;
    if (this.sel?.fig) this.sel.fig.selected = false;
    this.sel = u; this.look = null;
    if (u?.fig) u.fig.selected = true;
    this.i.mark(undefined);
    this.refresh();
    if (u) this.uncover(u);
  }
  /** Move the map just enough that the panel does not lie over the army he has picked. */
  private uncover(u: Marcher): void {
    const c = this.i.camera, [x, z] = this.stage.at(u), foot = c.toScreen(x, this.i.ctx.groundY(x, z), z), top = foot && this.panel.topAt(foot.x);
    if (!foot || top === null || foot.y + 46 <= top) return;
    const a = c.groundAt(foot.x, foot.y), b = c.groundAt(foot.x, top - 46);
    if (a && b) c.panBy(0, a.z - b.z);
  }
  /** Something is picked or being looked at, so Escape lets go of that first. */
  get picked(): boolean { return !!this.sel; }

  /** The next army of the player's, in the middle of the window. */
  next(): void {
    const own = this.units.filter(u => this.mine(u));
    if (!own.length || this.playing) return;
    const u = own[(own.findIndex(u => u === this.sel) + 1) % own.length]!, c = this.i.camera;
    this.select(u);
    c.panBy(u.pos[0] - c.tx, u.pos[1] - c.tz);
  }

  /** Look at the way to a hex. */
  preview(to: string | undefined): void {
    const u = this.own();
    if (!u || this.playing || this.look?.to === to) return;
    if (!to || to === u.army.hex) { if (!this.look) return; this.look = null; }
    else this.look = this.wayTo(u, to);
    if (this.i.touch) this.i.mark(this.look?.to);
    this.refresh();
  }

  /** The army that would come out to fight in a hex, of those he sees there: the largest, as far as he can count. */
  private foeIn(hex: string): SeenArmy | undefined {
    const men = (a: SeenArmy) => (a.detail === 'full' ? menOf(a) : 0);
    return this.units.filter(u => !this.mine(u) && u.army.hex === hex).map(u => u.army).sort((a, b) => men(b) - men(a) || a.id - b.id)[0];
  }
  private wayTo(u: Own, to: string): Way {
    const s = this.on.state(), no = (foe: SeenArmy | undefined, aim: Aim | undefined): Way | null => (foe && aim?.kind === 'no' ? { to, plan: null, route: null, foe, aim, why: aim.why } : null);
    const there = this.foeIn(to), first = there && aimAt(this.api, s, u.army, there), shut = no(there, first);
    if (shut) return shut;
    const plan = this.api.plan(s, u.army.id, to);
    if (!plan) {
      // No way: the engine says why when it is asked for the march. Asking changes nothing.
      const r = this.api.apply(s, { kind: 'march', army: u.army.id, to });
      return { to, plan, route: null, ...(!r.ok && { why: r.reason }) };
    }
    // An army he sees may stand in the way, short of where he pointed.
    const end = plan.hexes[plan.hexes.length - 1]!, foe = end === to ? there : this.foeIn(end), aim = foe && (foe === there ? first : aimAt(this.api, s, u.army, foe));
    return no(foe, aim) ?? { to, plan, route: this.line(u, plan.hexes), ...(foe && { foe, aim }) };
  }

  private go(): void {
    const u = this.own(), to = this.look?.to;
    if (!u || !to || !this.look?.plan || this.playing) return; // without a way the panel already says why
    this.i.mark(undefined);
    this.on.march(u.army.id, to);
  }

  private line(u: Marcher, hexes: readonly string[]): Route {
    const { net, spot, crossing, map } = this.ground;
    return buildRoute(net, { hexes, start: u.pos, spot, crossing, onRoad: (a, b) => map.road.has(stepKey(a, b)) });
  }

  // ---- drawing ----

  /** Rebuild the lit hexes, the way with its flags, and the panel. */
  private refresh(): void {
    const u = this.sel, s = this.on.state();
    this.changed = true;
    if (!u || this.playing || !this.mine(u)) {
      this.layer.setReach(null); this.layer.setWay(null); this.panel.setFlags([]); this.lit = '';
      this.panel.show(u && !this.playing ? inspect(u.army, this.i.small) : null);
      return;
    }
    const a = u.army, key = `${a.id}|${a.hex}|${a.left}|${s.turn}|${this.units.map(x => x.army.hex).join()}`;
    if (key !== this.lit) { this.lit = key; this.layer.setReach(this.api.reach(s, a.id).keys()); }
    const way = this.look ?? (a.goal ? this.wayTo(u, a.goal) : null), plan = way?.plan, route = way?.route;
    if (plan && route) {
      this.layer.setWay(route, 0, route.marks[plan.stops[0]!]!);
      this.panel.setFlags(plan.stops.map((stop, k) => {
        const m = route.marks[stop]!, i = route.cum.findIndex(c => c >= m - 1e-6), [x, z] = route.pts[i < 0 ? route.pts.length - 1 : i]!;
        return { p: [x, this.i.ctx.groundY(x, z), z] as [number, number, number], goal: k === plan.stops.length - 1 };
      }));
    } else { this.layer.setWay(null); this.panel.setFlags([]); }
    this.panel.show(this.words(u, way));
  }

  private words(u: Own, way: Way | null): PanelState {
    const a = u.army, s = this.on.state(), { words } = this.ground, who = this.who(a), left = a.left / MARCH_UNIT, touch = this.i.touch, tap = touch ? 'Tap' : 'Click';
    // On a phone the cards make room for the way while he looks at one.
    const out: PanelState = { name: a.name, left, allowance: this.allowance, lines: [], ...(!(this.look && this.i.small) && cards(a, this.i.small)) };
    if (!way) {
      out.lines.push(left < 0.4 ? 'No movement left. End the turn to rest him.' : `${tap} a hex to ${touch ? 'see the way there' : 'march there'}. He gets as far as the pale area this turn.`);
      return out;
    }
    const { plan, foe, aim } = way;
    if (!plan) return { ...out, title: foe ? `Cannot attack the ${foe.name}` : this.look ? 'No way there' : `Waiting to go on to ${words.place(way.to)}`, lines: [way.why ?? 'There is no way there.'], blocked: true, stop: !this.look };
    const to = plan.hexes[plan.hexes.length - 1]!, turns = plan.stops.length, arrive = SEASONS[(s.turn - 1 + turns - 1) % SEASONS.length]!;
    const cost = turns === 1 ? this.api.reach(s, a.id).get(to) : undefined, path: Path = { hexes: [...plan.hexes], costs: [], total: 0 }, d = words.describe(path, turns, left, who, arrive);
    const at = foe && aim && aim.kind !== 'no' ? aimWords(a, foe, aim) : null;
    out.title = at ? at.title : d.title.replace(/^To (.* region)$/, 'To the $1');
    if (at) out.lines.push(at.line);
    out.lines.push(`${turns === 1 ? 'Arrives this turn' : `${turns} turns, arrives in ${arrive}`}${cost === undefined ? '' : ` for ${one(cost)}`}. ${d.road}. ${d.slow}.`);
    const moves = plan.stops[0]! > 0, warn = who.season === 'winter' ? null : words.beforeWinter(plan.hexes[plan.stops[0]!]!, SEASONS[s.turn % SEASONS.length]!);
    if (warn) out.lines.push(warn);
    if (!this.look) { out.stop = true; out.small = 'He goes on when you end the turn.'; }
    else if (touch) out.march = !moves ? 'Send' : at?.go ?? 'March';
    else out.small = moves ? `Click to ${(at?.go ?? 'March').toLowerCase()}.` : 'Too little movement left. Click to send him next turn.';
    return out;
  }

  update(dt: number): 'move' | 'wave' | null {
    if (this.held) return this.changed ? (this.changed = false, 'move') : null;
    this.stage.tick(dt);
    let moving = false;
    for (const u of this.units) if (u.walk) { moving = true; if (this.stage.step(u, u.walk.end, u.walk.pace, dt)) this.arrive(u); }
    if (this.follow?.walk) this.stage.follow(this.follow, dt);
    if (moving && !this.units.some(u => u.walk)) this.finish();
    const drawn = this.stage.draw(moving || this.changed, dt);
    this.changed = false;
    if (drawn) this.layer.setZoom(this.i.camera.dist);
    return drawn;
  }
  pose(dt: number): void { this.stage.pose(dt); this.layer.setZoom(this.i.camera.dist); }
  standing(): Map<string, { room: number; x: number }> { return this.stage.standing(); }
  boxes(): [number, number, number, number][] { return this.stage.boxes(); }
  overlay(): void {
    const t = new Map<string, Tag>();
    for (const u of this.units) { const [x, z] = this.stage.at(u); t.set(String(u.army.id), { x, y: this.i.ctx.groundY(x, z), z, ...(u.army.mine && { left: u.army.left / MARCH_UNIT }), selected: u === this.sel }); }
    this.panel.update(this.i.camera, t, this.allowance, this.stage.visible);
  }

  /** For the hex card: ground he cannot see. */
  sightOf(hex: string): string | undefined { return this.sight.size && !this.sight.has(hex) && this.ground.map.parts.has(hex) ? 'Out of your sight. An army may stand here.' : undefined; }

  /** For the QA scripts, and in every build: only what is on the map. */
  readonly qa = {
    select: (id: number | null) => this.select(this.units.find(u => u.army.id === id) ?? null),
    look: (hex: string) => this.preview(hex), go: () => this.go(), skip: () => this.skip(), hold: (on: boolean) => { this.held = on; this.changed = true; },
    state: () => ({ selected: this.sel?.army.id ?? null, playing: this.playing, look: this.look?.to ?? null, figures: this.units.map(u => u.fig?.hasMan ?? null), at: this.units.map(u => ({ id: u.army.id, hex: u.army.hex, pos: u.pos, walking: !!u.walk })) }),
  };
}

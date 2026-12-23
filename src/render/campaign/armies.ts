// The campaign's armies on the map (#253). It draws what the state says and turns clicks into orders.
// Where an army can go, the way it takes and why it cannot come from the engine (`reach`, `plan` and the
// refusals of `apply`); src/render/map/army/words.ts only adds what slows it.
// It knows only the armies the player sees (seen.ts, #280). The state itself holds everybody, so nothing
// here reads its armies.
// The state moves on as soon as an order is given, and then it knows all the ground the army will walk over.
// So while armies walk, what he sees and knows is asked hex by hex of the state before the order (#287).
import { yearOf, seasonOf, MARCH_UNIT, type CampaignApi, type CampaignEvent, type CampaignState, type Ground, type PlannedMarch } from '../../shared/campaign';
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
import { film, type Cue, type Shot, type Walk } from './film';
import { cards, inspect, tagText } from './roster';
import { look, menOf, type OwnArmy, type SeenArmy } from './seen';

interface Marcher extends Figure {
  army: SeenArmy;
  /** `k`: the number on `path` of the hex he is in. `cues`: what is still to be shown on his way. `cued`: what is on show. */
  walk: { end: number; pace: number; path: readonly string[]; k: number; cues: Cue[]; cued: Promise<void>[]; done: () => void } | null;
}
/** An army that slips away runs at this pace or faster, metres a second of the figure (stage.ts). */
const RUN = 2.9;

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
  /** What he sees on the map now, and every hex he has ever seen. */
  private sight: ReadonlySet<string> = new Set(); private known: ReadonlySet<string> = new Set();
  /** The state the map showed last: while armies walk, the one before the order. */
  private base: CampaignState;
  /** The state after it. */
  private after: CampaignState | null = null;
  /** Where his armies are on the screen, while they walk. */
  private readonly posts = new Map<number, string>();
  /** The armies in sight when all have walked, and those that went out of sight on the way. */
  private later: ReadonlySet<number> = new Set(); private readonly lost = new Map<number, SeenArmy>();
  private readonly allowance: number;
  private make: ((c: SeenArmy['faction']) => ArmyFigure) | null = null;
  private sel: Marcher | null = null;
  /** The way being looked at, before the order is given. */
  private look: Way | null = null;
  private changed = true;
  private lit = '';
  /** Armies are walking for the player to see. */
  private playing = false; private skipping = false;
  /** The camera goes with this army, and keeps the one that runs from it in the window too. */
  private follow: Marcher | null = null; private prey: Marcher | null = null;
  /** The camera's distance as this left it, or null once the player has zoomed himself. */
  private zoom: number | null = null;
  /** When the walking last ended. */
  private stopped = -Infinity;
  private held = false;

  constructor(private readonly i: ArmiesInput, private readonly api: CampaignApi, private readonly on: Commands, private readonly noNames: (text: string, known: (hex: string) => boolean) => string = t => t) {
    this.ground = armyGround(i);
    this.allowance = this.ground.map.rules.allowance;
    this.layer = new MarchLayer(i.ctx, this.ground.radiusM);
    this.fog = new FogLayer(i.ctx, i.network.regions.regions.flatMap(x => x.hexes), this.ground.radiusM);
    this.panel = new ArmyPanel(i.root);
    this.panel.stack = true;
    this.stage = new Stage({ ...i, apart: true }, () => this.units);
    this.panel.onMarch = () => this.go();
    this.panel.onStop = () => { if (this.sel) this.on.halt(this.sel.army.id); };
    this.panel.onClose = () => this.select(null);
    // A press meant for Skip that comes a moment too late must not end the turn.
    this.panel.onEndTurn = () => { if (this.playing) this.skip(); else if (performance.now() - this.stopped > 600) this.on.endTurn(); };
    i.gone.addEventListener('abort', () => { for (const u of this.units) { const w = u.walk; u.walk = null; w?.done(); } });
    this.sync(this.base = on.state());
  }

  // ---- the state ----

  /** Bring the figures and the shading in line with what he sees now. An army already drawn in its hex stays where it stands. */
  sync(s: CampaignState, fade = false): void {
    this.base = s; this.posts.clear(); this.lost.clear();
    const seen = look(this.api, s);
    for (const u of [...this.units]) if (!seen.some(a => a.id === u.army.id)) this.drop(u);
    for (const army of seen) this.place(army).route = null;
    this.season(s);
    this.look = null;
    this.refresh();
    this.see(this.api.ground(s), fade);
  }
  /** This is what he sees now. What he knew he still knows. */
  private see({ sight, known }: Ground, fade: boolean): void {
    this.sight = sight;
    if ([...known].some(h => !this.known.has(h))) this.known = new Set([...this.known, ...known]);
    this.fog.show(sight, fade);
    this.changed = true;
    this.i.onSight?.(this.known);
  }
  /** One of his armies has come into another hex on the screen. The others are where they are on the screen too. */
  private lookAbout(u: Marcher): void {
    if (this.skipping) return; // it is all on the map already
    const armies = this.base.armies.map(a => { const hex = this.posts.get(a.id); return hex ? { ...a, hex } : a; });
    this.see(this.api.groundFrom({ ...this.base, armies }, u.army.id, u.army.hex), true);
    // Somebody he left behind goes back into the dark now, not when his army has arrived.
    for (const x of [...this.units]) if (!x.army.mine && !x.walk && !this.sight.has(x.army.hex) && !this.later.has(x.army.id)) { this.lost.set(x.army.id, x.army); this.drop(x); }
  }
  /** The engine's words without the names of towns he has not found. */
  readonly veil = (text: string): string => this.noNames(text, h => this.known.has(h));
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
    this.playing = true; this.skipping = false; this.after = after;
    this.look = null;
    this.season(after);
    this.panel.setButton('Skip');
    this.refresh();
    const seen = look(this.api, after);
    this.later = new Set(seen.map(a => a.id));
    await this.run(film(events, this.units.map(u => u.army), after, seen));
    this.playing = false; this.stopped = performance.now();
    if (this.i.gone.aborted) return;
    const { follow, prey } = this;
    this.follow = this.prey = null;
    this.panel.setButton('End turn');
    this.sync(after, !this.skipping);
    // The panel is back. The army that got away is what he wants to look at next.
    if (follow && prey) for (const u of [follow, prey]) if (this.units.includes(u)) this.uncover(u);
  }

  /** One shot after the other. Also for what happens while an army walks on. */
  private async run(shots: readonly Shot[]): Promise<void> {
    for (const shot of shots) {
      if (this.i.gone.aborted) return;
      if (shot.do === 'tell') this.on.tell(shot.event);
      else if (shot.do === 'stand') { const u = this.place(shot.army); if (u.army.mine) { this.posts.set(u.army.id, u.army.hex); this.lookAbout(u); } }
      else if (shot.do === 'walk') await this.walk(shot.walks);
      else { const u = this.units.find(x => x.army.id === shot.army); if (u) this.drop(u); }
    }
  }

  /** Comes back when all of them are there, and all that was to be shown on their way has been. */
  private async walk(walks: readonly Walk[]): Promise<void> {
    if (this.i.gone.aborted) return;
    const going: Promise<void>[] = [], started: Marcher[] = [];
    for (const { army, path, cues, flees } of walks) {
      const gone = this.lost.get(army), u = this.units.find(x => x.army.id === army) ?? (gone && this.place({ ...gone, hex: path[0]! }));
      if (!u) continue;
      u.route = this.line(u, path); u.s = 0;
      const end = u.route.cum[u.route.cum.length - 1]!, pace = Math.max(this.stage.pace(end), flees ? RUN : 0), cued: Promise<void>[] = [];
      going.push(new Promise<void>(done => { u.walk = { end, pace, path, k: 0, cues: [...(cues ?? [])], cued, done }; }).then(() => Promise.all(cued)).then(() => undefined));
      started.push(u);
      if (flees && this.follow) { this.prey = u; this.zoom = this.i.camera.dist; }
      else if (!this.follow && (u === this.sel || this.mine(u))) this.follow = u;
    }
    for (const u of started) this.cue(u);
    if (this.skipping) this.arriveAll();
    await Promise.all(going);
  }
  /** Show what is to be shown in the hex he is in. */
  private cue(u: Marcher): void { const w = u.walk; while (w?.cues.length && w.cues[0]!.at <= w.k) w.cued.push(this.run(w.cues.shift()!.shots)); }
  /** Which hex of his way he is in now. He is in the next one from halfway on. True when it is another than before. */
  private advance(u: Marcher): boolean {
    const w = u.walk!, m = u.route!.marks, from = w.k;
    while (w.k + 1 < w.path.length && u.s >= (m[w.k]! + m[w.k + 1]!) / 2 - 1e-6) w.k++;
    if (w.k === from) return false;
    u.army = { ...u.army, hex: w.path[w.k]! };
    if (this.mine(u)) this.posts.set(u.army.id, u.army.hex);
    return true;
  }
  private arrive(u: Marcher): void {
    const w = u.walk!;
    u.s = w.end;
    this.advance(u);
    this.cue(u);
    u.walk = null;
    this.stage.rest(u);
    if (this.follow === u && !this.prey) this.follow = null;
    w.done();
  }
  private arriveAll(): void { for (const u of [...this.units]) if (u.walk) this.arrive(u); this.changed = true; }
  /** Everybody is where he was going, now. */
  skip(): void {
    if (!this.playing || this.skipping) return;
    const u = this.follow, c = this.i.camera;
    this.skipping = true;
    this.see(this.api.ground(this.after!), false); // before the news of what he found
    this.arriveAll();
    if (u) c.panBy(u.pos[0] - c.tx, u.pos[1] - c.tz);
  }
  /** While an army runs, move out until it and the one behind it are both well inside the window. */
  private widen(dt: number): void {
    const c = this.i.camera, w = this.i.root.clientWidth, h = this.i.root.clientHeight;
    if (this.zoom === null || !this.follow || !this.prey) return;
    if (c.dist !== this.zoom) { this.zoom = null; return; } // he zooms himself
    const inside = [this.follow, this.prey].every(u => { const s = c.toScreen(u.pos[0], this.i.ctx.groundY(...u.pos), u.pos[1]); return s && s.x > w * 0.1 && s.x < w * 0.9 && s.y > h * 0.24 && s.y < h * 0.8; });
    if (inside) return;
    c.dist *= Math.exp(0.45 * dt); c.apply();
    this.zoom = c.dist;
  }
  get walking(): boolean { return this.playing; }

  // ---- what the pointer does ----

  setVisible(on: boolean): void { if (!on) this.select(null); this.stage.visible = on; for (const u of this.units) u.fig?.setVisible(on); this.fog.setVisible(on); this.changed = true; }
  released(): void { this.follow = this.prey = null; this.stage.touched(); }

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
      return { to, plan, route: null, ...(!r.ok && { why: this.veil(r.reason) }) };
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
    const walkers = this.units.filter(u => u.walk);
    let turned: Marcher | null = null;
    for (const u of walkers) { moving = true; const there = this.stage.step(u, u.walk!.end, u.walk!.pace, dt); if ((this.advance(u) || there) && this.mine(u)) turned = u; }
    if (turned) this.lookAbout(turned); // the ground first, then who stands on it
    for (const u of walkers) if (u.walk) { if (u.s >= u.walk.end - 1e-6) this.arrive(u); else this.cue(u); }
    if (this.follow && (this.follow.walk || this.prey)) { this.stage.follow(this.follow, dt, this.prey); this.widen(dt); }
    if (this.fog.update(dt)) moving = true;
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
    for (const u of this.units) { const [x, z] = this.stage.at(u); t.set(String(u.army.id), { x, y: this.i.ctx.groundY(x, z), z, ...(u.army.mine && { left: u.army.left / MARCH_UNIT }), ...(u === this.prey && { above: this.stage.tall(u) }), selected: u === this.sel }); }
    this.panel.update(this.i.camera, t, this.allowance, this.stage.visible);
  }

  /** For the hex card: ground he cannot see now, or has never seen. */
  sightOf(hex: string): string | undefined {
    if (this.sight.has(hex)) return undefined;
    const land = this.ground.map.parts.has(hex);
    if (!this.known.has(hex)) return land ? 'You have never seen this ground. There may be a town, a mine or an army here.' : 'You have never seen this place.';
    return land ? 'Out of your sight. An army may stand here.' : undefined;
  }

  /** For the QA scripts, and in every build: only what is on the map. */
  readonly qa = {
    select: (id: number | null) => this.select(this.units.find(u => u.army.id === id) ?? null),
    look: (hex: string) => this.preview(hex), go: () => this.go(), skip: () => this.skip(), hold: (on: boolean) => { this.held = on; this.changed = true; },
    state: () => ({ selected: this.sel?.army.id ?? null, playing: this.playing, look: this.look?.to ?? null, figures: this.units.map(u => u.fig?.hasMan ?? null), at: this.units.map(u => ({ id: u.army.id, hex: u.army.hex, pos: u.pos, walking: !!u.walk })) }),
  };
}

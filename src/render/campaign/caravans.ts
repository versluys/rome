// The caravans of the tin road on the map (#257): where they stand, how they walk when a turn ends, which one is picked,
// and the roads that are shown with it. armies.ts has the panel, the stage and the pointer and asks this, as it asks
// fleets.ts for ships. Words and ways are in tin-road.ts, what is drawn in ../map/layers/caravans.ts and trade-roads.ts.
//
// Caravans and roads come only from `api.trade`. The state's own list holds everybody's, so nothing here reads it.
// When a turn ends they set out at once and walk on for a few seconds, also when the player is at work again already:
// he never waits for one, except for the moment in which one is taken.
//
// A part of the way may be by sea (#316). There a caravan is a trade ship (../map/layers/traders.ts). At the harbor the one
// goes as the other comes, and both are drawn for a moment: the animals at the town and the ship off its jetty.
import { type CampaignApi, type CampaignEvent, type CampaignState, type CaravanView, type TradeApi, type TradeRoad, peopleOf } from '../../shared/campaign';
import type { FigureMaker } from '../map/layers/armies';
import type { ArmiesInput, ArmyGround } from '../map/army';
import type { PanelFact, PanelState, PanelTab } from '../map/army/panel';
import { facingAt, pointAt, type Route } from '../map/army/route';
import type { Figure, Stage } from '../map/army/stage';
import type { Pack } from '../map/layers/caravan-model';
import type { CaravanLayer, Train } from '../map/layers/caravans';
import type { RoadLine, TradeRoadLayer } from '../map/layers/trade-roads';
import { braceFor, leaveFoam, lengthOf, trader, type Trader } from '../map/layers/trader-motion';
import type { TraderLayer } from '../map/layers/traders';
import { CaravanMarks, type RoadName, type Spot3 } from './caravan-marks';
import type { SeenPlace } from './seen';
import { Squall } from './squall';
import { byRoad, bySea, caravanFact, caravanTab, caravanTip, caravanWords, fateWords, goodsOf, legsOf, loadWords, roadFacts, roadsAt, roadsOf, seaPlace, stateOf, walked, type Leg, type SeaMap } from './tin-road';

/** As in ../map/layers/caravans.ts, which is loaded with the figures: size beside an army, and where its two ends are, metres of its own. */
const SIZE = 0.17, HEAD = 2.15, TAIL = 3.5, NEXT = 2.5;
/** Its pace, metres of its own a second, and how long a turn's walk takes at most, seconds. One that is about to be taken is there sooner. */
const WALK = 2, WALK_S = 5.5, DOOM_S = 2.2;
/** Seconds to come into sight or go out of it, and those of the moment in which one is taken. */
const FADE_S = 0.4, TAKEN_S = 2;
/** Room round an army for a caravan beside it, and between two caravans, metres of an army's man and of a caravan. */
const ARMY_ROOM = 0.7, ROW = 1.25;
/** Half the length of a warship on the map, or a little more, metres of an army's man. */
const WARSHIP_ROOM = 0.8;
/** A string that stands still is seen from the side, or nearly: its heading is never closer to north or south than this (sine). */
const PROFILE = 0.62;
/** A voyage: the least pace, metres of an army's man a second, and how long a turn that goes by sea takes at most, seconds, with the walk before and after it. */
const SAIL = 0.9, SEA_S = 6.5, SEA_DOOM_S = 3.2;
/** Seconds in which animals become a ship at the harbor, and those the next piece of the way waits for that. */
const CHANGE_S = 0.75, WAIT_S = 0.4;
/** How fast a ship turns, radians a second, how long it takes to go down, and how long its wake is seen when it lies still, seconds. */
const HELM = 2.4, SINK_S = 2.4, CALM_S = 1.7;

/** `legs`: the pieces of the way, on land or at sea, and `n` the one it is on. */
interface Stretch { readonly sea: boolean; readonly route: Route; readonly end: number; readonly pace: number }
interface Walk { readonly legs: readonly Stretch[]; n: number; wait: number; readonly then: 'stays' | 'arrives' | 'gone' | 'taken'; readonly done: () => void }
export interface Carter extends Train {
  view: CaravanView;
  /** Where it is on the road, km, and how far beside it is drawn: next to a town, an army or another caravan. */
  bx: number; bz: number; ox: number; oz: number;
  walk: Walk | null; s: number;
  /** It grows (1) or goes (-1). */ fade: -1 | 0 | 1;
  /** It is to be gone when it has faded, or in this hex. */ next: string | null;
  /** Seconds since it was taken, or null. */ taken: number | null;
  /** Its walk to the place where it is taken. */ doom: Promise<void> | null;
  /** The ship, from the first time it is at sea. It is there while `sea` is on, and `aboard` is how far the change has come, 0 on land to 1. */ boat?: Trader; sea: boolean; aboard: number;
  /** A storm that sinks it. */ sky: Squall | null;
  readonly box: [number, number, number, number];
}

/** What armies.ts lends. */
export interface Yard {
  readonly i: ArmiesInput; readonly api: CampaignApi & { readonly trade: TradeApi }; readonly ground: ArmyGround; readonly stage: Stage<Figure>;
  state(): CampaignState;
  /** Armies and fleets: a caravan steps aside for them. */ figures(): readonly Figure[];
  /** Whether he sees this hex now. */ sees(hex: string): boolean;
  /** The places he knows, by hex. */ placeAt(hex: string): SeenPlace | undefined;
  /** Whose army, by name, stands where. Only those he sees. */ armies(): readonly { readonly name: string; readonly hex: string }[];
  line(hexes: readonly string[]): Route;
  /** The water, or null in a world without ships. */ readonly water: Water | null;
  tabs(hex: string): PanelTab[];
  /** Bring a point into the window. */ show(at: [number, number]): void;
}
/** What fleets.ts knows of the water and lends for this. */
export interface Water {
  readonly map: SeaMap;
  stand(hex: string): [number, number]; route(hexes: readonly string[]): Route; wet(x: number, z: number): boolean;
  /** What a hex of water is called, and the harbor in one. */ waters(hex: string): string; port(hex: string): string | undefined;
  /** The ways by sea, or none. */ lanes(s: CampaignState): readonly TradeRoad[];
}
interface Drawn { readonly road: TradeRoad; readonly legs: readonly { readonly sea: boolean; readonly route: Route }[] }
const lengthTo = (r: Route): number => r.cum[r.cum.length - 1]!;

export class Caravans {
  readonly units: Carter[] = [];
  sel: Carter | null = null;
  private layer: CaravanLayer | null = null; private lines: TradeRoadLayer | null = null; private ships: TraderLayer | null = null; private readonly marks: CaravanMarks | null;
  /** Those he sees when the turn is over. */ private later: ReadonlyMap<number, CaravanView> | null = null;
  private roads_: { s: CampaignState; all: readonly TradeRoad[]; drawn: Map<string, Drawn> } | null = null;
  private lit = ''; private lent: readonly RoadLine[] = [];
  private dist = 0; private stirred = true; private settling = 0;
  private crowd = new Float32Array(0); private crowded = 0;
  private readonly regionOf = new Map<string, string>();
  private readonly at3 = { x: 0, y: 0 };
  private boxes_: [number, number, number, number][] = [];

  constructor(private readonly d: Yard) {
    for (const r of d.i.network.regions.regions) for (const h of r.hexes) this.regionOf.set(h, r.id);
    this.marks = typeof document.createElement === 'function' ? new CaravanMarks(d.i.root, d.i.camera) : null;
  }

  // ---- the state ----

  /** Bring them in line with what he sees. Those that still walk go on. */
  sync(s: CampaignState, fade: boolean): void {
    const now = this.d.api.trade.caravans(s);
    this.later = null;
    for (const u of [...this.units]) { const v = now.get(u.view.id); if (v) this.see(u, v); else if (!u.walk && u.taken === null) this.leave(u, fade); }
    for (const v of now.values()) if (!this.unit(v.id)) this.add(v, fade);
    if (this.sel && !now.has(this.sel.view.id)) this.clear();
    this.stirred = true;
  }
  private see(u: Carter, v: CaravanView): void {
    const moved = u.view.hex !== v.hex;
    u.view = v; u.packs = packsOf(v);
    if (moved && !u.walk && u.next === null) this.stand(u);
    if (u.fade < 0 && u.next === null) u.fade = 1;
  }
  /** While his armies march: who has come into sight by now, and who is out of it. */
  glimpse(now: CampaignState): void {
    if (this.later) return; // the end of a turn: they are on their way
    const seen = this.d.api.trade.caravans(now);
    for (const v of seen.values()) { const u = this.unit(v.id); if (u) this.see(u, v); else this.add(v, true); }
    for (const u of [...this.units]) if (!seen.has(u.view.id) && !u.walk) this.leave(u, true);
  }
  unit(id: number): Carter | undefined { return this.units.find(u => u.view.id === id); }
  private add(v: CaravanView, fade: boolean): Carter {
    const u: Carter = { view: v, x: 0, z: 0, bx: 0, bz: 0, ox: 0, oz: 0, face: 0, tx: 0, tz: -1, speed: 0, grow: fade ? 0 : 1, fade: fade ? 1 : 0, next: null, faction: peopleOf(v.from), packs: packsOf(v), selected: false, pony: (v.id * 0.37) % 1, man: (v.id * 0.61) % 1, walk: null, s: 0, taken: null, doom: null, box: [0, 0, 0, 0], sea: false, aboard: 0, sky: null };
    this.stand(u);
    this.units.push(u); this.units.sort((a, b) => a.view.id - b.view.id);
    this.stirred = true;
    this.fetch();
    return u;
  }
  /** Put it in its hex, looking the way it goes. */
  private stand(u: Carter): void {
    const { net, stand } = this.d.ground;
    if (u.view.afloat && this.d.water) { this.moor(u, this.d.water); return; }
    u.sea = false; u.aboard = 0;
    const p = stand(u.view.hex), ahead = u.view.way?.[Math.min(2, u.view.way.length - 1)], to = ahead ? net.centre(ahead) : null;
    [u.bx, u.bz] = p; u.speed = 0; u.x = p[0] + u.ox; u.z = p[1] + u.oz;
    let dx = to ? to[0] - p[0] : 1, dz = to ? to[1] - p[1] : 0;
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    if (Math.abs(dx) < PROFILE) { dx = PROFILE * (dx < 0 ? -1 : 1); dz = Math.sqrt(1 - PROFILE * PROFILE) * (dz < 0 ? -1 : 1); }
    u.face = Math.atan2(dx, dz); u.tx = -dx; u.tz = -dz;
    this.stirred = true;
  }
  /** The same at sea. */
  private moor(u: Carter, water: Water): void {
    const b = this.launch(u), at = water.stand(u.view.hex), way = u.view.way?.[Math.min(2, u.view.way.length - 1)], to = way ? water.stand(way) : null;
    [b.x, b.z] = at; b.way = b.heel = 0; b.marks = 0; u.sea = true; u.aboard = 1; u.speed = 0;
    b.face = aslant(to ? Math.atan2(to[0] - at[0], to[1] - at[1]) : b.face); b.brace = braceFor(b.face, 0);
    this.stirred = true;
  }
  /** It has a ship from now on. */
  private launch(u: Carter): Trader { if (!u.boat) { u.boat = trader(); u.boat.clock = u.view.id * 1.7; this.fetch(); } return u.boat; }
  /** Where it is drawn. */
  private place(u: Carter): readonly [number, number] { return u.sea && u.boat ? [u.boat.x, u.boat.z] : [u.x, u.z]; }
  private leave(u: Carter, fade: boolean): void { if (fade && u.grow > 0) { u.fade = -1; u.next = null; } else this.drop(u); }
  private drop(u: Carter): void {
    const i = this.units.indexOf(u);
    if (i < 0) return;
    if (this.sel === u) this.clear();
    u.sky?.gone();
    this.units.splice(i, 1); this.stirred = true;
  }

  // ---- the end of a turn ----

  /** The turn has ended: they all set out, each along the way it took as far as he may know it. */
  setOut(after: CampaignState, events: readonly CampaignEvent[]): void {
    const now = this.later = this.d.api.trade.caravans(after), road = this.d.ground.map.road, { water, stage } = this.d;
    for (const u of [...this.units]) {
      const was = u.view, v = now.get(was.id), e = events.find(x => x.kind === 'caravan' && x.caravan === was.id), fate = e?.fate;
      this.arrive(u); // it may still be on its way from the turn before
      if (!this.units.includes(u)) continue;
      const taken = fate === 'taken' || fate === 'raided' || fate === 'sunk', home = fate === 'arrives', to = taken ? e!.hex : home ? was.way?.[was.way.length - 1] : v?.hex;
      if (v) { u.view = v; u.packs = packsOf(v); }
      if (fate === 'turns back' || !to) { this.leave(u, true); continue; }
      if (to === was.hex) { if (taken) u.doom = Promise.resolve(); else if (home) this.leave(u, true); continue; }
      const sees = (h: string): boolean => was.mine || this.d.sees(h), own = was.mine ? walked(was, to) : null, end = !!(v ?? (taken ? was : undefined))?.afloat, path = own ?? (was.afloat || end ? null : byRoad(road, was.hex, to, sees));
      const way: Leg[] | null = path ? legsOf(path, was.ship, was.afloat) : water && !own ? bySea(road, water.map, was.hex, !!was.afloat, to, end, sees) : null;
      // Somebody else's that was out of his sight in between goes here and comes up there.
      if (!way || (!water && way.some(l => l.sea))) { if (taken) { this.put(u, to); u.doom = Promise.resolve(); } else { u.fade = -1; u.next = to; } continue; }
      const routes = way.map(l => (l.sea ? water!.route(l.hexes) : this.d.line(l.hexes))), sails = way.some(l => l.sea);
      if (!routes.some(r => r.pts.some((p, i) => i % 8 === 0 && stage.inWindow(p)))) { if (taken) { this.put(u, to); u.doom = Promise.resolve(); } else if (home) this.drop(u); else this.stand(u); continue; }
      // A voyage is ten times as long as a walk, and each piece of the way is to be seen, so a long one has less than its share of the time.
      const k = stage.scale(), all = taken ? (sails ? SEA_DOOM_S : DOOM_S) : sails ? SEA_S : WALK_S, share = routes.map(r => Math.sqrt(lengthTo(r))), sum = share.reduce((n, x) => n + x, 0) || 1;
      const legs = routes.map((route, i): Stretch => { const end = lengthTo(route), { sea } = way[i]!; return { sea, route, end, pace: Math.max((sea ? SAIL : WALK * SIZE) * k, end / Math.max(0.1, (all * share[i]!) / sum)) }; });
      const walk = new Promise<void>(done => { u.walk = { legs, n: 0, wait: 0, then: taken ? 'taken' : home ? 'arrives' : v ? 'stays' : 'gone', done }; u.s = 0; u.speed = 0; u.fade = 0; u.grow = 1; });
      this.begin(u);
      if (taken) u.doom = walk;
    }
  }
  /** The news of one that sets out: it is there now. */
  told(e: CampaignEvent): void { const v = e.caravan === undefined ? undefined : this.later?.get(e.caravan); if (v && e.fate === 'sets out' && !this.unit(v.id)) this.add(v, true); }
  private put(u: Carter, hex: string): void { if (u.sea && u.boat && this.d.water) [u.boat.x, u.boat.z] = this.d.water.stand(hex); else [u.bx, u.bz] = this.d.ground.stand(hex); this.stirred = true; }
  /** The next piece of its way. From land to sea, or back, it waits until the one has become the other. */
  private begin(u: Carter): void {
    const w = u.walk!, { sea, route } = w.legs[w.n]!, p = pointAt(route, 0);
    u.s = 0; u.speed = 0;
    if (sea) { const b = this.launch(u); if (!u.sea) { [b.x, b.z] = p; b.marks = 0; b.way = 0; b.face = facingAt(route, 0, lengthOf(this.d.stage.scale())); b.brace = braceFor(b.face, 0); } } else if (u.sea) { [u.bx, u.bz] = p; u.ox = u.oz = 0; u.face = facingAt(route, 0, 2); u.tx = -Math.sin(u.face); u.tz = -Math.cos(u.face); }
    if (u.sea !== sea) w.wait = WAIT_S;
    u.sea = sea; this.stirred = true;
  }
  /** It is where it was going. */
  private arrive(u: Carter): void {
    const w = u.walk;
    if (!w) { if (u.next !== null) { u.next = null; u.fade = 0; u.grow = 1; this.stand(u); } return; }
    const last = w.legs[w.legs.length - 1]!, p = pointAt(last.route, last.end), sails = w.legs.some(l => l.sea);
    if (u.sea !== last.sea) { w.n = w.legs.length - 1; this.begin(u); }
    u.walk = null; u.speed = 0; this.settling = Math.max(this.settling, sails ? CALM_S : 0.7); this.stirred = true;
    if (last.sea) { const b = this.launch(u); [b.x, b.z] = p; } else [u.bx, u.bz] = p;
    if (w.then === 'arrives') {
      const { view } = u;
      if (view.to === this.d.state().player && view.load && this.d.stage.inWindow(p)) this.marks?.fate(() => this.spot3(p), () => 30, loadWords(view.load!), `${this.d.placeAt(view.way?.[view.way.length - 1] ?? '')?.name ?? 'Arrived'}`, false);
      this.leave(u, true);
    } else if (w.then === 'gone') this.leave(u, true);
    w.done();
  }
  /** Words over a caravan stand clear of its pennants, px. */
  private readonly over_ = (u?: Carter): number => 14 + (this.d.stage.manPx() / Math.min(2, window.devicePixelRatio || 1)) * (u?.sea ? lengthOf(0.8) : SIZE * 1.65);
  private spot3([x, z]: readonly [number, number]): Spot3 { return [x, this.d.i.ctx.groundY(x, z), z]; }

  /** One has been taken: the map goes there, it comes to the place, and it is gone. `skip`: he does not want to see it. */
  async seize(e: CampaignEvent, skip: () => boolean): Promise<void> {
    const u = e.caravan === undefined ? undefined : this.unit(e.caravan), { water } = this.d, at = !e.hex ? null : water && (u?.view.afloat || e.fate === 'sunk') ? water.stand(e.hex) : this.d.ground.stand(e.hex);
    if (skip() || !at) { if (u) { this.arrive(u); this.drop(u); } return; }
    this.d.show([at[0], at[1]]);
    await u?.doom;
    if (skip() || this.d.i.gone.aborted) { if (u) this.drop(u); return; }
    const own = e.fate !== 'raided', sunk = e.fate === 'sunk', sea = !!u?.sea || sunk, { title, text } = fateWords(u && { ...u.view, ...(u.sea && { afloat: true as const }) }, e.fate);
    if (u) { u.fade = 0; u.taken = 0; u.aboard = Number(u.sea); if (sunk && u.boat) u.sky = new Squall(this.d.i.root, true); }
    this.marks?.fate(() => this.spot3(u ? this.place(u) : at), () => this.over_(u) + (sunk ? (this.d.i.small ? 60 : 105) : 0), title, text, own, sunk ? 'none' : sea ? 'spray' : 'dust'); // over the cloud
    await new Promise<void>(done => { this.over = { left: sunk ? SINK_S : TAKEN_S, done }; });
    if (u) this.drop(u);
  }
  private over: { left: number; done: () => void } | null = null;
  /** Everybody is where he was going, now. */
  arriveAll(): void { for (const u of [...this.units]) this.arrive(u); this.marks?.clear(); this.over?.done(); this.over = null; this.stirred = true; }

  // ---- what is picked ----

  pick(u: Carter): void { this.clear(); this.sel = u; u.selected = true; this.stirred = true; }
  clear(): void { if (this.sel) this.sel.selected = false; this.sel = null; }
  spot(): readonly [number, number] | null { return this.sel && this.place(this.sel); }
  tabsIn(hex: string): PanelTab[] { return this.units.filter(u => u.view.hex === hex && !u.fade).map(u => caravanTab(u.view, u === this.sel)); }
  /** For an army that looks at a hex: the caravans there. */
  factsIn(hex: string): PanelFact[] { return this.units.filter(u => u.view.hex === hex).slice(0, 2).map(u => caravanFact(u.view)); }

  /** The one under a point. `exact`: only on its body, with no room round it for a finger. */
  hit(px: number, py: number, touch: boolean, exact = false): Carter | null {
    let best: Carter | null = null, d = Infinity;
    const pad = exact ? 0 : touch ? 18 : 7; // it is small, a finger is not
    for (const u of this.units) {
      if (u.grow < 0.5 || u.taken !== null || u.fade < 0 || (u.walk && u.walk.then !== 'stays') || !this.frame(u)) continue;
      const [l, t, r, b] = u.box;
      if (px < l - pad || px > r + pad || py < t - pad || py > b + pad) continue;
      const e = Math.hypot(px - (l + r) / 2, py - (t + b) / 2);
      if (e < d) { d = e; best = u; }
    }
    return best;
  }

  // ---- the roads ----

  private roads(): NonNullable<Caravans['roads_']> { const s = this.d.state(); return this.roads_?.s === s ? this.roads_ : (this.roads_ = { s, all: [...this.d.api.trade.roads(s), ...(this.d.water?.lanes(s) ?? [])].sort((a, b) => Number(b.used) - Number(a.used)), drawn: new Map() }); }
  /** The roads that go with a city of his: those that end there, and those his caravans to or from it take. */
  private roadsWith(hex: string): readonly TradeRoad[] {
    const { all } = this.roads(), at = new Set(roadsAt(all, hex));
    for (const u of this.units) if (u.view.mine && (u.view.hex === hex || u.view.way?.[u.view.way.length - 1] === hex)) for (const r of roadsOf(all, u.view)) at.add(r);
    return all.filter(r => at.has(r));
  }
  /** What the panel of a city of his says of them: those in use and those that are cut. The map has the names of the others. */
  cityRoads(p: SeenPlace): { facts: PanelFact[]; lines: string[] } { return p.mine ? roadFacts(this.roadsWith(p.hex).filter(r => r.used || r.cut)) : { facts: [], lines: [] }; }
  /** Show the roads of the caravan or the city that is picked, or none. */
  light(on: boolean, city: SeenPlace | undefined): void {
    const u = on ? this.sel : null, roads = u?.view.mine ? roadsOf(this.roads().all, u.view) : on && city?.mine ? this.roadsWith(city.hex) : [], way = u?.view.mine && u.view.way?.length ? [u.view.hex, ...u.view.way] : null;
    const key = `${roads.map(r => `${r.id}${stateOf(r)}`).join()}|${way?.join(' ') ?? ''}`;
    if (key === this.lit) return;
    this.lit = key;
    const names: RoadName[] = [], lines: RoadLine[] = [];
    for (const r of roads) {
      const { legs } = this.drawn(r), end = legs.reduce((n, l) => n + lengthTo(l.route), 0), first = legs[0]!.route, at = r.cut ? this.cutAt(r, first) : undefined, spots: Spot3[] = [], N = 40;
      for (let i = 0; i <= N; i++) { let d = (end * i) / N, k = 0; while (k < legs.length - 1 && d > lengthTo(legs[k]!.route)) d -= lengthTo(legs[k++]!.route); spots.push(this.spot3(pointAt(legs[k]!.route, d))); }
      for (const l of legs) lines.push({ route: l.route, state: stateOf(r), ...(at !== undefined && { at }), ...(l.sea && { sea: true as const }) });
      const name = r.name.charAt(0).toUpperCase() + r.name.slice(1), turns = `${r.turns} ${r.turns === 1 ? 'turn' : 'turns'}`;
      names.push({ title: r.cut ? `${name} is cut` : name, text: r.cut ?? (r.used ? `In use, ${turns}` : `Open, ${turns}`), state: stateOf(r), spots, best: at === undefined ? N / 2 : Math.round((at / end) * N), ...(at !== undefined && { cut: this.spot3(pointAt(first, at)) }) });
    }
    lines.sort((a, b) => Number(a.state === 'used') - Number(b.state === 'used')); // where two run together the live one lies on top
    if (way) for (const l of this.pieces(legsOf(way, u!.view.ship, u!.view.afloat))) lines.push({ route: l.route, state: 'way', ...(l.sea && { sea: true as const }) });
    this.lent = lines;
    this.fetch();
    this.lines?.show(lines); this.marks?.roads(names);
  }
  private drawn(r: TradeRoad): Drawn { const { drawn } = this.roads(); let d = drawn.get(r.id); if (!d) drawn.set(r.id, d = { road: r, legs: this.pieces(legsOf(r.hexes, r.ship && [...r.ship].sort((a, b) => r.hexes.indexOf(a) - r.hexes.indexOf(b)))) }); return d; }
  private pieces(legs: readonly Leg[]): Drawn['legs'] { return legs.map(({ sea, hexes }) => ({ sea, route: sea && this.d.water ? this.d.water.route(hexes) : this.d.line(hexes) })); }
  /** Where a road is cut, km along it. */
  private cutAt(road: TradeRoad, route: Route): number { return route.marks[Math.max(0, road.hexes.indexOf(road.cutAt ?? ''))]!; }

  // ---- the panel ----

  words(): PanelState {
    const u = this.sel!, v = u.view, { words } = this.d.ground, { water } = this.d, at = words.place(v.hex);
    return { ...caravanWords(v, v.afloat && water ? seaPlace(water.waters(v.hex)) : `Now ${/ region$/.test(at) ? `in the ${at}` : `at ${at}`}`, this.goal(v), v.mine ? roadsOf(this.roads().all, v) : [], this.d.i.touch, h => water?.port(h) ?? words.place(h)), tabs: this.d.tabs(v.hex) };
  }
  private goal(v: CaravanView): string | undefined { const last = v.way?.[v.way.length - 1]; return last && (this.d.placeAt(last)?.name ?? this.d.ground.words.place(last)); }
  /** At the mouse, over one that is not picked. */
  tip(u: Carter): string { return caravanTip(u.view, this.goal(u.view)); }

  // ---- drawing ----

  /** The drawing can be loaded: each part when there is something to draw with it. */
  drawWith(make: FigureMaker): void { this.make = make; this.fetch(); }
  private make: FigureMaker | null = null; private asked = { layer: false, lines: false, ships: false };
  private fetch(): void {
    const { make, asked, d } = this, fail = (e: unknown): void => console.warn('map: the caravans could not be drawn', e);
    if (make?.caravans && this.units.length && !asked.layer) { asked.layer = true; make.caravans().then(l => { if (d.i.gone.aborted) return; this.layer = l; l.visible = this.shown; this.stirred = this.fresh = true; }).catch(fail); }
    if (make?.traders && !asked.ships && this.units.some(u => u.boat || u.view.ship)) { asked.ships = true; make.traders().then(l => { if (d.i.gone.aborted) return; this.ships = l; l.visible = this.shown; this.stirred = this.fresh = true; }).catch(fail); }
    if (make?.roads && this.lent.length && !asked.lines) { asked.lines = true; make.roads().then(l => { if (d.i.gone.aborted) return; this.lines = l; l.setZoom(d.i.camera.dist); l.show(this.lent); l.setVisible(this.shown); this.fresh = true; }).catch(fail); }
  }
  /** Something has been loaded: one frame to show it. */ private fresh = false;
  private shown = true;
  setVisible(on: boolean): void { this.shown = on; if (this.layer) this.layer.visible = on; if (this.ships) this.ships.visible = on; this.lines?.setVisible(on); this.stirred = true; }

  /** One frame. True while anything of it moves. */
  step(dt: number): boolean {
    let any = this.fresh;
    this.fresh = false; this.lag = Math.min(0.12, this.lag + dt);
    if (this.settling > 0) { this.settling -= dt; any = true; for (const u of this.units) if (u.boat && !u.walk) this.calm(u, u.boat, dt); }
    if (this.over) { any = true; this.over.left -= dt; if (this.over.left <= 0) { const { done } = this.over; this.over = null; done(); } }
    if (this.marks?.tick(dt)) any = true;
    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i]!;
      if (u.walk) { any = true; this.go(u, dt); }
      if (u.aboard !== Number(u.sea)) { any = true; u.aboard = Math.max(0, Math.min(1, u.aboard + (u.sea ? dt : -dt) / CHANGE_S)); }
      if (u.taken !== null) { any = true; u.taken += dt; if (u.sky && u.boat) u.boat.sink = Math.min(1, u.taken / SINK_S); else u.grow = Math.max(0, Math.min(1, (TAKEN_S * 0.75 - u.taken) / 0.45)); }
      if (u.fade) {
        any = true; u.grow += (u.fade * dt) / FADE_S;
        if (u.grow >= 1) { u.grow = 1; u.fade = 0; } else if (u.grow <= 0) { u.grow = 0; if (u.next === null) this.drop(u); else { u.next = null; u.fade = 1; this.stand(u); } }
      }
    }
    if (any) this.stirred = true;
    return any;
  }
  private go(u: Carter, dt: number): void {
    const w = u.walk!;
    if (w.wait > 0) { w.wait -= dt; return; }
    const leg = w.legs[w.n]!;
    if (leg.sea) this.sail(u, u.boat!, leg, dt); else this.step_(u, leg, dt);
    if (u.s < leg.end - 1e-6) return;
    if (w.n + 1 < w.legs.length) { w.n++; this.begin(u); } else this.arrive(u);
  }
  private sail(u: Carter, b: Trader, w: Stretch, dt: number): void {
    const long = lengthOf(this.d.stage.scale()), want = Math.min(w.pace, Math.max(w.pace * 0.3, (w.end - u.s) * 1.8));
    u.speed += Math.max(-w.pace * dt * 4, Math.min(w.pace * dt * 1.6, want - u.speed));
    u.s = Math.min(w.end, u.s + u.speed * dt);
    [b.x, b.z] = pointAt(w.route, u.s);
    const turn = toward(b.face, facingAt(w.route, Math.min(u.s, w.end - 1), long * 0.6), dt * HELM);
    b.face += turn; b.heel += ((-0.14 * turn) / Math.max(dt, 1e-3) / HELM - b.heel) * Math.min(1, dt * 5);
    b.brace += toward(b.brace, braceFor(b.face, b.brace), dt * 1.8);
    b.way += (Math.min(1, u.speed / (w.pace * 0.7)) - b.way) * Math.min(1, dt * 4);
    leaveFoam(b, long, dt);
  }
  /** It lies still: the wake goes, the sail slackens, and it comes round until its side is seen. */
  private calm(u: Carter, b: Trader, dt: number): void {
    b.way = Math.max(0, b.way - dt * 1.4); b.heel *= Math.max(0, 1 - dt * 4);
    b.face += toward(b.face, aslant(b.face), dt * 0.9); b.brace += toward(b.brace, braceFor(b.face, b.brace), dt * 1.2);
    leaveFoam(b, lengthOf(this.d.stage.scale()), dt);
  }
  private step_(u: Carter, w: Stretch, dt: number): void {
    const k = this.d.stage.scale() * SIZE, want = Math.min(w.pace, Math.max(w.pace * 0.35, (w.end - u.s) * 2.4));
    u.speed += Math.max(-w.pace * dt * 5, Math.min(w.pace * dt * 2.5, want - u.speed));
    u.s = Math.min(w.end, u.s + u.speed * dt);
    const p = pointAt(w.route, u.s), l = NEXT * k, tx = u.bx + u.tx * l - p[0], tz = u.bz + u.tz * l - p[1], n = Math.hypot(tx, tz);
    // The second animal is led: it comes after the first at the length of its rope, wherever that one turns.
    if (n > 1e-6) { u.tx = tx / n; u.tz = tz / n; }
    u.bx = p[0]; u.bz = p[1];
    const to = facingAt(w.route, Math.min(u.s, w.end - 1), Math.max(1.2, k * 1.4));
    let turn = (to - u.face) % (2 * Math.PI); if (turn > Math.PI) turn -= 2 * Math.PI; if (turn < -Math.PI) turn += 2 * Math.PI;
    u.face += Math.max(-dt * 5, Math.min(dt * 5, turn));
  }

  /** Where each is drawn: beside a town, an army and the caravans before it in the list. Only when something has changed. */
  private settle(): void {
    const { stage, i } = this.d, figs = this.d.figures(), k = stage.scale(), S = k * SIZE, ease = this.settling > 0 ? 0.2 : 1;
    if (this.crowd.length < figs.length * 3) this.crowd = new Float32Array(figs.length * 6);
    this.crowded = 0;
    for (const f of figs) { if (f.aside) continue; const p = stage.at(f), o = this.crowded++ * 3; this.crowd[o] = p[0]; this.crowd[o + 1] = p[1]; this.crowd[o + 2] = Math.max(ARMY_ROOM, f.beam ?? 0) * k; }
    for (let a = 0; a < this.units.length; a++) {
      const u = this.units[a]!;
      if (u.boat) this.berth(u, u.boat, a);
      if (u.sea && u.aboard === 1) continue;
      const p = i.beside(u.bx, u.bz), mx = ((Math.sin(u.face) * HEAD + u.tx * TAIL) / 2) * S, half = (Math.abs(Math.sin(u.face) * HEAD - u.tx * TAIL) / 2 + 0.5) * S;
      let [x, z] = p;
      for (let b = 0; b < a; b++) { const o = this.units[b]!; if (o.sea) continue; const gx = Math.abs(x - o.x), gz = z - o.z; if (gx < 4.6 * S && Math.abs(gz) < ROW * S) z += (gz > 0 ? 1 : -1) * (ROW * S - Math.abs(gz)) * Math.min(1, (1 - gx / (4.6 * S)) * 2.5); }
      for (let b = 0; b < this.crowded; b++) {
        const o = b * 3, gap = x + mx - this.crowd[o]!, back = z - this.crowd[o + 1]!, far = Math.abs(back), room = half + this.crowd[o + 2]!, deep = (back > 0 ? 2.6 : 1.4) * k; // behind him he hides more of it
        if (Math.abs(gap) < room && far < deep) x += (gap > 0 ? 1 : -1) * (room - Math.abs(gap)) * Math.min(1, (1 - far / deep) * 2);
      }
      const ox = x - u.bx, oz = z - u.bz, e = u.walk ? 0.12 : ease;
      u.ox += (ox - u.ox) * e; u.oz += (oz - u.oz) * e;
      u.x = u.bx + u.ox; u.z = u.bz + u.oz;
    }
  }
  /** A ship that lies still goes beside the fleets there and the trade ships before it in the list, wherever there is water. */
  private berth(u: Carter, b: Trader, a: number): void {
    const { water } = this.d;
    if (!u.sea || u.walk || u.doom || !water) return;
    const k = this.d.stage.scale(), L = lengthOf(k), [x0, z0] = water.stand(u.view.hex), taken: [number, number, number][] = [];
    for (let j = 0; j < this.crowded; j++) taken.push([this.crowd[j * 3]!, this.crowd[j * 3 + 1]!, WARSHIP_ROOM * k + L * 0.4]);
    for (let j = 0; j < a; j++) { const o = this.units[j]!; if (o.sea && o.boat) taken.push([o.boat.x, o.boat.z, L * 0.8]); }
    const free = (x: number, z: number): boolean => !taken.some(([p, q, r]) => Math.abs(x - p) < r && Math.abs(z - q) < r * 0.8);
    // Over water all the way: beyond a cape there may be a lake.
    const wet = (x: number, z: number): boolean => [0.25, 0.5, 0.75, 1].every(t => water.wet(x0 + (x - x0) * t, z0 + (z - z0) * t));
    let best: readonly [number, number] = [x0, z0];
    if (!free(x0, z0)) search: for (let r = 1; r <= 5; r++) for (const [dx, dz] of BERTHS) { const x = x0 + dx * r * L * 0.5, z = z0 + dz * r * L * 0.5; if (free(x, z) && wet(x, z)) { best = [x, z]; break search; } }
    const e = this.settling > 0 ? 0.2 : 1;
    b.x += (best[0] - b.x) * e; b.z += (best[1] - b.z) * e;
  }
  /** Seconds since they were drawn. */ private lag = 0;
  /** Stand them where the camera sees them now. `moved`: armies have moved as well. */
  draw(moved: boolean): void {
    const { dist } = this.d.i.camera;
    if (moved || this.stirred || dist !== this.dist) { this.dist = dist; this.stirred = false; this.settle(); }
    this.lines?.setZoom(dist);
    for (const u of this.units) if (u.boat) { u.ashore = Math.max(0, Math.min(1, 1.5 - u.aboard * 2)); u.boat.grow = Math.max(0, Math.min(1, u.aboard * 2 - 0.4)) * u.grow; }
    this.layer?.draw(this.units, this.d.stage.scale(), this.d.stage.manPx() * SIZE, this.lag);
    this.ships?.draw(this.units, this.d.stage.scale(), this.d.stage.manPx(), this.lag);
    this.lag = 0;
  }

  /** Its box on the screen, or false when it is behind the camera. */
  private frame(u: Carter): boolean {
    const c = this.d.i.camera, { groundY } = this.d.i.ctx, S = this.d.stage.scale() * SIZE, b = u.box, s = this.at3;
    b[0] = b[1] = Infinity; b[2] = b[3] = -Infinity;
    if (u.sea && u.boat) {
      // Its hull from bow to stern, and its mast.
      const { boat } = u, L = lengthOf(this.d.stage.scale()), y = groundY(boat.x, boat.z), fx = Math.sin(boat.face) * L * 0.48, fz = Math.cos(boat.face) * L * 0.48;
      for (const [x, up, z] of [[fx, 0, fz], [-fx, 0, -fz], [L * 0.22, 0.7 * L, 0], [-L * 0.22, 0.7 * L, 0]] as const) {
        if (!c.project(boat.x + x, y + up, boat.z + z, s)) return false;
        b[0] = Math.min(b[0], s.x); b[1] = Math.min(b[1], s.y); b[2] = Math.max(b[2], s.x); b[3] = Math.max(b[3], s.y);
      }
      return true;
    }
    for (let i = 0; i < 4; i++) {
      const head = i < 2, x = u.x + (head ? Math.sin(u.face) * HEAD : u.tx * TAIL) * S, z = u.z + (head ? Math.cos(u.face) * HEAD : u.tz * TAIL) * S;
      if (!c.project(x, groundY(x, z) + (i % 2 ? 1.9 * S : 0), z, s)) return false;
      b[0] = Math.min(b[0], s.x); b[1] = Math.min(b[1], s.y); b[2] = Math.max(b[2], s.x); b[3] = Math.max(b[3], s.y);
    }
    const w = (b[3] - b[1]) * 0.1 + 3; b[0] -= w; b[2] += w;
    return true;
  }
  /** What they cover on the screen, for the names on the map. The same list each time, filled again. */
  boxes(): readonly [number, number, number, number][] {
    const out = this.boxes_, { root } = this.d.i;
    out.length = 0;
    if (!this.shown) return out;
    for (const u of this.units) if (u.grow > 0.5 && this.frame(u) && u.box[2] > 0 && u.box[0] < root.clientWidth && u.box[3] > 0 && u.box[1] < root.clientHeight) out.push(u.box);
    return out;
  }
  /** What stands over the map: the names of the roads, and the words over one that is taken. */
  overlay(over: readonly (readonly [number, number, number, number])[], foot: (x: number) => number | null): void {
    for (const u of this.units) if (u.sky && u.boat) u.sky.put(this.d.i.camera.toScreen(...this.spot3(this.place(u))));
    this.marks?.update([...over, ...this.boxes()], x => foot(x) ?? this.d.i.root.clientHeight - (x > this.d.i.root.clientWidth - 230 ? 120 : 8), this.d.i.small ? 62 : 82);
  }
  get names(): readonly (readonly [number, number, number, number])[] { return this.marks?.boxes ?? []; }
}

/** Places round a ship, km east and north for each to try. Those to the south come last: its name is there. */
const BERTHS: readonly (readonly [number, number])[] = [[1, 0], [-1, 0], [0.8, 0.6], [-0.8, 0.6], [0, 1], [0.9, -0.5], [-0.9, -0.5]];
/** How far to turn from one heading toward another, the short way round and no more than `most`. */
const toward = (a: number, to: number, most: number): number => { let d = (to - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return Math.max(-most, Math.min(most, d)); };
/** The heading nearest to this one in which a ship that lies still shows its side and its sail. */
function aslant(face: number): number { const x = Math.sin(face), z = Math.cos(face), side = x < 0 ? -1 : 1; return Math.atan2(side * Math.max(0.8, Math.abs(x)), Math.max(-0.6, Math.min(0.35, z))); }

const PLAIN: readonly [Pack, Pack] = ['hidden', 'hidden'];
/** What its two animals carry: one kind of metal, or one each of two. */
export function packsOf(v: CaravanView): readonly [Pack, Pack] { const g = goodsOf(v.load); return g.length ? [g[0]!, g[1] ?? g[0]!] : PLAIN; }

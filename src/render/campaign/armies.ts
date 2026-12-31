// The campaign's armies on the map (#253). It draws what the state says and turns clicks into orders.
// Where an army can go, the way it takes and why it cannot come from the engine (`reach`, `plan` and the
// refusals of `apply`); src/render/map/army/words.ts only adds what slows it.
// The panel shows states, numbers and refusals. How it is done and what they mean is in its tooltips (#300).
// It knows only the armies and places the player sees (seen.ts, #280, #297). The state itself holds everybody, so
// nothing here reads its armies or its garrisons.
// The state moves on as soon as an order is given, and then it knows all the ground the army will walk over.
// So while armies walk, what he sees and knows is asked hex by hex of the state before the order (#287).
import { FACTION_NAMES, yearOf, seasonOf, MARCH_UNIT, type CampaignApi, type CampaignEvent, type CampaignOrder, type CampaignState, type ForceView, type Ground, type PlaceId, type PlannedMarch, type SeaOrder, type SiteView, peopleOf } from '../../shared/campaign';
import { NARROW_PASSES, type HexRecord } from '../../shared/hexmap';
import { neighbours, SEASONS, stepKey, type Path } from '../../shared/march';
import { armyGround, type ArmiesInput, type ArmyGround, type MapArmies } from '../map/army';
import { joinTips } from '../../ui/tip';
import { ArmyPanel, END_TURN, restTips, type PanelAct, type PanelFact, type PanelState, type Tag } from '../map/army/panel';
import { buildRoute, type Route } from '../map/army/route';
import { AT_EASE, Stage, type Figure } from '../map/army/stage';
import { SEASON_WORDS } from '../map/army/words';
import type { FigureMaker } from '../map/layers/armies';
import type { Row } from '../map/holdings';
import { FogLayer } from '../map/layers/fog';
import { HeldLayer } from '../map/layers/held';
import { MarchLayer } from '../map/layers/march';
import { mapColorOf } from '../map/layers/regions';
import { aimAt, aimWords, cityWords, claimFacts, placeAim, placeWords, type Aim, type AimWords, type PlaceAim } from './aim';
import { Caravans, type Carter } from './caravans';
import { EnvoyMarks } from './envoy-marks';
import { sizeWords } from './cities';
import { Fleets, isSailor, type Sailor } from './fleets';
import { boardPlan, boardTip, harborName, squadrons, type OwnFleet } from './sea';
import { seaMap } from './tin-road';
import { film, type Cue, type Shot, type Walk } from './film';
import { FOUND_ACT, foundAct, foundWords, guardFacts, LEAVE_ACT, pickSettlers, SETTLE_ACT, siteRows, sitesAt, type FoundOrder } from './found';
import { before, CAMP_ACT, campsAt, campState, leaves, LEAVE_SIEGE, readyAt, SHUT, SIEGE_ACT, siegeWords, threats, type CampOrder } from './siege';
import { armyOffers, HOLD, NARROWS, placeOffers, type Offer, type Offers } from './ranks';
import { rosterHtml, cards, cardTips, garrisonWords, inspect, inspectPlace, shortName, tabs, tagText, upper } from './roster';
import { called, cityOf, count, generalsIn, insideWords, look, lookPlaces, menOf, type OwnArmy, type SeenArmy, type SeenPlace, type SeenUnit } from './seen';

interface Marcher extends Figure {
  army: SeenArmy;
  /** `k`: the number on `path` of the hex he is in. `cues`: what is still to be shown on his way. `cued`: what is on show. */
  walk: { end: number; pace: number; path: readonly string[]; k: number; cues: Cue[]; cued: Promise<void>[]; done: () => void } | null;
}
/** An army that slips away runs at this pace or faster, metres a second of the figure (stage.ts). */
const RUN = 2.9;
/** How near the camera comes when he chooses where an army goes ashore, and to show him one of his forces, km. */
const LAND_KM = 110, SHOW_KM = 260;
/** Another faction's march takes at most about this long to show, seconds, so the end of a turn is soon over. */
const OTHERS_S = 2.6;

export interface Commands {
  state(): CampaignState;
  march(army: number, to: string): void;
  halt(army: number): void;
  endTurn(): void;
  /** Splitting, joining, garrisons, to hold, to found a town, and everything to do with ships. */
  order(o: Extract<CampaignOrder, { kind: 'split' | 'join' | 'gather' | 'garrison' | 'muster' | 'stand' | 'found' }> | CampOrder | SeaOrder): void;
  /** The panel of one of his places: what it earns and trains. */
  city(place: string): void;
  /** An event is on show now: say it. */
  tell(e: CampaignEvent): void;
  /** He picks something, or lets go of it. */
  picks?(): void;
  /** The window with the other factions (#378). Missing in a campaign without treaties. */
  treaties?(): void;
}

type Own = Marcher & { army: OwnArmy };
/**
 * The way to a hex, the army or place met at the end of it, and why there is none. `bar`: the army or the garrison
 * that ends the way before the goal, because it holds the ground there.
 */
interface Way { to: string; plan: PlannedMarch | null; route: Route | null; foe?: SeenArmy; aim?: Aim; /** His own city, when he stands in one. */ city?: SeenPlace; place?: SeenPlace; siege?: PlaceAim; bar?: SeenArmy | SeenPlace; why?: string }
/**
 * One of his own that the picked one is to meet (Eric, Dec 25: a press on the map is an order to whoever is picked): an army
 * joins an army or goes aboard a fleet, and a fleet takes an army aboard or joins a fleet. Without an order it cannot be done, and `lines` says why.
 */
interface Meet { readonly with: Marcher | Sailor; readonly title: string; readonly go: string; readonly order?: Extract<CampaignOrder, { kind: 'gather' }> | SeaOrder; readonly facts: readonly PanelFact[]; readonly lines: readonly string[]; /** The way the army walks to it, when they are not in one place. */ readonly way?: Way }
const isPlace = (x: SeenArmy | SeenPlace): x is SeenPlace => 'inside' in x;

const one = (n: number): string => (Math.round(n * 10) / 10).toFixed(1);

export class CampaignArmies implements MapArmies {
  readonly ground: ArmyGround;
  readonly panel: ArmyPanel;
  private readonly units: Marcher[] = [];
  /** His fleets, others' and the harbors. Null in a world without ships. */
  private readonly sea: Fleets | null = null;
  /** The caravans he sees (#257). Null in a world without trade. */
  private readonly tin: Caravans | null = null;
  /** His envoys (#378). Null in a campaign without treaties. */
  private readonly envoys: EnvoyMarks | null = null;
  /** Armies and fleets: they make room for each other. */
  private all: readonly Figure[] = [];
  private readonly stage: Stage<Figure>;
  private readonly layer: MarchLayer;
  private readonly fog: FogLayer;
  private readonly heldLayer: HeldLayer;
  /** The capitals and towns he knows of, by id and by hex. */
  private places: ReadonlyMap<PlaceId, SeenPlace> = new Map(); private placeAt: ReadonlyMap<string, SeenPlace> = new Map();
  /** The capital or town whose panel is open. Never together with a picked army. */
  private city: PlaceId | null = null;
  /** The harbors where a town can be founded or is being built, by hex (#316). */
  private sites: ReadonlyMap<string, SiteView> = new Map();
  /** He picks who of the army stays to found one, and what the gold button then orders. */
  private founding: { readonly first: readonly number[]; order?: FoundOrder } | null = null;
  /** He picks how the army breaks into this walled city (#373). */
  private breaking: SeenPlace | null = null;
  /** The panel asks him something, so a press on the map neither orders nor picks. */
  private get asking(): boolean { return !!this.founding || !!this.breaking; }
  /** The unit cards he has picked, and the orders the panel offers for them. */
  private picks: ReadonlySet<number> = new Set(); private offers: Offers = { list: [] };
  /** The ground held against the army he has picked: hex to army. */
  private holds: ReadonlyMap<string, number> = new Map();
  /** What he sees on the map now, and every hex he has ever seen. */
  private sight: ReadonlySet<string> = new Set(); private known: ReadonlySet<string> = new Set();
  /** The state the map showed last: while armies walk, the one before the order. */
  private base: CampaignState;
  /** The state after it. */
  private after: CampaignState | null = null;
  /** Where his armies are on the screen, while they walk. */
  private readonly posts = new Map<number, string>();
  /** The armies in sight when all have walked, and those that went out of sight on the way. */
  private later: ReadonlySet<number> = new Set(); private readonly lost = new Map<number, SeenArmy>(); private risk: ReadonlySet<number> = new Set();
  private readonly allowance: number;
  private make: FigureMaker | null = null;
  private sel: Marcher | null = null;
  /** The way being looked at, before the order is given. */
  private look: Way | null = null;
  private meet: Meet | null = null;
  /** What the tooltip at the mouse says while it rests on the hex he points at. */
  private said = ''; private resting: { x: number; y: number } | null = null; /** It says who is inside the town whose flag the mouse is on. */ private named = false;
  private changed = true;
  private lit = '';
  /** Armies are walking for the player to see. */
  private playing = false; private skipping = false; /** Picking the armies that are to come to his. */ private gathering = false; private readonly group = new Set<number>();
  /** The camera goes with this army, and keeps the one that runs from it in the window too. */
  private follow: Figure | null = null; private prey: Marcher | null = null;
  /** The camera's distance as this left it, or null once the player has zoomed himself. */
  private zoom: number | null = null;
  /** When the walking last ended. */
  private stopped = -Infinity;
  private held = false;

  constructor(private readonly i: ArmiesInput, private readonly api: CampaignApi, private readonly on: Commands) {
    this.ground = armyGround(i);
    this.allowance = this.ground.map.rules.allowance;
    this.layer = new MarchLayer(i.ctx, this.ground.radiusM);
    this.fog = new FogLayer(i.ctx, i.network.regions.regions.flatMap(x => x.hexes), this.ground.radiusM);
    this.heldLayer = new HeldLayer(i.ctx, this.ground.radiusM);
    this.panel = new ArmyPanel(i.root);
    this.panel.stack = true; this.panel.touch = i.touch; this.panel.folds = i.small;
    this.panel.onFold = () => { if (this.sel) { this.uncover(this.stage.at(this.sel), this.before()); return; } const at = this.city ? this.ground.net.centre(this.places.get(this.city)!.hex) : this.sea?.spot() ?? this.tin?.spot(); if (at) this.uncover(at); };
    this.stage = new Stage<Figure>({ ...i, apart: true, ...(i.water && { wet: i.water.wet }) }, () => this.all);
    const { sea } = api;
    if (sea && i.water) this.sea = new Fleets({
      i, water: i.water, api: { ...api, sea }, ground: this.ground, panel: this.panel, stage: this.stage, layer: this.layer, state: () => on.state(), order: o => on.order(o), picks: () => this.picks, figures: () => this.all, changed: () => this.crowd(),
      placeAt: hex => this.placeAt.get(hex), armiesAt: hex => this.units.flatMap(u => (this.mine(u) && u.army.hex === hex ? [u.army] : [])), tabs: hex => this.tabsOf(hex), site: hex => this.sites.get(hex),
    });
    const { trade } = api, { water } = i, fleets = this.sea;
    if (trade) this.tin = new Caravans({
      water: water && sea && fleets ? {
        map: seaMap(new Set(i.movement?.hexes.flatMap(h => (h.water ? [h.id] : [])) ?? []), water.rivers, new Set(i.movement?.harbors.map(h => h.hex) ?? [])), stand: h => fleets.net.stand(h), route: hexes => fleets.net.route(hexes), wet: water.wet, waters: h => fleets.waters(h),
        port: h => { const p = fleets.harborIn(h); return p && harborName(p); }, lanes: s => sea.lanes?.(s) ?? [],
      } : null,
      i, api: { ...api, trade }, ground: this.ground, stage: this.stage, state: () => on.state(), figures: () => this.all, sees: hex => this.sight.has(hex), placeAt: hex => this.placeAt.get(hex), armies: () => this.units.map(u => u.army),
      line: hexes => this.along(this.ground.stand(hexes[0]!), hexes), tabs: hex => this.tabsOf(hex), show: at => this.show(at),
    });
    if (on.treaties && api.diplomacy && typeof document.createElement === 'function') this.envoys = new EnvoyMarks({ root: i.root, camera: i.camera, centre: hex => this.ground.net.centre(hex), groundY: i.ctx.groundY, place: p => this.places.get(p)?.name, built: hex => this.placeAt.has(hex), press: () => on.treaties!() });
    this.panel.setButton('End turn', END_TURN);
    this.panel.onMarch = () => this.go();
    this.panel.onStop = () => { if (this.sea?.commands) this.sea.stop(); else if (this.sel) this.on.halt(this.sel.army.id); };
    this.panel.onClose = () => this.select(null);
    this.panel.onNext = () => this.next();
    this.panel.onUnit = id => { const now = new Set(this.picks); if (!now.delete(id)) now.add(id); this.pickUnits(now); };
    this.panel.onTab = id => { if (id.startsWith('p:')) this.pickPlace(id.slice(2)); else if (id.startsWith('f:')) this.pickFleet(this.sea?.unit(Number(id.slice(2))) ?? null); else if (id.startsWith('h:')) this.openHarbor(id.slice(2)); else if (id.startsWith('c:')) this.pickCaravan(this.tin?.unit(Number(id.slice(2))) ?? null); else this.select(this.units.find(u => `a:${u.army.id}` === id) ?? null); };
    this.panel.onAct = id => this.act(id);
    // A press meant for Skip that comes a moment too late must not end the turn.
    this.panel.onEndTurn = () => { if (this.playing) this.skip(); else if (performance.now() - this.stopped > 600) this.on.endTurn(); };
    i.gone.addEventListener('abort', () => { for (const u of this.units) { const w = u.walk; u.walk = null; w?.done(); } this.sea?.arriveAll(); this.tin?.arriveAll(); });
    this.sync(this.base = on.state());
  }

  // ---- the state ----

  /** Bring the figures and the shading in line with what he sees now. An army already drawn in its hex stays where it stands. */
  sync(s: CampaignState, fade = false): void {
    this.base = s; this.posts.clear(); this.lost.clear();
    const seen = look(this.api, s);
    for (const u of [...this.units]) if (!seen.some(a => a.id === u.army.id)) this.drop(u);
    for (const army of seen) this.place(army).route = null;
    this.places = lookPlaces(this.api, s); this.placeAt = new Map([...this.places.values()].map(p => [p.hex, p]));
    if (this.city && !this.places.has(this.city)) this.city = null;
    this.sites = sitesAt(this.api, s); this.founding = this.breaking = null;
    this.markPlaces();
    const here = new Set(this.pickable().map(u => u.id));
    this.picks = new Set([...this.picks].filter(id => here.has(id)));
    this.sea?.sync(s);
    this.tin?.sync(s, fade);
    this.envoys?.sync(this.api.diplomacy!.envoys(s).values(), matchMedia('(prefers-reduced-motion:reduce)').matches);
    this.season(s);
    this.countIdle(seen, s);
    this.look = this.meet = null;
    this.refresh();
    this.see(this.api.ground(s), fade);
  }
  /** How big each place is, and whether it can grow. */
  private sizes: ReadonlyMap<PlaceId, NonNullable<ReturnType<typeof sizeWords>>> = new Map();
  /** Whose each place is, whether anybody guards it, and the flags of the generals inside. */
  private markPlaces(): void {
    this.sizes = new Map([...this.places.keys()].flatMap(id => { const w = sizeWords(this.api, this.base, id); return w ? [[id, w] as const] : []; }));
    this.i.onPlaces?.(new Map([...this.places].map(([id, p]) => { const generals = generalsIn(p).length; return [id, { faction: p.faction, ...(p.inside !== 'unseen' && { guard: p.inside === 'nobody' ? 'no' as const : 'in' as const }), ...(generals && { generals }), ...(p.walled && { walled: true as const }), ...(p.mine && before(this.units.map(u => u.army), id).length && { sieged: true as const }), ...(this.sizes.get(id)?.ready && { grows: true as const }) }]; })));
  }
  /** A general of his who goes in, marches out or comes of age has his flag with the news of it, and not only when all have walked. */
  private manned(id: PlaceId): void {
    const p = this.after && lookPlaces(this.api, this.after).get(id);
    if (p?.mine && this.places.get(id)?.mine) { this.places = new Map(this.places).set(id, p); this.markPlaces(); }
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
    const now = { ...this.base, armies };
    this.see(this.api.groundFrom(this.sea?.posted(now) ?? now, u.army.id, u.army.hex), true);
    this.tin?.glimpse(now);
    this.leave();
  }
  /** His fleets have come into other hexes on the screen. */
  private lookOut(): void { if (!this.skipping && this.sea) { this.see(this.api.ground(this.sea.posted(this.base)), true); this.leave(); } }
  private leave(): void {
    // Somebody he left behind goes back into the dark now, not when his army has arrived.
    for (const x of [...this.units]) if (!x.army.mine && !x.walk && !this.sight.has(x.army.hex) && !this.later.has(x.army.id)) { this.lost.set(x.army.id, x.army); this.drop(x); }
  }
  /** Stand an army in its hex, with a new figure when it was not on the map. */
  private place(army: SeenArmy): Marcher {
    const id = String(army.id);
    let u = this.units.find(x => x.army.id === army.id);
    if (!u) {
      u = { army, pos: this.ground.stand(army.hex), facing: AT_EASE, route: null, s: 0, speed: 0, walk: null, get hex() { return this.army.hex; }, get walking() { return !!this.walk; } };
      this.units.push(u); this.crowd();
      this.panel.addTag(id, '', mapColorOf(army.faction));
      this.dress(u);
    } else if (u.army.hex !== army.hex) { u.pos = this.ground.stand(army.hex); u.route = null; }
    u.army = army; u.s = 0;
    this.panel.nameTag(id, tagText(army), army.mine && !!army.stand);
    this.changed = true;
    return u;
  }
  private season(s: CampaignState): void {
    this.panel.setTurn(SEASON_WORDS[seasonOf(s.turn)], `Year ${yearOf(s.turn)}`);
    this.i.onSeason(seasonOf(s.turn));
  }
  /** Who is on the stage has changed. */
  private crowd(): void { this.all = [...this.units, ...(this.sea?.units ?? [])]; this.changed = true; }
  private drop(u: Marcher): void {
    if (this.sel === u) this.select(null);
    this.units.splice(this.units.indexOf(u), 1); this.crowd();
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
      this.sea?.drawWith(make);
      this.tin?.drawWith(make);
      this.changed = true;
    } catch (e) { console.warn('map: the armies could not be drawn', e); }
  }

  private mine(u: Marcher): u is Own { return u.army.mine; }
  /** The army picked, when it is one the player commands. */
  private own(): Own | null { return this.sel && this.mine(this.sel) ? this.sel : null; }
  /** An army of his that has stood still so far this turn, is not on its way anywhere, and was not told to hold. */
  private idle(a: SeenArmy): boolean { return a.mine && a.left >= this.allowance * MARCH_UNIT && !a.goal && !a.stand && !a.camp?.works?.turns && this.ships(a) === undefined; }
  /** The fleet that one of his armies is on its way aboard, or waits beside. */
  private ships(a: SeenArmy): OwnFleet | undefined { const id = this.on.state().armies.find(x => x.id === a.id)?.boards, f = id === undefined ? undefined : this.sea?.unit(id)?.fleet; return f?.mine ? f : undefined; }
  /** The button over End turn: how many of his armies have not moved, and how many of his fleets lie out in the winter. */
  private countIdle(seen: readonly SeenArmy[], s: CampaignState): void {
    const idle = seen.filter(a => this.idle(a)).length;
    const ships = this.sea?.units.some(u => u.fleet.mine);
    this.risk = new Set(this.sea?.inDanger(s));
    const risk = this.risk.size, says = [idle && `${count(idle, 'army', 'armies')} not moved`, risk && `${count(risk, 'fleet', 'fleets')} in danger`].filter(Boolean).join('\n');
    this.panel.setNext(ships || seen.some(a => a.mine) ? { label: says || (ships ? 'Next' : 'Next army'), waiting: !!says, ...(risk && { tip: 'A fleet that lies at sea when a winter turn ends may be struck by a storm. This shows it too. In a harbor, a bay or a river it is safe.' }) } : null);
  }
  /** The cards he can pick: the units of his picked army or place, or the squadrons of his picked fleet. */
  private pickable(): readonly { readonly id: number }[] { const own = this.own(), p = this.city ? this.places.get(this.city) : undefined; return own ? own.army.units : p?.mine ? p.units : this.sea?.pickable() ?? []; }
  private who(a: SeenArmy) { return { season: seasonOf(this.on.state().turn), faction: peopleOf(a.faction) }; }

  // ---- showing what happened ----

  /**
   * Show the events of an order one after the other (film.ts), armies that march at the same time walking
   * together, then the new state. Comes back when that is done, or when the player skips it.
   */
  async play(events: readonly CampaignEvent[], after: CampaignState): Promise<void> {
    this.playing = true; this.skipping = false; this.after = after;
    this.look = this.meet = null; this.sea?.forget();
    this.season(after);
    this.panel.setButton('Skip');
    this.refresh();
    const seen = look(this.api, after);
    this.later = new Set(seen.map(a => a.id));
    this.countIdle(seen, after);
    const was = this.base;
    if (after.turn !== was.turn) this.tin?.setOut(after, events);
    const shots = film(events, this.units.map(u => u.army), after, seen, was), fight = shots.find(x => x.do === 'fight');
    if (fight) this.sea?.show_.expect(fight.event);
    await this.run(shots);
    this.sea?.show_.expect(null);
    this.playing = false; this.stopped = performance.now();
    if (this.i.gone.aborted) return;
    const { follow, prey } = this;
    this.follow = this.prey = null;
    this.panel.setButton('End turn', END_TURN);
    this.sync(after, !this.skipping);
    // The panel is back. The army that got away is what he wants to look at next.
    if (follow && prey) for (const u of [follow, prey]) if (this.all.includes(u)) this.uncover(this.stage.at(u));
    this.pickAfter(events, was);
    if (this.sel && this.before()) this.uncover(this.stage.at(this.sel), this.before());
    if (this.wide) this.farther(this.sel ? this.sel.pos : this.sea?.spot() ?? [this.i.camera.tx, this.i.camera.tz]);
    const f = this.wanted;
    this.wanted = null;
    if (f) this.showForce(f);
  }
  /** What an order made is what he goes on with: the new army, the one that was joined, or the place his men went into. */
  private pickAfter(events: readonly CampaignEvent[], was: CampaignState): void {
    for (const e of events) {
      const u = this.units.find(x => x.army.id === e.army);
      // A whole army that has settled is gone. What it builds is what he looks at next.
      if (e.kind === 'town' && e.town === 'begun' && e.army === undefined && e.hex && !this.picked) { const h = this.sea?.harborIn(e.hex); if (h) this.openHarbor(h.id); }
      // Aboard, he goes on with the fleet; ashore, with the army; and after two fleets have joined, with the one that is left.
      // A fleet that was not there before has been split off, and is what he goes on with.
      if (e.kind === 'sailed' && e.fleet !== undefined && !e.path) { const f = this.sea?.unit(e.fleet); if (u) this.select(u); else if (f?.fleet.mine && (!this.picked || !was.fleets?.some(x => x.id === e.fleet))) this.pickFleet(f); }
      if (e.kind === 'ranks') { if (u) this.select(u); else if (e.place) this.pickPlace(e.place); }
      // Men of his that ran into a capital are not lost to him: here they are.
      else if (e.kind === 'sheltered' && e.place && !this.sel && !this.city && this.places.get(e.place)?.mine) this.pickPlace(e.place);
    }
  }

  /** One shot after the other. Also for what happens while an army walks on. */
  private async run(shots: readonly Shot[]): Promise<void> {
    for (const shot of shots) {
      if (this.i.gone.aborted) return;
      if (shot.do === 'tell') this.tell(shot.event);
      else if (shot.do === 'sail') await this.sail(shot.sails);
      else if (shot.do === 'storm' || shot.do === 'sink') { const u = this.sea?.unit(shot.fleet); if (u) this.show(u.pos); this.changed = true; await this.sea?.suffer(shot.fleet, shot.do === 'sink' || !!shot.sinks, shot.do === 'storm', this.skipping); }
      else if (shot.do === 'seize') await this.tin?.seize(shot.event, () => this.skipping);
      else if (shot.do === 'fight') await this.sea?.film(shot.event, shot.gone, this.after!, () => this.skipping);
      else if (shot.do === 'stand') { const u = this.place(shot.army); if (u.army.mine) { this.posts.set(u.army.id, u.army.hex); this.lookAbout(u); } }
      else if (shot.do === 'walk') await this.walk(shot.walks);
      else { const u = this.units.find(x => x.army.id === shot.army); if (u) this.drop(u); }
    }
  }

  private tell(e: CampaignEvent): void {
    if (e.kind === 'ships' && e.fleet !== undefined && this.after) this.sea?.reveal(e.fleet, this.after);
    if (e.kind === 'caravan') this.tin?.told(e);
    if (e.place && (e.kind === 'ranks' || e.kind === 'general' || e.kind === 'sheltered')) this.manned(e.place);
    const at = e.kind === 'seaBattle' ? this.sea?.battle(e) : null;
    if (at) { this.changed = true; if (!this.sea?.show_.busy) this.show([at[0], at[1]]); return; } // its card says it, beside the ships
    this.on.tell(e);
  }
  /** Bring a place into the window when it is outside. */
  private show(at: [number, number]): void { const c = this.i.camera; if (!this.stage.inWindow(at)) c.panBy(at[0] - c.tx, at[1] - c.tz); }
  /** Fleets of his sail, as armies walk. Comes back when all of them are there. */
  private async sail(sails: Extract<Shot, { do: 'sail' }>['sails']): Promise<void> {
    const going = sails.flatMap(({ fleet, path }) => this.sea?.start(fleet, path) ?? []);
    if (!going.length || this.i.gone.aborted) return;
    this.follow = going.find(g => g.unit === this.sea?.sel)?.unit ?? going[0]!.unit;
    if (this.skipping) this.sea!.arriveAll();
    await Promise.all(going.map(g => g.done));
    this.follow = null;
  }

  /** Comes back when all of them are there, and all that was to be shown on their way has been. */
  private async walk(walks: readonly Walk[]): Promise<void> {
    if (this.i.gone.aborted) return;
    let others = !this.follow; // only other factions' armies on the march, and none that runs from his
    const going: Promise<void>[] = [], started: Marcher[] = [];
    for (const { army, path, cues, flees } of walks) {
      const gone = this.lost.get(army), u = this.units.find(x => x.army.id === army) ?? (gone && this.place({ ...gone, hex: path[0]! }));
      if (!u) continue;
      u.route = this.line(u, path); u.s = 0;
      const end = u.route.cum[u.route.cum.length - 1]!, pace = Math.max(this.stage.pace(end), flees ? RUN : 0, this.mine(u) || flees ? 0 : end / (this.stage.scale() * OTHERS_S)), cued: Promise<void>[] = [];
      going.push(new Promise<void>(done => { u.walk = { end, pace, path, k: 0, cues: [...(cues ?? [])], cued, done }; }).then(() => Promise.all(cued)).then(() => undefined));
      started.push(u);
      if (this.mine(u) || flees) others = false;
      if (flees && this.follow) { this.prey = u; this.zoom = this.i.camera.dist; }
      else if (!this.follow && (u === this.sel || this.mine(u))) this.follow = u;
    }
    for (const u of started) this.cue(u);
    // What the window does not show is not worth waiting for. The news says where to look.
    if (this.skipping || (others && !started.some(u => u.route!.pts.some((p, i) => i % 8 === 0 && this.stage.inWindow(p))))) this.arriveAll();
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
  private arriveAll(): void { for (const u of [...this.units]) if (u.walk) this.arrive(u); this.sea?.arriveAll(); if (this.skipping) this.tin?.arriveAll(); this.changed = true; }
  /** Everybody is where he was going, now. */
  skip(): void {
    if (!this.playing || this.skipping) return;
    const u = this.follow, c = this.i.camera;
    this.skipping = true;
    this.see(this.api.ground(this.after!), false); // before the news of what he found
    this.arriveAll();
    if (u) c.panBy(u.pos[0] - c.tx, u.pos[1] - c.tz);
  }
  /** The camera on its way to a closer look at a point, and back out to where he had it. `dist`: where this left it. */
  private close: { readonly at: readonly [number, number]; readonly to: number; dist: number; /** It has come, or he has stopped it. */ readonly there?: () => void } | null = null; private wide = 0;
  private closed(): void { const c = this.close; this.close = null; c?.there?.(); }
  /** Bring the camera near to a point he asked for, over a moment. */
  visit(at: readonly [number, number], km: number, there: () => void): void {
    this.released(); this.wide = 0;
    const { dist } = this.i.camera;
    this.close = { at, to: Math.min(dist, km), dist, there };
  }
  /** Near enough that the hexes beside a fleet can be told apart and tapped. */
  private nearer(at: readonly [number, number]): void { const { dist } = this.i.camera; if (dist <= LAND_KM) return; this.wide = dist; this.close = { at, to: LAND_KM, dist }; }
  private farther(at: readonly [number, number]): void { const { dist } = this.i.camera; if (this.wide && Math.abs(dist - LAND_KM) < 1) this.close = { at, to: this.wide, dist }; this.wide = 0; }
  private approach(dt: number): void {
    const c = this.i.camera, g = this.close;
    if (!g) return;
    if (Math.abs(c.dist - g.dist) > 1e-6) { this.closed(); this.wide = 0; return; } // he zooms himself
    const f = 1 - Math.exp(-dt * (g.there ? 4.5 : 7)), mid = this.i.root.clientWidth / 2, low = this.panel.topAt(mid) ?? this.i.root.clientHeight;
    c.dist = Math.abs(c.dist / g.to - 1) < 0.01 ? g.to : c.dist * (g.to / c.dist) ** f;
    c.apply();
    g.dist = c.dist;
    // The point comes to the middle of what the panel leaves open.
    const now = c.groundAt(mid, low * 0.58);
    const { tx, tz } = c;
    if (now) c.panBy((g.at[0] - now.x) * f, (g.at[1] - now.z) * f);
    // There, or at the edge of the map, which lets it come no nearer to the middle.
    if (c.dist === g.to && (!now || Math.hypot(g.at[0] - now.x, g.at[1] - now.z) < 1 || Math.hypot(c.tx - tx, c.tz - tz) < 0.01)) this.closed();
    this.changed = true;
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
  get film(): number { return this.sea?.show_.share ?? 0; }

  // ---- what the pointer does ----

  setVisible(on: boolean): void { if (!on) this.select(null); this.stage.visible = on; for (const u of this.units) u.fig?.setVisible(on); this.sea?.setVisible(on); this.tin?.setVisible(on); this.envoys?.setVisible(on); this.fog.setVisible(on); this.changed = true; }
  released(): void { this.follow = this.prey = null; this.closed(); this.stage.touched(); }

  tap(px: number, py: number, hex: HexRecord | undefined, touch: boolean): boolean {
    this.stage.touched();
    if (this.playing) { this.skip(); return true; }
    if (this.asking) return true; // a press beside the cards sends nobody away
    if (this.gathering) { const x = this.stage.hit(px, py, touch, null); if (x && !isSailor(x)) this.add(x as Marcher); return true; }
    const own = this.own(), sign = !own && !this.sea?.commands && this.signed(px, py, touch), { u, boat, cart } = sign ? { u: null, boat: null, cart: null } : this.under(px, py, touch), flag = this.flagged(px, py, touch)?.place, place = flag ?? (hex && this.placeAt.get(hex.id)), harbor = hex && this.sea?.harborIn(hex.id);
    if (this.sea?.commands || own) return this.command(u, boat, cart, hex?.id, touch);
    if (cart) { this.pickCaravan(cart === this.tin!.sel ? null : cart); return true; }
    if (boat) { this.pickFleet(boat === this.sea!.sel ? null : boat); return true; }
    const badge = u || flag ? null : this.sea?.badge(px, py, touch), near = u || badge || place || harbor ? null : this.tin?.hit(px, py, touch);
    if (near) { this.pickCaravan(near === this.tin!.sel ? null : near); return true; } // beside it, where there is nothing else
    if (badge) { if (this.sea!.port === badge) this.select(null); else this.openHarbor(badge); return true; }
    if (u) { this.select(u === this.sel ? null : u); return true; }
    const camp = !place && !harbor && this.campers(px, py, touch); if (camp) { this.select(camp === this.sel ? null : camp); return true; }
    // A place is picked by a press anywhere in its hex, and let go by another.
    if (place) { if (this.city === place.id) this.select(null); else this.pickPlace(place.id); return true; }
    if (harbor) { if (this.sea!.port === harbor.id) this.select(null); else this.openHarbor(harbor.id); return true; }
    this.select(null);
    return false;
  }

  /**
   * A press on the map with an army or a fleet of his picked. It is always an order to that one, whatever is pressed, and
   * never picks another or lets go: that is what Deselect is for, and the tabs of the panel (Eric, Dec 25).
   */
  private command(u: Marcher | null, boat: Sailor | null, cart: Carter | null, hex: string | undefined, touch: boolean): boolean {
    const sea = this.sea?.commands ? this.sea : null, own = this.own(), landing = !!sea?.landing, x = landing ? null : boat?.fleet.mine ? boat : u && this.mine(u) ? u : null;
    if (x && x !== this.sel && x !== sea?.sel) {
      const sure = this.meet?.with === x;
      if (!sure) this.greet(x);
      if (this.meet) { if (!touch || sure) this.go(); return true; }
    }
    const to = landing ? hex : boat?.fleet.hex ?? u?.army.hex ?? cart?.view.hex ?? hex, here = own?.army.hex ?? sea!.hex;
    if (!to) return true;
    if (to === here && !landing) { this.preview(undefined); return true; }
    if (own && !sea && this.walled(own, to)) { this.askSiege(own, to); return true; }
    const sure = !this.meet && (sea ? sea.sure(to) : (this.look?.to ?? own!.army.goal) === to);
    this.preview(to);
    if (!touch || (sure && (sea ? sea.ready : this.look?.plan))) this.go(); // with a mouse the way was on show while he pointed
    return true;
  }
  /** Look at what becomes of the picked one and another of his. Nothing when the press means the hex: a fleet sails to an army that cannot come to it. */
  private greet(x: Marcher | Sailor): void {
    const m = this.meeting(x);
    if (!m) { this.meet = null; return; }
    this.meet = m; this.look = m.way ?? null;
    if (this.sea) this.sea.look = null;
    if (this.i.touch) this.i.mark(isSailor(x) ? x.fleet.hex : x.army.hex);
    this.refresh();
  }
  private meeting(x: Marcher | Sailor): Meet | null {
    const own = this.own(), s = this.on.state(), sea = this.sea, f = sea?.commands ? sea.sel!.fleet as OwnFleet : null;
    if (own && !isSailor(x)) {
      const them = (x as Own).army, a = own.army, here = them.hex === a.hex, way = here ? undefined : this.wayTo(own, them.hex), title = `Join ${called(them.name)}`;
      const order = { kind: 'gather', into: them.id, armies: [a.id] } as const, r = this.api.apply(s, order), men = menOf(a) + menOf(them);
      if (r.ok) return { with: x, title, go: 'Join', order, facts: [{ text: `${count(men, 'man', 'men')} together`, tip: 'The two become one army, with the movement of the more tired of the two. The one with the general keeps its name.' }], lines: [], ...(way && { way }) };
      // They cannot be one army, but it can still go and stand there.
      return { with: x, title: here || !way?.plan ? 'Cannot join' : `To ${called(them.name)}`, go: 'March', facts: [], lines: [r.reason], ...(way && { way }) };
    }
    if (own && isSailor(x)) return this.boards(x, own.army, x.fleet as OwnFleet, own, this.picks);
    if (f && !isSailor(x)) { const m = this.boards(x, (x as Own).army, f, x as Own); return m.order || (x as Own).army.hex === f.hex ? m : null; }
    if (f && isSailor(x) && x.fleet.hex === f.hex) {
      const order = { kind: 'sail', fleet: f.id, to: f.hex } as const, both = !!f.army && !!(x.fleet as OwnFleet).army, r = this.api.apply(s, order);
      return { with: x, title: `Join the ${x.fleet.name}`, go: 'Join', facts: [], lines: both ? ['Each of the two carries an army. Put one ashore first.'] : r.ok ? [] : [r.reason], ...(!both && r.ok && { order }) };
    }
    return null;
  }
  /** An army of his and a fleet of his: aboard, from wherever it stands. */
  private boards(x: Marcher | Sailor, a: OwnArmy, f: OwnFleet, walker: Own, picked?: ReadonlySet<number>): Meet {
    const b = boardPlan(this.api, this.on.state(), a, f, this.sea!.room(f), picked), way = a.hex === f.hex ? undefined : this.wayTo(walker, f.hex), from = isSailor(x), title = from ? `Go aboard the ${f.name}` : `Take ${called(a.name)} aboard`;
    if (!b.order) return { with: x, title: from ? `Cannot board the ${f.name}` : `Cannot take ${called(a.name)} aboard`, go: '', facts: [], lines: [b.why] };
    const facts: PanelFact[] = [{ text: b.part ? `${b.men.toLocaleString('en-US')} of ${count(b.of, 'man', 'men')}${picked?.size ? '' : ' find room'}` : count(b.men, 'man', 'men'), tip: boardTip(b, f) }, ...(b.waits ? [{ text: 'Goes aboard next turn', tip: 'Too little of this turn is left. It waits beside the fleet, which must not sail before then.' }] : [])];
    return { with: x, title, go: from ? 'Go aboard' : 'Take aboard', order: b.order, facts, lines: [], ...(way?.plan && { way }) };
  }

  /**
   * The army, the fleet or the caravan under a point. An army or a fleet comes before a caravan. Only where a finger has
   * met the caravan itself, and the army no more than by the room it gets for a finger, is it the caravan.
   */
  private under(px: number, py: number, touch: boolean): { u: Marcher | null; boat: Sailor | null; cart: Carter | null } {
    if (this.flagged(px, py, touch)) return { u: null, boat: null, cart: null };
    const tag = this.panel.tagAt(px, py), named = tag === undefined ? undefined : this.units.find(m => String(m.army.id) === tag) ?? this.sea?.units.find(m => `f${m.fleet.id}` === tag);
    if (named) return { ...this.kindOf(named), cart: null };
    const now = this.sel ?? this.sea?.sel ?? null, cart = this.tin?.hit(px, py, touch, true) ?? null, x = this.stage.hit(px, py, touch && !cart, now);
    return x ? { ...this.kindOf(x), cart: null } : { u: null, boat: null, cart };
  }
  /** The place whose flag is under a point. The flag is small, so it comes before an army beside it. */
  private flagged(px: number, py: number, touch: boolean): { readonly place: SeenPlace; readonly box: readonly number[] } | undefined { const f = this.i.flagAt?.(px, py, touch), place = f && this.placeAt.get(f.hex); return place && { place, box: f.box }; }
  /** A finger is on the sign of a harbor and not on the man beside it, whom it would only meet by the room it gets: then it means the harbor. */
  private signed(px: number, py: number, touch: boolean): boolean { return touch && !!this.sea?.badge(px, py, true) && this.panel.tagAt(px, py) === undefined && !this.stage.hit(px, py, false, null); }
  /** The army whose tents are under a point. */
  private campers(px: number, py: number, touch: boolean): Marcher | undefined { const id = this.i.campAt?.(px, py, touch); return id === undefined ? undefined : this.units.find(x => x.army.id === id); }
  private kindOf(x: Figure | null): { u: Marcher | null; boat: Sailor | null } {
    return !x ? { u: null, boat: null } : isSailor(x) ? { u: null, boat: x } : { u: x as Marcher, boat: null };
  }
  /**
   * Press and hold, or Shift and click: picks more than one army (Eric, Dec 24). The first one picked is where they
   * gather, and each one held after it is added, or taken out again.
   */
  hold(px: number, py: number, touch: boolean): boolean {
    this.stage.touched();
    const x = this.playing || this.asking ? null : this.stage.hit(px, py, touch, null);
    if (x && isSailor(x)) return this.holdFleet(x, touch);
    const u = x as Marcher | null;
    if (!u || !this.mine(u)) return false;
    if (!this.own()) this.select(u); else this.add(u);
    return true;
  }
  /** The same on a fleet of his: the one that is picked sails to it and joins it. */
  private holdFleet(boat: Sailor, touch: boolean): boolean {
    const sea = this.sea!;
    if (!boat.fleet.mine || this.gathering) return false;
    if (!sea.commands || boat === sea.sel) { this.pickFleet(boat); return true; }
    if (boat.fleet.hex === sea.hex) { sea.act(`sail:${boat.fleet.id}`); return true; }
    this.preview(boat.fleet.hex);
    if (!touch) sea.go();
    return true;
  }
  /** One more army to come to the one that is picked, or one less. */
  private add(u: Marcher): void {
    if (!this.mine(u) || u === this.sel || this.playing) return;
    if (!this.group.delete(u.army.id)) this.group.add(u.army.id);
    this.gather(true);
  }
  /** Picking armies that are to come, or done with it. */
  private gather(on: boolean): void {
    this.gathering = on; this.look = this.meet = null; this.picks = new Set(); this.i.mark(undefined);
    if (!on) this.group.clear();
    for (const x of this.units) if (x.fig) x.fig.selected = x === this.sel || this.group.has(x.army.id);
    this.refresh();
  }

  hover(px: number, py: number, hex: HexRecord | undefined): boolean {
    this.stage.touched();
    if (this.asking) return false;
    const { u, boat, cart } = this.under(px, py, false), sea = this.sea, own = this.own(), flag = this.flagged(px, py, false);
    if (flag && !this.playing && !this.gathering && !own && !sea?.commands) { this.named = true; this.panel.rest({ x: (flag.box[0]! + flag.box[2]!) / 2, y: flag.box[1]! + 18, text: insideWords(flag.place) }); return true; }
    if (this.named) { this.named = false; this.panel.rest(null); }
    if (this.gathering) return !!u && this.mine(u);
    if (cart && !this.playing && !own && !sea?.commands) { this.preview(undefined); this.panel.rest(cart === this.tin!.sel ? null : { x: (cart.box[0] + cart.box[2]) / 2, y: cart.box[1] - 4, text: this.tin!.tip(cart) }); return true; }
    const friend = this.playing || sea?.landing || this.picks.size || !(sea?.commands || this.own()) ? null : boat?.fleet.mine ? boat : u && this.mine(u) ? u : null;
    if (friend && friend !== this.sel && friend !== sea?.sel) {
      const was = this.meet?.with;
      if (was !== friend) this.greet(friend);
      if (this.meet) { this.point(px, py, was === friend); return true; }
    }
    if (sea?.commands && !this.playing) {
      const was = sea.look?.to;
      this.preview(sea.landing ? hex?.id : boat?.fleet.hex ?? u?.army.hex ?? cart?.view.hex ?? hex?.id);
      this.point(px, py, sea.look?.to === was);
      return !!u || !!boat;
    }
    if (own && !this.playing) { const was = this.look?.to; this.preview(boat?.fleet.hex ?? u?.army.hex ?? cart?.view.hex ?? hex?.id); this.point(px, py, this.look?.to === was); }
    return !!u || !!boat || (!this.playing && !this.own() && ((!!hex && (this.placeAt.has(hex.id) || !!sea?.harborIn(hex.id))) || !!sea?.badge(px, py, false) || !!this.campers(px, py, false)));
  }
  /** The tooltip at the mouse, where it first came to this hex. */
  private point(x: number, y: number, same: boolean): void { const flag = this.flagged(x, y, false), text = joinTips(flag && insideWords(flag.place), this.said); this.panel.rest(text ? { ...(same && this.resting ? this.resting : (this.resting = { x, y })), text, avoid: [...this.panel.boxes, ...this.stage.boxes()] } : null); }
  hoverEnd(): void { this.panel.rest(null); if (!this.playing) this.preview(undefined); }

  // ---- orders ----

  select(u: Marcher | null): void {
    this.on.picks?.();
    if (u === this.sel && !this.city && !this.sea?.active && !this.tin?.sel) return;
    this.sea?.clear(); this.tin?.clear();
    for (const x of this.units) if (x.fig) x.fig.selected = false;
    this.gathering = false; this.founding = this.breaking = null; this.group.clear();
    this.sel = u; this.look = this.meet = null; this.city = null; this.picks = new Set();
    if (u?.fig) u.fig.selected = true;
    this.i.mark(undefined);
    this.i.pin?.(undefined);
    this.refresh();
    if (u) this.uncover(this.stage.at(u), this.before());
  }
  /** The hex of the walled city that the picked army lies before and can break into: he has to see it to attack it. */
  private before(): string | undefined { const own = this.own(); return own ? this.besideWall(own) : undefined; }
  /** Open the panel of a capital or a town. */
  pickPlace(id: PlaceId): void {
    const p = this.places.get(id);
    if (!p || this.playing) return;
    this.select(null);
    this.city = id;
    this.i.pin?.(p.hex);
    this.refresh();
    this.uncover(this.ground.net.centre(p.hex));
  }
  /** Pick a fleet, his own or another's, or let go. */
  private pickFleet(u: Sailor | null): void { this.select(null); if (!u || this.playing || !this.sea) return; this.sea.pick(u); this.refresh(); this.uncover(this.stage.at(u)); }
  /** Pick a caravan, or let go. */
  private pickCaravan(u: Carter | null): void { this.select(null); if (!u || this.playing || !this.tin) return; this.tin.pick(u); this.refresh(); this.uncover(this.tin.spot()!); }
  /** Open the panel of a harbor. */
  private openHarbor(id: string): void { this.select(null); if (this.playing || !this.sea?.open(id)) return; this.i.pin?.(this.sea.hex); this.refresh(); this.uncover(this.sea.spot()!); }
  /** The hex of the place or harbor he has picked: its card stays up. */
  get pinned(): string | undefined { return this.city ? this.places.get(this.city)?.hex : this.sea?.port ? this.sea.hex : undefined; }
  private pickUnits(ids: ReadonlySet<number>): void { if (this.playing) return; this.picks = ids; this.look = this.meet = null; this.refresh(); }
  /** A button of the panel. */
  private act(id: string): void {
    const own = this.own(), offer = this.offers.list.find(o => o.id === id);
    if (this.playing) return;
    if (id === 'beside' && own && this.look?.plan) { this.i.mark(undefined); this.on.march(own.army.id, this.look.to); }
    else if (id === 'gathering') this.gather(true);
    else if (id === 'alone') this.gather(false);
    else if (id === 'gather' && own) { const armies = [...this.group]; this.gather(false); this.on.order({ kind: 'gather', into: own.army.id, armies }); }
    else if (id.startsWith(`${FOUND_ACT}:`)) this.askSettlers(Number(id.slice(FOUND_ACT.length + 1)));
    else if (id === SIEGE_ACT && own) { const hex = this.besideWall(own); if (hex) this.askSiege(own, hex); }
    else if (id === LEAVE_SIEGE) this.leaveSiege();
    else if (id.startsWith(CAMP_ACT) && own && this.breaking) { this.i.mark(undefined); this.on.order({ kind: 'camp', army: own.army.id, place: this.breaking.id, builds: id.slice(CAMP_ACT.length) as CampOrder['builds'] }); }
    else if (id === LEAVE_ACT) this.leaveSettlers();
    else if (id === SETTLE_ACT) { const order = this.founding?.order; if (order) this.on.order(order); }
    else if (id === 'city' && this.city) this.on.city(this.city);
    else if (id.startsWith('yard:')) this.openHarbor(id.slice(5));
    else if (this.sea?.act(id)) { const at = this.sea.spot(); if (at) { if (this.sea.landing) this.nearer(at); else if (id === 'aboard') this.farther(at); } this.refresh(); }
    else if (id === 'all') this.pickUnits(new Set(this.pickable().map(u => u.id)));
    else if (id === 'none') this.pickUnits(new Set());
    else if (id.startsWith('go:') && own) { this.i.mark(undefined); this.on.march(own.army.id, id.slice(3)); }
    else if (offer) this.on.order(offer.order);
  }
  /** He wants to found a town with this army: who stays? A sensible few are picked already. */
  private askSettlers(id: number): void {
    const u = this.units.find((x): x is Own => x.army.id === id && this.mine(x)), offer = u && this.sites.get(u.army.hex)?.offer, may = offer?.armies.find(a => a.army === id);
    if (!u || !offer || !may) return;
    if (this.sel !== u) this.select(u);
    const first = may.ok === true ? pickSettlers(u.army.units, may.units, offer.men) : [];
    this.founding = { first }; this.look = this.meet = null;
    this.picks = new Set(first);
    this.i.mark(undefined);
    this.refresh();
    this.uncover(this.stage.at(u));
  }
  /** The walled city of an enemy in a hex, when there is something to build before it. One with nobody in it he simply takes. */
  private walled(u: Own, hex: string): SeenPlace | undefined { const p = this.theirs(hex); return p && (p.inside !== 'nobody' || this.foeIn(hex)) && campsAt(this.api, this.on.state(), u.army.id, p) ? p : undefined; }
  private besideWall(u: Own): string | undefined { return neighbours(u.army.hex).find(h => this.walled(u, h)); }
  /** He wants to break into a walled city with this army: how? */
  private askSiege(u: Own, hex: string): void {
    this.breaking = this.walled(u, hex)!; this.meet = null; this.picks = new Set();
    this.look = this.wayTo(u, hex);
    this.panel.rest(null); this.i.mark(hex);
    this.refresh();
    this.uncover(this.stage.at(u), this.before());
  }
  private leaveSiege(): void { this.breaking = null; this.look = null; this.i.mark(undefined); this.refresh(); }
  private siegeOf(u: Own): PanelState {
    const p = this.breaking!, way = this.wayTo(u, p.hex), { plan } = way, camps = campsAt(this.api, this.on.state(), u.army.id, p) ?? [], next = neighbours(u.army.hex).includes(p.hex);
    const bar = way.bar && (isPlace(way.bar) ? way.bar.name : called(way.bar.name));
    return siegeWords({ army: u.army, place: p, camps, hex: p.hex, facts: this.aimed(u, way)?.facts ?? [], ...(plan && !bar ? { turns: plan.stops.length } : { why: bar ? `${upper(bar)} bars the way.` : way.why ?? 'There is no way there.' }), ...(plan && !next && plan.hexes.length > 2 && { beside: plan.hexes[plan.hexes.length - 2]! }) }, this.i.touch);
  }
  private leaveSettlers(): void { this.founding = null; this.pickUnits(new Set()); }
  private settlers(u: Own): PanelState {
    const site = this.sites.get(u.army.hex)!, { first } = this.founding!, w = foundWords(this.api, this.on.state(), site, u.army, this.picks, this.i.touch, first);
    this.founding = { first, ...(w.order && { order: w.order }) };
    return { ...w.state, ...(w.able.length && { roster: rosterHtml({ ...u.army, units: w.able }, true)!, help: joinTips(w.state.help, cardTips(w.able)) }) };
  }
  /** Move the map just enough that the panel does not lie over what he has picked, nor over the names of the others in that hex, which he may want to press next. */
  private uncover(at: readonly [number, number], city?: string): void {
    this.clear(at, this.sel?.army.hex ?? this.sea?.sel?.fleet.hex);
    if (city) this.clear(this.ground.net.centre(city), city, 2); // under a city hang its own name and the sign of the camp
  }
  /** `at`: the hex of what stands there. `signs`: how many signs hang under it beside those of armies and fleets. */
  private clear([x, z]: readonly [number, number], at?: string, signs = 0): void {
    const c = this.i.camera, foot = c.toScreen(x, this.i.ctx.groundY(x, z), z), top = foot && this.panel.topAt(foot.x);
    const near = at === undefined ? 0 : this.units.filter(u => u.army.hex === at).length + (this.sea?.units.filter(u => u.fleet.hex === at).length ?? 0) - 1 + signs, room = 46 + 34 * Math.min(3, near);
    if (!foot || top === null || foot.y + room <= top) return;
    const a = c.groundAt(foot.x, foot.y), b = c.groundAt(foot.x, top - room);
    if (a && b) c.panBy(0, a.z - b.z);
  }
  /** Something is picked or being looked at, so Escape lets go of that first. */
  get picked(): boolean { return !!this.sel || !!this.city || !!this.sea?.active || !!this.tin?.sel; }
  /** Escape: the picked cards first, then the army or place. */
  back(): void { if (this.founding) this.leaveSettlers(); else if (this.breaking) this.leaveSiege(); else if (this.gathering) this.gather(false); else if (this.sea?.back()) { this.farther(this.sea.spot()!); this.refresh(); } else if (this.picks.size) this.pickUnits(new Set()); else this.select(null); }

  /** The next one that needs him, in the middle of the window: his fleets in danger first, then his armies that have not moved. With none of those the next one of all. */
  next(): void {
    const own = this.units.filter(u => this.mine(u)).sort((a, b) => a.army.id - b.army.id);
    const fleets = (this.sea?.units ?? []).filter(u => u.fleet.mine).sort((a, b) => a.fleet.id - b.fleet.id), risky = (u: Sailor): boolean => this.risk.has(u.fleet.id), all: Figure[] = [...fleets.filter(risky), ...own, ...fleets.filter(u => !risky(u))], now = this.sel ?? this.sea?.sel;
    if (!all.length || this.playing) return;
    const k = all.findIndex(u => u === now) + 1, round = [...all.slice(k), ...all.slice(0, k)], u = round.find(x => x !== now && (isSailor(x) ? this.risk.has(x.fleet.id) : this.idle((x as Marcher).army))) ?? round[0]!, c = this.i.camera;
    c.panBy(u.pos[0] - c.tx, u.pos[1] - c.tz);
    if (isSailor(u)) this.pickFleet(u); else this.select(u as Marcher);
  }

  /** Show him one of his forces, out of the window with all of them (#341): the map goes there, near enough to see it, and it is picked. */
  showForce(f: Pick<ForceView, 'kind' | 'id' | 'hex'>): void {
    if (this.playing) { this.wanted = f; this.skip(); return; }
    const boats = this.sea?.units ?? [], mine = boats.filter(b => b.fleet.mine), own = (b: Sailor): OwnFleet => b.fleet as OwnFleet;
    const u = f.kind === 'army' ? this.units.find(x => this.mine(x) && x.army.id === f.id) : undefined;
    const boat = f.kind === 'fleet' ? mine.find(b => b.fleet.id === f.id) : f.kind === 'army' && !u ? mine.find(b => own(b).army?.id === f.id) : undefined;
    const p = f.kind === 'garrison' ? this.placeAt.get(f.hex) : undefined, at = u ?? boat;
    if (!at && !p) return; // it is gone since
    // The place before the panel, which then moves the map so that it does not lie over what was picked.
    const spot = at ? this.stage.at(at) : this.ground.net.centre(p!.hex), c = this.i.camera;
    this.released();
    c.panBy(spot[0] - c.tx, spot[1] - c.tz);
    if (u) this.select(u); else if (boat) this.pickFleet(boat); else this.pickPlace(p!.id);
    this.wide = 0; this.close = { at: spot, to: Math.min(c.dist, SHOW_KM), dist: c.dist };
  }
  /** What he asked to be shown while armies still walked. */
  private wanted: Pick<ForceView, 'kind' | 'id' | 'hex'> | null = null;

  /** Look at the way to a hex. */
  preview(to: string | undefined): void {
    if (this.asking) return;
    const met = this.meet, u = this.own();
    this.meet = null;
    if (this.sea?.commands) { if (!this.playing && !(this.picks.size && !this.i.touch)) { if (met) this.look = null; if (this.sea.preview(to) || met) this.refresh(); } return; }
    if (!u || this.playing || (this.look?.to === to && !met)) return;
    if (this.picks.size && !this.i.touch) return; // he is busy with the cards, and the way there is a click away
    if (!to || to === u.army.hex) { if (!this.look && !met) return; this.look = null; }
    else this.look = this.wayTo(u, to);
    if (this.i.touch) this.i.mark(this.look?.to);
    this.refresh();
  }

  /** The army that would come out to fight in a hex, of those he sees there: the largest, as far as he can count. */
  private foeIn(hex: string): SeenArmy | undefined {
    const men = (a: SeenArmy) => (a.detail === 'full' ? menOf(a) : 0);
    return this.units.filter(u => !this.mine(u) && u.army.hex === hex).map(u => u.army).sort((a, b) => men(b) - men(a) || a.id - b.id)[0];
  }
  /** The capital or town of another faction in a hex. */
  private theirs(hex: string): SeenPlace | undefined { const p = this.placeAt.get(hex); return p && !p.mine ? p : undefined; }
  private wayTo(u: Own, to: string): Way {
    const s = this.on.state(), none = { to, plan: null, route: null };
    // An army before the walls is met first, and only then the garrison. One in its own city fights together with it.
    const foe = this.foeIn(to), city = foe && cityOf(foe, this.placeAt.get(to)), aim = foe && aimAt(this.api, s, u.army, foe, city), place = foe ? undefined : this.theirs(to), siege = place && placeAim(this.api, s, u.army, place);
    if (foe && aim?.kind === 'no') return { ...none, foe, aim, ...(city && { city }), why: aim.why };
    if (place && siege?.kind === 'no') return { ...none, place, siege, why: siege.why };
    const plan = this.api.plan(s, u.army.id, to);
    if (!plan) {
      // No way: the engine says why when it is asked for the march. Asking changes nothing.
      const r = this.api.apply(s, { kind: 'march', army: u.army.id, to });
      return { ...none, ...(!r.ok && { why: r.reason }) };
    }
    const bar = plan.blockedBy !== undefined ? this.units.find(x => x.army.id === plan.blockedBy)?.army : plan.blockedAt ? this.places.get(plan.blockedAt) : undefined;
    return { to, plan, route: this.line(u, plan.hexes), ...(bar ? { bar } : foe ? { foe, aim: aim!, ...(city && { city }) } : place && { place, siege: siege! }) };
  }

  private go(): void {
    if (this.meet?.order) { const { order } = this.meet; if (this.playing) return; this.i.mark(undefined); this.on.order(order); return; }
    if (this.sea?.commands) { if (!this.playing) this.sea.go(); return; }
    const u = this.own(), to = this.look?.to;
    if (!u || !to || !this.look?.plan || this.playing) return; // without a way the panel already says why
    this.i.mark(undefined);
    this.on.march(u.army.id, to);
  }

  private line(u: Marcher, hexes: readonly string[]): Route { return this.along(u.pos, hexes); }
  private along(start: Marcher['pos'], hexes: readonly string[]): Route {
    const { net, spot, crossing, map } = this.ground;
    return buildRoute(net, { hexes, start, spot, crossing, onRoad: (a, b) => map.road.has(stepKey(a, b)) });
  }

  // ---- drawing ----

  /** Rebuild the lit hexes, the way with its flags, and the panel. */
  private refresh(): void {
    const u = this.sel, s = this.on.state();
    this.changed = true;
    this.offers = { list: [] };
    this.tin?.light(!this.playing, this.city ? this.places.get(this.city) : undefined);
    if (this.sea?.active && !this.playing) {
      if (this.holds.size) { this.holds = new Map(); this.heldLayer.show(new Map()); }
      this.lit = '';
      const said = this.sea.show(), aim = this.sea.landing ? undefined : this.sea.look?.to, carts = aim ? this.tin?.factsIn(aim) ?? [] : [];
      if (carts.length) said.facts = [...(said.facts ?? []), ...carts];
      if (this.meet) this.drawWay(this.look);
      this.speak(this.meet ? this.meetWords(said, this.meet) : said);
      return;
    }
    if (!u || this.playing || !this.mine(u)) {
      this.layer.setReach(null); this.layer.setWay(null); this.panel.setFlags([]); this.lit = '';
      if (this.holds.size) { this.holds = new Map(); this.heldLayer.show(new Map()); }
      const p = this.city ? this.places.get(this.city) : undefined;
      this.panel.rest(null);
      this.panel.show(this.playing ? null : this.tin?.sel ? this.tin.words() : p ? this.cityWords(p) : u ? { ...inspect(u.army), ...((c => c && { state: c })(campState(u.army, id => this.places.get(id)?.name ?? 'the city'))), tabs: this.tabsOf(u.army.hex) } : null);
      return;
    }
    const a = u.army, key = `${a.id}|${a.hex}|${a.left}|${s.turn}|${this.units.map(x => `${x.army.id}:${x.army.hex}`).join()}`;
    if (key !== this.lit) {
      this.lit = key;
      this.layer.setReach(this.api.reach(s, a.id).keys());
      this.holds = this.api.holds(s, a.id);
      const by = new Map(this.units.map(x => [x.army.id, mapColorOf(x.army.faction)]));
      this.heldLayer.show(new Map([...this.holds].map(([hex, id]) => [hex, { by: String(id), color: by.get(id) ?? '#ffffff' }])));
    }
    const way = this.look ?? (a.goal && !this.meet ? this.wayTo(u, a.goal) : null);
    this.drawWay(way);
    this.speak(this.meet ? this.meetWords(this.words(u, way), this.meet) : this.words(u, way));
  }
  private drawWay(way: Way | null): void {
    const plan = way?.plan, route = way?.route;
    if (plan && route) {
      this.layer.setWay(route, 0, route.marks[plan.stops[0]!]!);
      this.panel.setFlags(plan.stops.map((stop, k) => {
        const m = route.marks[stop]!, i = route.cum.findIndex(c => c >= m - 1e-6), [x, z] = route.pts[i < 0 ? route.pts.length - 1 : i]!;
        return { p: [x, this.i.ctx.groundY(x, z), z] as [number, number, number], goal: k === plan.stops.length - 1 };
      }));
    } else { this.layer.setWay(null); this.panel.setFlags([]); }
  }
  /** What the panel says while he looks at a meeting of two of his own. `said`: what it says of the picked one, or of the way there. */
  private meetWords(said: PanelState, m: Meet): PanelState {
    const { touch, small } = this.i, sea = !!this.sea?.commands, there = !sea && this.look?.plan ? this.look : null, can = !!m.order || !!there, { roster, tabs, stop: _, state: __, note: ___, ...rest } = said;
    const march = there && m.order?.kind === 'gather' ? [{ id: 'beside', label: 'Only march there', small: true as const, tip: 'It marches there and stands beside the other as an army of its own.' }] : [];
    return { ...rest, ...(!small && { ...(roster && { roster }), ...(tabs && { tabs }) }), title: m.title, facts: [...m.facts, ...(there ? said.facts ?? [] : [])], lines: [...m.lines, ...(there ? said.lines : [])], blocked: !can, acts: march, passing: !touch, ...(touch && can ? { march: m.go } : { march: undefined }),
      help: !can ? 'Deselect lets go of the one you have picked.' : touch ? 'Tap the same one again, or the gold button, to give the order.' : `Click to ${m.order ? m.go.toLowerCase() : 'march there'}.` };
  }
  private speak(said: PanelState): void {
    this.panel.show(said);
    this.said = said.passing ? restTips(said) : '';
    if (!this.said) this.panel.rest(null);
  }

  /** Everybody in a hex, his own first, and the place there. */
  private tabsOf(hex: string) {
    const armies = this.units.map(u => u.army).filter(a => a.hex === hex).sort((a, b) => Number(b.mine) - Number(a.mine) || a.id - b.id);
    return tabs(armies, this.placeAt.get(hex), { ...(this.sel && { army: this.sel.army.id }), ...(this.city && { place: this.city }) }, [...(this.sea?.tabsIn(hex) ?? []), ...(this.tin?.tabsIn(hex) ?? [])]);
  }
  /** What the cards he has picked come to, and what can be done with them. */
  private picking(units: readonly SeenUnit[]): Partial<PanelState> & Pick<PanelState, 'lines'> {
    const mine = units.filter(u => this.picks.has(u.id)), all: PanelAct[] = mine.length < units.length ? [{ id: 'all', label: 'Pick all' }] : [];
    const said = `${count(mine.length, 'unit')} picked, ${count(menOf({ units: mine }), 'man', 'men')}`;
    // On a phone that stands beside the name, and the tabs make room for the orders.
    return { picked: this.picks, ...(this.i.small ? { note: said, tabs: [] } : { facts: [{ text: said }] }), lines: this.offers.no ? [this.offers.no] : [], help: cardTips(units), acts: [...this.offers.list, ...all, { id: 'none', label: 'Pick none' }] };
  }
  private cityWords(p: SeenPlace): PanelState {
    const region = this.i.network.regions.regions.find(r => r.id === p.region)?.name ?? p.name, out: PanelState = { ...inspectPlace(p, region), tabs: this.tabsOf(p.hex) }, size = this.sizes.get(p.id);
    const foes = threats(this.units.map(u => u.army), p);
    if (foes.length) out.facts = [...foes, ...(out.facts ?? [])];
    // One line on a phone, beside up to three buttons: that his own city is his can be seen on its name.
    if (size) out.note = `${this.i.small && p.mine ? out.note?.replace(`, held by ${FACTION_NAMES[p.faction]}`, '') : out.note}. Size ${size.text}`;
    if (p.walled) out.note = `${out.note}. Stone wall`;
    if (!p.mine) return out;
    const roads = this.tin?.cityRoads(p);
    if (roads) { out.facts = [...(out.facts ?? []), ...roads.facts]; out.lines.push(...roads.lines); }
    const open: PanelAct = { id: 'city', label: `Open ${p.name}`, main: true, small: true, tip: 'What it earns, the men it can train, and how to make up losses.' };
    const yard = this.sea?.yard(p) ?? [];
    if (!p.units.length) return { ...out, acts: [open, ...yard] };
    this.offers = placeOffers(this.api, this.on.state(), p.id, [...this.picks]);
    if (this.picks.size) return { ...out, ...this.picking(p.units) };
    return { ...out, help: joinTips(`${this.i.touch ? 'Tap' : 'Click'} units to send them out.`, out.help), acts: [open, ...yard, ...(p.units.length > 1 ? [{ id: 'all', label: 'Pick all' }] : [])] };
  }
  /** What is said of a march at an army or a place, or null when there is none to be had. */
  private aimed(u: Own, { foe, aim, city, place, siege }: Way): AimWords | null {
    const at = foe && aim && aim.kind !== 'no' ? city ? cityWords(u.army, foe, city, this.units.map(x => x.army)) : aimWords(u.army, foe, aim) : place && siege && siege.kind !== 'no' ? placeWords(u.army, place, siege) : null, more = at ? claimFacts(this.api, this.on.state(), (city ?? place)?.id) : [];
    return at && more.length ? { ...at, facts: [...at.facts, ...more] } : at;
  }
  /** Enemies and places of other factions right beside him, that he can march at this turn: one press each. The one whose ground he stands on comes first. */
  private beside(u: Own): { acts: PanelAct[]; facts: PanelFact[]; lines: string[] } {
    const near = new Set(neighbours(u.army.hex)), holder = this.holds.get(u.army.hex), acts: PanelAct[] = [];
    let bars: PanelFact | undefined, claims: PanelFact | undefined, no: string | undefined;
    const foes = this.units.filter(x => !this.mine(x) && near.has(x.army.hex)).sort((x, y) => Number(y.army.id === holder) - Number(x.army.id === holder));
    for (const hex of new Set([...foes.map(x => x.army.hex), ...[...near].filter(h => this.theirs(h))])) {
      const way = this.wayTo(u, hex), { plan, foe, place, why } = way, now = !!plan && !way.bar && plan.stops[0] === plan.hexes.length - 1, at = this.aimed(u, way), wall = this.walled(u, hex), here = !!foe && foe.id === holder;
      const brings = wall && readyAt(u.army, wall.id);
      if (wall && !brings) acts.push({ id: SIEGE_ACT, label: `Break into ${wall.name}`, tip: SHUT, small: true, ...(!acts.length && !u.army.camp && { main: true }) });
      else if (now && at) acts.push({ id: `go:${hex}`, label: brings ? `Attack with ${brings === 'ram' ? 'the ram' : 'sappers'}` : at.title, tip: joinTips(...at.facts.map(f => `${f.text}${f.tip ? `\t${f.tip}` : ''}`)), ...(!acts.length && { main: true }) });
      claims ??= at?.facts.find(f => f.bad);
      if (here) bars = { text: `${upper(called(foe.name))} bars the way on`, tip: `It holds this ground. ${now ? `${way.aim?.kind === 'flees' ? 'Drive it off' : 'Attack it'}, or march` : 'March'} another way.` };
      if ((foe || place) && !now && !wall && (here || !(bars || no))) no = why ?? `Too little movement left for ${foe ? called(foe.name) : place!.name}.`;
    }
    return { acts: acts.slice(0, this.i.small ? 2 : 3), facts: [bars, claims].filter(f => !!f), lines: no ? [no] : [] };
  }

  /** The word on the panel of an army that will not run: it was told to hold, or stands in a city of his (#301). */
  /** The button that starts the gathering, for whoever does not know that he can press and hold. */
  private others(u: Own): PanelAct[] {
    return this.units.some(x => this.mine(x) && x !== u) ? [{ id: 'gathering', label: 'Gather armies', tip: `Pick other armies of yours, and they march here and join this one. The quick way: ${this.i.touch ? 'press and hold them' : 'hold Shift and click them'} on the map.` }] : [];
  }
  private stands(a: OwnArmy): Pick<PanelState, 'state'> {
    const here = this.placeAt.get(a.hex), camp = campState(a, id => this.places.get(id)?.name ?? 'the city');
    return camp ? { state: camp } : a.stand ? { state: { text: a.hex in NARROW_PASSES ? `Holding ${NARROW_PASSES[a.hex]} Pass` : 'Holding', tip: a.hex in NARROW_PASSES ? `${HOLD} ${NARROWS}` : HOLD } } : here?.mine ? { state: { text: `Holds ${here.name}`, tip: `No army runs from a city of its own. If ${here.name} is attacked, everybody in it fights together behind the gate, until half of them are dead.` } } : a.hex in NARROW_PASSES ? { state: { text: `In ${NARROW_PASSES[a.hex]} Pass`, tip: `${NARROWS} He still runs from an army far bigger, unless you order him to hold.` } } : {};
  }

  /** Which armies come to the one that is picked, and when they are there. */
  private gatherWords(u: Own): PanelState {
    const s = this.on.state(), coming = this.units.filter((x): x is Own => this.group.has(x.army.id) && this.mine(x)), men = [u, ...coming].reduce((n, x) => n + menOf(x.army), 0);
    const facts = coming.map(({ army }): PanelFact => {
      const plan = army.hex === u.army.hex ? null : this.api.plan(s, army.id, u.army.hex), turns = plan?.stops.length;
      return { text: `${shortName(army)}: ${army.hex === u.army.hex ? 'here' : !plan ? 'no way' : turns === 1 ? 'this turn' : `${turns} turns`}`, tip: plan || army.hex === u.army.hex ? 'It marches there, follows if that army moves on, and joins it when they meet.' : 'There is no way there that is open now.' };
    });
    const r = coming.length ? this.api.apply(s, { kind: 'gather', into: u.army.id, armies: coming.map(x => x.army.id) }) : null, no = r && !r.ok ? r.reason : '';
    return { name: shortName(u.army), title: coming.length ? `Gather at ${called(u.army.name)}` : 'No army picked yet', ...(coming.length && { note: count(men, 'man', 'men') }), facts, lines: no ? [no] : [],
      help: `${this.i.touch ? 'Tap or hold' : 'Click'} your other armies on the map to add them, and again to take one out. They march to ${called(u.army.name)} and become one army with it.`,
      acts: [...(coming.length && !no ? [{ id: 'gather', label: 'March and join', main: true, small: true } as const] : []), { id: 'alone', label: 'Cancel', small: true }] };
  }

  private words(u: Own, way: Way | null): PanelState {
    if (this.founding) return this.settlers(u);
    if (this.breaking) return this.siegeOf(u);
    if (this.gathering) return this.gatherWords(u);
    const a = u.army, s = this.on.state(), { words } = this.ground, who = this.who(a), left = a.left / MARCH_UNIT, touch = this.i.touch, tap = touch ? 'Tap' : 'Click';
    // On a phone the cards make room for the way while he looks at one.
    const bare = !!this.look && this.i.small, out: PanelState = { name: shortName(a), held: true, left, allowance: this.allowance, lines: [], ...(!this.look && this.stands(a)), ...(!bare && { ...cards(a, true), tabs: this.tabsOf(a.hex), picked: this.picks }) };
    if (!this.look) {
      const here = this.placeAt.get(a.hex), others = this.units.filter((x): x is Own => this.mine(x) && x !== u && x.army.hex === a.hex).map(x => x.army);
      this.offers = armyOffers(this.api, s, a, [...this.picks], others, here);
      if (this.picks.size) { const on = this.sea?.boarding(a, this.picks), said = this.picking(a.units); return { ...out, ...said, lines: [...said.lines, ...(on?.lines ?? [])], acts: [...(on?.acts ?? []), ...(said.acts ?? [])] }; }
      if (!way) {
        const waits = this.ships(a);
        if (waits) Object.assign(out, { stop: true, state: { text: `Boards the ${waits.name} next turn`, tip: 'It waits beside the fleet and goes aboard at the start of the next turn. The fleet must not sail before then. Stop takes the order back.' } });
        const { acts, facts, lines } = this.beside(u), ships = this.sea?.boarding(a), into = here?.mine ? `put ${a.units.length > 1 ? 'them' : 'it'} into ${here.name}` : '';
        const go = left < 0.4 ? 'He has no movement left. End the turn to rest him.' : `${tap} a hex to ${touch ? 'see the way there, and again to march' : 'march there'}. The pale area is as far as he gets this turn.`;
        const ranks = a.units.length > 1 ? `${tap} units to split them off${into && ` or ${into}`}.` : into && `${tap} the unit to ${into}.`;
        const site = this.sites.get(a.hex);
        return { ...out, facts: [...facts, ...guardFacts(site, s.player)], lines: [...lines, ...(ships?.lines ?? []), ...(this.offers.no && !ships?.acts.length ? [this.offers.no] : [])], help: joinTips(go, ranks, cardTips(a.units)), acts: [...acts, ...foundAct(site, a.id, !acts.length), ...(ships?.acts ?? []), ...this.offers.list, ...this.others(u)] };
      }
      out.acts = this.offers.list;
    }
    if (!way) return out;
    delete out.note; // his men are on the cards, and against whom he marches in the facts
    out.brief = count(menOf(a), 'man', 'men');
    const { plan, foe, city, place, bar } = way, passing = !!this.look && !touch;
    if (!plan) return { ...out, passing, title: foe && !city ? `Cannot attack ${called(foe.name)}` : city ?? place ? `Cannot attack ${(city ?? place)!.name}` : this.look ? 'No way there' : `Waiting to go on to ${words.place(way.to)}`, lines: [way.why ?? 'There is no way there.'], blocked: true, stop: !this.look };
    const to = plan.hexes[plan.hexes.length - 1]!, turns = plan.stops.length, arrive = SEASONS[(s.turn - 1 + turns - 1) % SEASONS.length]!;
    const cost = turns === 1 ? this.api.reach(s, a.id).get(to) : undefined, path: Path = { hexes: [...plan.hexes], costs: [], total: 0 }, d = words.describe(path, turns, who, arrive);
    const at = this.aimed(u, way), holder = this.units.find(x => x.army.id === this.holds.get(to))?.army, moves = plan.stops[0]! > 0;
    const facts: PanelFact[] = [...leaves(a, this.placeAt.get(to)?.id), ...(at?.facts ?? []).map(f => (f.bad ? f : { ...f, more: true as const }))], wall = !!this.look && !!this.walled(u, to);
    if (wall) facts.push({ text: 'The gate is shut', tip: SHUT });
    if (bar) facts.push({ text: 'Stops beside it', tip: 'It holds the ground there, so the march ends beside it. Attack it from there, or choose another way.' });
    else if (holder && !at) facts.push({ text: `Ground held by ${called(holder.name)}`, tip: 'The march ends here, and only an attack leads on past it.' });
    facts.push({ text: `${d.when}${cost === undefined ? '' : `, ${one(cost)} movement`}`, tip: `${d.road}. ${d.slow}.` });
    if (!moves) facts.push({ text: 'Sets out next turn', tip: 'He has too little movement left for the first step.' });
    const warn = who.season === 'winter' ? null : words.beforeWinter(plan.hexes[plan.stops[0]!]!, SEASONS[s.turn % SEASONS.length]!);
    Object.assign(out, { passing, facts, title: at ? at.title : bar ? `${isPlace(bar) ? `The garrison of ${bar.name}` : upper(called(bar.name))} bars the way` : d.title.replace(/^To (.* region)$/, 'To the $1') });
    if (this.look) facts.push(...(this.tin?.factsIn(to) ?? []));
    if (warn) out.lines.push(warn);
    if (!this.look) {
      out.stop = true; out.help = 'He goes on by himself when you end the turn. Stop takes the order back.';
      const to = s.armies.find(x => x.id === s.armies.find(y => y.id === a.id)?.joins);
      const ship = this.ships(a);
      if (ship) facts.unshift({ text: `Goes aboard the ${ship.name}`, tip: 'It goes aboard as soon as it is there, if the fleet still lies there.' });
      if (to) facts.unshift({ text: `Joins ${called(to.name)}`, tip: 'It follows that army if it moves on, and they become one when they meet.' });
    }
    else if (touch) {
      out.march = !moves ? 'Send' : at?.go ?? (bar ? 'March up' : 'March');
      out.help = 'Tap the same hex again, or the gold button, to give the order. Tap another hex to look at that way.';
      const next = bar && this.aimed(u, this.wayTo(u, bar.hex));
      if (next) out.acts = [{ id: `go:${bar.hex}`, label: next.title, tip: joinTips(...next.facts.map(f => `${f.text}${f.tip ? `\t${f.tip}` : ''}`)) }];
    } else if (wall) out.help = 'Click to choose how you break in.';
    else out.help = `Click to ${!moves ? 'send him' : bar ? 'march up to it' : (at?.go ?? 'March').toLowerCase()}.`;
    return out;
  }

  update(dt: number): 'move' | 'wave' | null {
    if (this.held) return this.changed ? (this.changed = false, 'move') : null;
    this.stage.tick(dt); this.approach(dt);
    let moving = false;
    const walkers = this.units.filter(u => u.walk);
    let turned: Marcher | null = null;
    for (const u of walkers) { moving = true; const there = this.stage.step(u, u.walk!.end, u.walk!.pace, dt); if ((this.advance(u) || there) && this.mine(u)) turned = u; }
    if (turned) this.lookAbout(turned); // the ground first, then who stands on it
    for (const u of walkers) if (u.walk) { if (u.s >= u.walk.end - 1e-6) this.arrive(u); else this.cue(u); }
    if (this.sea?.step(dt, () => this.lookOut())) moving = true;
    if (this.tin?.step(dt)) moving = true;
    if (this.envoys?.step(dt)) moving = true;
    if (this.follow && (this.follow.walking || this.prey)) { this.stage.follow(this.follow, dt, this.prey); this.widen(dt); }
    if (this.fog.update(dt)) moving = true;
    const drawn = this.stage.draw(moving || this.changed, dt);
    this.changed = false;
    if (drawn === 'wave') this.tin?.draw(false); // with the banners the animals shift their weight; a full frame comes through pose()
    if (drawn) { this.layer.setZoom(this.i.camera.dist); this.heldLayer.setZoom(this.i.camera.dist); }
    return drawn;
  }
  pose(dt: number): void { this.stage.pose(dt); this.tin?.draw(true); this.layer.setZoom(this.i.camera.dist); this.heldLayer.setZoom(this.i.camera.dist); }
  standing(): Map<string, { room: number; x: number }> { return this.stage.standing(); }
  boxes(): [number, number, number, number][] { return [...this.stage.boxes(), ...this.panel.boxes, ...(this.sea?.boxes() ?? []), ...(this.tin?.boxes() ?? []), ...(this.tin?.names ?? [])] as [number, number, number, number][]; }
  overlay(): void {
    const t = new Map<string, Tag>();
    for (const u of this.units) { const [x, z] = this.stage.at(u); t.set(String(u.army.id), { ...(u.aside && { off: true as const }), x, y: this.i.ctx.groundY(x, z), z, ...(u.army.mine && { left: u.army.left / MARCH_UNIT }), ...(u === this.prey && { above: this.stage.tall(u) }), selected: u === this.sel || this.group.has(u.army.id) }); }
    this.sea?.overlay(t);
    this.panel.update(this.i.camera, t, this.allowance, this.stage.visible);
    this.tin?.overlay([...this.stage.boxes(), ...this.panel.boxes], x => this.panel.topAt(x));
    this.envoys?.update();
  }

  /** For the hex card: ground he cannot see now, or has never seen, and what that means. */
  sightOf(hex: string): PanelFact | undefined {
    if (this.sight.has(hex)) return undefined;
    const land = this.ground.map.parts.has(hex);
    if (!this.known.has(hex)) return { text: 'Never seen', ...(land && { tip: 'There may be a town, a mine or an army here.' }) };
    return land ? { text: 'Out of sight', tip: 'An army may stand here now.' } : undefined;
  }

  /** For the hex card: who holds the place in it, who guards it, and the army whose ground it is. */
  rowsOf(hex: string): Row[] {
    const p = this.placeAt.get(hex), region = p && this.places.get(`capital:${p.region}`), foe = this.units.find(u => u.army.id === this.holds.get(hex))?.army;
    const size = p && this.sizes.get(p.id);
    return [
      ...(size ? [['Size', size.text, size.tip] as Row] : []),
      ...(p?.walled ? [['Wall', 'Of stone', 'Its gate is shut to an enemy. He has to break in, or dig under the wall.'] as Row] : []),
      ...(p?.kind === 'town' && p.faction !== region?.faction ? [['Town held by', FACTION_NAMES[p.faction]] as Row] : []),
      ...(p ? [['Garrison', garrisonWords(p)] as Row] : []),
      ...siteRows(this.sites.get(hex)),
      ...(this.sea?.rowsOf(hex) ?? []),
      ...(foe ? [['Ground held', upper(`by ${called(foe.name)}`), 'A march ends here, and only an attack leads on past it.'] as Row] : []),
    ];
  }

  /** For the QA scripts, and in every build: only what is on the map. */
  readonly qa = {
    select: (id: number | null) => this.select(this.units.find(u => u.army.id === id) ?? null),
    look: (hex: string) => this.preview(hex), place: (id: PlaceId) => this.pickPlace(id), unit: (id: number) => this.panel.onUnit(id), act: (id: string) => this.act(id), go: () => this.go(), skip: () => this.skip(), hold: (on: boolean) => { this.held = on; this.changed = true; },
    fleet: (id: number | null) => this.pickFleet(id === null ? null : this.sea?.unit(id) ?? null), harbor: (id: string) => this.openHarbor(id),
    ships: () => ({ selected: this.sea?.sel?.fleet.id ?? null, harbor: this.sea?.port ?? null, look: this.sea?.look?.to ?? null, landing: !!this.sea?.landing, at: (this.sea?.units ?? []).map(u => ({ id: u.fleet.id, name: u.fleet.name, hex: u.fleet.hex, pos: u.pos, sailing: !!u.sail })), film: this.sea?.show_.filming ?? null }), still: (t: number | null) => { if (this.sea) this.sea.show_.still = t; },
    envoys: () => this.envoys?.qa ?? [],
    caravan: (id: number | null) => this.pickCaravan(id === null ? null : this.tin?.unit(id) ?? null),
    caravans: () => ({ selected: this.tin?.sel?.view.id ?? null, at: (this.tin?.units ?? []).map(u => ({ id: u.view.id, hex: u.view.hex, pos: u.sea && u.boat ? [u.boat.x, u.boat.z] : [u.x, u.z], sea: u.sea, grow: u.grow, walking: !!u.walk, taken: u.taken !== null, box: [...u.box] })) }),
    state: () => ({ selected: this.sel?.army.id ?? null, place: this.city, picks: [...this.picks], breaking: this.breaking?.id ?? null, offers: this.offers.list.map((o: Offer) => o.id), founding: !!this.founding, playing: this.playing, look: this.look?.to ?? null, figures: this.units.map(u => u.fig?.hasMan ?? null), at: this.units.map(u => ({ id: u.army.id, hex: u.army.hex, pos: u.pos, walking: !!u.walk })) }),
  };
}

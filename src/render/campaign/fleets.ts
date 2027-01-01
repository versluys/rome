// The campaign's fleets and harbors on the map (#316). armies.ts has the one panel, the one stage and the pointer, and
// asks this for everything that has to do with ships: a fleet is picked, sent and shown in the same way as an army.
// Where a fleet can go, the way it takes and why it cannot come from the engine (`api.sea`, and the refusals of `apply`).
// What is seen of other fleets comes through sea.ts, and nothing here reads the state's own list for them.
import { MARCH_UNIT, type CampaignApi, type CampaignEvent, type CampaignState, type HarborView, type PassageView, type SeaApi, type SeaOrder, type ShipView, type SiteView } from '../../shared/campaign';
import { neighbours, SEASONS } from '../../shared/march';
import { joinTips } from '../../ui/tip';
import type { ArmiesInput, ArmyGround } from '../map/army';
import type { ArmyPanel, PanelAct, PanelFact, PanelState, PanelTab, Tag } from '../map/army/panel';
import type { Route } from '../map/army/route';
import type { Figure, Stage } from '../map/army/stage';
import { WaterNet } from '../map/army/voyage';
import { hexAt } from '../map/hexmath';
import type { Row } from '../map/holdings';
import type { FigureMaker } from '../map/layers/armies';
import { HarborMarks } from '../map/layers/harbor-marks';
import type { MarchLayer } from '../map/layers/march';
import { mapColorOf } from '../map/layers/regions';
import { claimFacts, stormWords, type AimWords } from './aim';
import { meeting } from './fight';
import { harborSite, landFacts } from './found';
import { boardOffers, fleetCards, fleetTag, harborName, harborWords, hurt, inspectFleet, kindOf, lookFleets, passageRow, seaAim, seaAimWords, seaTabs, shipTips, shores, splitOffers, squadrons, wearOn, type OwnFleet, type SeaOffer, type SeenFleet, type SeenShip } from './sea';
import { SeaReports } from './sea-report';
import { SeaShow } from './sea-show';
import { Squall } from './squall';
import { upper } from './roster';
import { count, called, menOf, type OwnArmy, type SeenPlace } from './seen';

/** Half the room a ship takes, metres of the figure, and how it lies when it lies still: its side to the camera. */
const BEAM = 1.05, EASE = Math.PI * 0.62;
/** A ship is far bigger than a hex. While he chooses a hex beside it, it is drawn this much smaller. */
const SHORE_SIZE = 0.4;
/** A voyage of any length is over in about this long, seconds, so a far one goes fast. */
const SAIL_S = 7, SAIL_MIN = 2.2;
/** How long a storm shakes a ship, and how long one takes to go down, seconds. */
const STORM_S = 1.8, SINK_S = 2.4;
const STORMS = 'In winter the open sea and the coast bring storms, and more of them the longer a fleet is out there. Harbors, bays and rivers are safe. A storm damages every squadron, light ships most, and a damaged one sinks sooner. The men aboard drown with their ships.';
/** The least time between two looks about while a fleet sails, seconds. A voyage may be a hundred hexes long. */
const LOOK_S = 0.2;
const MOVEMENT = 'What is left of its voyage this turn. The open sea, the coast and rivers each cost their own, and a fleet is as fast as its slowest ships. Next turn it is full again.';

export interface Sailor extends Figure {
  fleet: SeenFleet;
  /** A storm shakes it, or it goes down: how far that is, 0 to 1. */
  fate: { sinks: boolean; t: number; sky: Squall | null; done: () => void } | null;
  sail: { end: number; pace: number; path: readonly string[]; k: number; done: () => void } | null;
}
type Own = Sailor & { fleet: OwnFleet };
export const isSailor = (f: Figure): f is Sailor => 'fleet' in f;

/** The way to a hex by water, or ashore. `bar`: enemy ships guard the water ahead, so it ends before the goal. */
interface Voyage { readonly to: string; readonly plan: NonNullable<ReturnType<SeaApi['plan']>> | null; readonly route: Route | null; readonly foe?: SeenFleet; readonly friend?: SeenFleet; readonly bar?: true; readonly ashore?: true; /** Going ashore there is an attack from the ships. */ readonly storm?: AimWords; /** The way to safe water, which he has not ordered. */ readonly haven?: true; readonly why?: string }

/** What armies.ts lends. */
export interface Deck {
  readonly i: ArmiesInput; readonly water: NonNullable<ArmiesInput['water']>; readonly api: CampaignApi & { readonly sea: SeaApi }; readonly ground: ArmyGround;
  readonly panel: ArmyPanel; readonly stage: Stage<Figure>; readonly layer: MarchLayer;
  state(): CampaignState;
  order(o: SeaOrder): void;
  /** The cards he has picked, by id. */ picks(): ReadonlySet<number>;
  /** The capital or town in a hex. */ placeAt(hex: string): SeenPlace | undefined;
  /** His armies in a hex. */ armiesAt(hex: string): readonly OwnArmy[];
  /** Everybody and everything in a hex. */ tabs(hex: string): PanelTab[];
  /** The harbor in a hex, when a town can be founded there or is being built (#316). */ site(hex: string): SiteView | undefined;
  /** The figures on the stage are others now. */ changed(): void;
  /** Everybody on the stage, armies too. */ figures(): readonly Figure[];
}

export class Fleets {
  readonly units: Sailor[] = [];
  /** The fleet he has picked, or the harbor whose panel is open. Never both, and never together with an army or a place. */
  sel: Sailor | null = null; port: string | null = null;
  /** The hexes where the army aboard can go ashore, while he chooses one. */
  private shore: readonly string[] | null = null; private noShore = '';
  look: Voyage | null = null;
  private harbors: ReadonlyMap<string, HarborView> = new Map(); private at: ReadonlyMap<string, HarborView> = new Map();
  private passages: readonly PassageView[] = [];
  private readonly types: ReadonlyMap<string, ShipView>;
  /** Where ships lie and the lines they sail. The trade ships (caravans.ts) go by it too. */
  readonly net: WaterNet;
  private readonly marks: HarborMarks; private readonly reports: SeaReports;
  private readonly posts = new Map<number, string>();
  private make: FigureMaker | null = null;
  private orders: ReadonlyMap<string, SeaOrder> = new Map();
  private lit = ''; private sinceLook = 0;
  /** The film of a battle. */
  readonly show_: SeaShow;

  constructor(private readonly d: Deck) {
    const { i, water, ground } = d;
    this.types = new Map(d.api.sea.ships().map(t => [t.t, t]));
    const quays = new Map(water.ports.map(p => [p.hex, [p.x + p.dx * Math.min(5, p.run * 0.6), p.z + p.dz * Math.min(5, p.run * 0.6)] as const]));
    this.net = new WaterNet({ centre: h => ground.net.centre(h), wet: water.wet, rivers: water.rivers, quay: h => { const q = quays.get(h); return q && [q[0], q[1]]; }, hexOf: (x, z) => hexAt(x * 1000, z * 1000, ground.radiusM).join() });
    this.marks = new HarborMarks(i.root, i.ctx, i.camera);
    this.reports = new SeaReports(i.root, i.camera, i.ctx.groundY);
    this.show_ = new SeaShow({ i, stage: d.stage, wet: water.wet, stand: h => this.net.stand(h), unit: id => this.unit(id), figures: () => d.figures(), make: () => this.make, marks: on => this.marks.setVisible(on),
      drop: id => { const u = this.unit(id); if (u) this.drop(u); },
      dress: (u, after) => { const f = lookFleets(d.api.sea, after).find(x => x.id === u.fleet.id); if (!f) return; if (kindOf(u.fleet) !== kindOf(f)) { u.fig?.dispose(); this.dress(u, f); if (u.aside) u.fig?.setVisible(false); } if (u.fig) u.fig.wear = wearOn(f); u.fleet = { ...f, hex: u.fleet.hex }; } });
  }

  // ---- the state ----

  sync(s: CampaignState): void {
    const { sea } = this.d.api, seen = lookFleets(sea, s);
    this.posts.clear();
    for (const u of [...this.units]) if (!seen.some(f => f.id === u.fleet.id)) this.drop(u);
    for (const f of seen) this.place(f).route = null;
    this.harbors = new Map(sea.harbors(s).map(h => [h.id, h])); this.at = new Map([...this.harbors.values()].map(h => [h.hex, h]));
    this.passages = sea.passages(s);
    if (this.port && !this.harbors.has(this.port)) this.port = null;
    this.look = null; this.shore = null; this.lit = '';
    for (const u of this.units) delete u.size;
    this.mark(s);
  }
  private mark(s: CampaignState): void {
    const { ports } = this.d.water, gate = new Map(this.passages.map(p => [p.hex, p]));
    const spot = (id: string, hex: string): { x: number; z: number } => { const p = ports.find(q => q.id === id) ?? ports.find(q => q.hex === hex), [x, z] = this.d.ground.net.centre(hex); return p ? { x: p.x + p.dx, z: p.z + p.dz } : { x, z }; };
    const known = [...this.harbors.values()].map(h => { const p = gate.get(h.hex); gate.delete(h.hex); return { id: h.id, hex: h.hex, ...spot(h.id, h.hex), color: mapColorOf(h.faction), mine: h.faction === s.player, ...(h.building?.length && { busy: true }), ...(p && { gate: gateName(p) }) }; });
    // Where the mouths are, and who holds them, everybody knows, like the borders.
    this.marks.set([...known, ...[...gate.values()].map(p => ({ id: `gate:${p.id}`, hex: p.hex, ...spot('', p.hex), color: mapColorOf(p.holder), mine: p.holder === s.player, gate: gateName(p) }))]);
  }
  private place(f: SeenFleet): Sailor {
    let u = this.units.find(x => x.fleet.id === f.id);
    if (!u) {
      u = { fleet: f, pos: this.net.stand(f.hex), facing: EASE, ease: EASE, beam: BEAM, route: null, s: 0, speed: 0, sail: null, fate: null, get hex() { return this.fleet.hex; }, get walking() { return !!this.sail || !!this.fate; } };
      this.units.push(u);
      this.d.panel.addTag(`f${f.id}`, '', mapColorOf(f.faction));
      this.dress(u, f);
      this.d.changed();
    } else {
      if (u.fleet.hex !== f.hex) { u.pos = this.net.stand(f.hex); u.route = null; }
      if (kindOf(u.fleet) !== kindOf(f)) { u.fig?.dispose(); this.dress(u, f); }
    }
    u.fleet = f; u.s = 0;
    if (u.fig) u.fig.wear = wearOn(f);
    this.d.panel.nameTag(`f${f.id}`, fleetTag(f));
    return u;
  }
  private drop(u: Sailor): void {
    u.fate?.sky?.gone();
    if (this.sel === u) this.clear();
    this.units.splice(this.units.indexOf(u), 1);
    this.d.panel.dropTag(`f${u.fleet.id}`);
    u.fig?.dispose();
    this.d.changed();
  }
  private dress(u: Sailor, f: SeenFleet): void { const fig = this.make?.(f.faction, { type: kindOf(f) }); if (fig) { u.fig = fig; fig.wear = wearOn(f); fig.setVisible(this.d.stage.visible); fig.selected = u === this.sel; } else delete u.fig; }
  /** The figures have been loaded. */
  drawWith(make: FigureMaker): void { this.make = make; for (const u of this.units) this.dress(u, u.fleet); }

  // ---- what is picked ----

  private own(): Own | null { return this.sel?.fleet.mine ? this.sel as Own : null; }
  /** He has a fleet of his in hand, so a press on the map is an order to it. */
  get commands(): boolean { return !!this.own(); }
  get active(): boolean { return !!this.sel || !!this.port; }
  get landing(): boolean { return !!this.shore; }
  clear(): void { for (const u of this.units) if (u.fig) u.fig.selected = false; this.sel = null; this.port = null; this.look = null; this.shore = null; this.lit = ''; for (const u of this.units) delete u.size; }
  pick(u: Sailor): void { this.clear(); this.sel = u; if (u.fig) u.fig.selected = true; }
  /** Open the panel of a harbor he knows. */
  open(id: string): boolean { if (!this.harbors.has(id)) return false; this.clear(); this.port = id; return true; }
  unit(id: number): Sailor | undefined { return this.units.find(u => u.fleet.id === id); }
  harborIn(hex: string): HarborView | undefined { return this.at.get(hex); }
  /** The hex of what is picked. */
  get hex(): string | undefined { return this.sel?.fleet.hex ?? (this.port ? this.harbors.get(this.port)?.hex : undefined); }
  /** Where what is picked is drawn, so that the panel can keep clear of it. */
  spot(): readonly [number, number] | null { return this.sel ? this.d.stage.at(this.sel) : this.port ? this.d.ground.net.centre(this.harbors.get(this.port)!.hex) : null; }
  tabsIn(hex: string): PanelTab[] { return seaTabs(this.units.map(u => u.fleet).filter(f => f.hex === hex).sort((a, b) => Number(b.mine) - Number(a.mine) || a.id - b.id), this.at.get(hex), { ...(this.sel && { fleet: this.sel.fleet.id }), ...(this.port && { harbor: this.port }) }); }
  /** Which harbor's badge is under a point. */
  badge(px: number, py: number, touch: boolean): string | null { const m = this.marks.hit(px, py, touch); return m && this.harbors.has(m.id) ? m.id : null; }

  /** The squadrons whose cards he can pick: those of a fleet of his with more than one. */
  pickable(): readonly SeenShip[] { const f = this.own()?.fleet; return f && f.ships.length > 1 ? f.ships : []; }

  // ---- orders ----

  /** Look at the way to a hex. True when something changed. */
  preview(to: string | undefined): boolean {
    const u = this.own();
    if (!u || this.look?.to === to) return false;
    if (!to || (to === u.fleet.hex && !this.shore)) { if (!this.look) return false; this.look = null; } else this.look = this.wayTo(u, to);
    if (this.d.i.touch) this.d.i.mark(this.look?.to);
    return true;
  }
  /** Whether a second press on this hex gives the order. */
  sure(to: string): boolean { return (this.look?.to ?? this.own()?.fleet.goal) === to; }
  get ready(): boolean { return !!this.look && (!!this.look.plan || !!this.look.ashore); }

  go(): void {
    const u = this.own(), way = this.look;
    if (!u || !way || !this.ready) return;
    this.d.i.mark(undefined);
    this.d.order(way.ashore ? { kind: 'land', fleet: u.fleet.id, to: way.to } : { kind: 'sail', fleet: u.fleet.id, to: way.to });
  }
  stop(): void { const u = this.own(); if (u?.fleet.goal) this.d.order({ kind: 'sail', fleet: u.fleet.id, to: u.fleet.hex }); }
  /** A button of the panel. True when it was one of these. */
  act(id: string): boolean {
    const u = this.own(), o = this.orders.get(id);
    // A finger has no tooltip, so an attack first shows who is stronger, as a tap on the enemy does. The order goes out from there.
    if (o?.kind === 'sail' && this.d.i.touch && this.units.some(x => !x.fleet.mine && x.fleet.hex === o.to)) { this.preview(o.to); return true; }
    if (o) { this.d.order(o); return true; }
    if (id === 'ashore' && u) { this.look = null; this.shore = this.shores(u).hexes; this.lit = ''; u.size = SHORE_SIZE; return true; }
    if (id === 'aboard') { this.back(); return true; }
    return false;
  }
  /** Escape: out of choosing a shore first. True when that was it. */
  back(): boolean { if (!this.shore) return false; this.shore = null; if (this.sel) delete this.sel.size; this.look = null; this.lit = ''; this.d.i.mark(undefined); return true; }

  /** Land before water, because when it can go ashore nowhere the panel gives the reason of the first hex. */
  private shores(u: Own): ReturnType<typeof shores> { const near = [u.fleet.hex, ...neighbours(u.fleet.hex)], dry = (hex: string): boolean => this.d.ground.map.parts.has(hex); return shores(this.d.api, this.d.state(), u.fleet.id, [...near.filter(dry), ...near.filter(x => !dry(x))]); }
  private wayTo(u: Own, to: string): Voyage {
    const { api } = this.d, s = this.d.state(), none = { to, plan: null, route: null }, may = (o: SeaOrder): string | null => { const r = api.apply(s, o); return r.ok ? null : r.reason; };
    /** Ashore in that hex, or why not. Where somebody holds it and nobody can walk there, that is an attack. */
    const ashore = (): Voyage => {
      const r = api.apply(s, { kind: 'land', fleet: u.fleet.id, to }), m = r.ok && r.state.battle ? meeting(api, r.state) : null;
      return r.ok ? { ...none, ashore: true, ...(m && { storm: ((w: AimWords): AimWords => ({ ...w, facts: [...w.facts, ...claimFacts(api, s, m.place?.id)] }))(stormWords(u.fleet.army!, m.armies[1], m.place)) }) } : { ...none, why: r.reason };
    };
    if (this.shore) return ashore();
    const others = this.units.filter(x => x !== u && x.fleet.hex === to).map(x => x.fleet), foe = others.find(f => !f.mine), friend = others.find(f => f.mine && !((f as OwnFleet).army && u.fleet.army)), plan = api.sea.plan(s, u.fleet.id, to);
    if (!plan) {
      // Land beside the fleet, where its army can go ashore. Nobody has to know the button for that.
      const there = u.fleet.army && neighbours(u.fleet.hex).includes(to) ? ashore() : null;
      if (there?.ashore) return there;
      const why = may({ kind: 'sail', fleet: u.fleet.id, to });
      return { ...none, ...(foe && { foe }), ...(why && { why }) };
    }
    const bar = !foe && plan.hexes[plan.hexes.length - 1] !== to;
    // The line to an enemy goes all the way to it, though the fleet strikes from the hex beside.
    return { to, plan, route: this.net.route(foe ? [...plan.hexes, to] : plan.hexes, u.pos), ...(foe ? { foe } : bar ? { bar: true as const } : friend && { friend }) };
  }

  // ---- the panel ----

  /** Light the hexes, draw the way and its flags, and say what is picked. */
  show(): PanelState {
    const { layer, panel, i, api } = this.d, s = this.d.state(), u = this.own();
    this.orders = new Map();
    if (!u) {
      layer.setReach(null); layer.setWay(null); panel.setFlags([]); this.lit = '';
      if (this.sel) return { ...inspectFleet(this.sel.fleet, this.types), tabs: this.d.tabs(this.sel.fleet.hex) };
      const h = this.harbors.get(this.port!)!, w = harborWords(h, s, this.passages.find(p => p.hex === h.hex));
      this.orders = w.orders;
      const site = harborSite(this.d.site(h.hex), s.player), { state } = w;
      return { ...state, facts: [...site.facts, ...(state.facts ?? [])], lines: [...site.lines, ...state.lines], acts: [...site.acts, ...(state.acts ?? []).map(a => (site.acts.length ? { ...a, main: false } : a))], tabs: this.d.tabs(h.hex) };
    }
    const key = `${u.fleet.id}|${u.fleet.hex}|${u.fleet.left}|${s.turn}|${this.shore?.join() ?? ''}`;
    if (key !== this.lit) {
      this.lit = key;
      if (this.shore) layer.setReach(this.shore, 'shore'); else layer.setReach(api.sea.reach(s, u.fleet.id).keys(), 'sea');
    }
    const way = this.look ?? (this.shore || this.d.picks().size ? null : u.fleet.goal ? this.wayTo(u, u.fleet.goal) : this.refuge(u).way), plan = way?.plan, r = way?.route;
    if (plan && r) {
      const worst = worstOf(plan.storms), end = r.cum[r.cum.length - 1]!, reach = way.foe && this.strikes(u, way.to), marks = plan.stops.map((k, n) => (way.foe && n === plan.stops.length - 1 ? end : r.marks[k]!));
      layer.setWay(r, 0, way.foe ? (reach ? end : r.marks[plan.stops[0]!]!) : marks[0]!);
      panel.setFlags(marks.map((m, k) => { const n = r.cum.findIndex(c => c >= m - 1e-6), [x, z] = r.pts[n < 0 ? r.pts.length - 1 : n]!; return { p: [x, i.ctx.groundY(x, z), z] as [number, number, number], goal: k === marks.length - 1, ...(k === worst && { storm: `Storm ${plan.storms![k]}%` }) }; }));
    } else { layer.setWay(null); panel.setFlags([]); }
    return this.words(u, way?.haven ? null : way);
  }
  /** Whether it can attack there this turn. */
  private strikes(u: Own, to: string): boolean { return this.d.api.sea.reach(this.d.state(), u.fleet.id).has(to); }

  /** What a hex of water is called: its harbor, its region, the coast it lies off, or the open sea. */
  waters(hex: string): string {
    const { words, map } = this.d.ground, h = this.at.get(hex), gate = this.passages.find(p => p.hex === hex);
    if (gate) return gate.name;
    if (h) return harborName(h);
    const land = (x: string): string | null => { const p = words.place(x); return map.parts.has(x) && p !== 'Open country' ? (/ region$/.test(p) ? `the ${p}` : p) : null; };
    const here = land(hex);
    if (here) return here;
    const seen = new Set([hex]);
    for (let edge = [hex], ring = 0; ring < 4; ring++) {
      edge = edge.flatMap(neighbours).filter(x => !seen.has(x) && !!seen.add(x));
      const near = edge.map(land).find(Boolean);
      if (near) return `the sea off ${near}`;
    }
    return 'the open sea';
  }

  private words(u: Own, way: Voyage | null): PanelState {
    const f = u.fleet, { api, i } = this.d, s = this.d.state(), touch = i.touch, tap = touch ? 'Tap' : 'Click', left = f.left / MARCH_UNIT, room = this.room(f), on = f.army ? menOf(f.army) : 0;
    const bare = !!this.look && i.small, load: PanelFact = f.army ? { text: `${upper(called(f.army.name))} aboard, ${on.toLocaleString('en-US')} of ${count(room, 'man', 'men')}`, ...(!this.look && { tip: `${f.army.units.map(x => `${x.name} ${x.men}`).join(', ')}. The men on a ship that sinks drown.` }) } : { text: `Room for ${room.toLocaleString('en-US')} men`, tip: `${tap} one of your armies, near or far, and it comes and goes aboard. When not all of it finds room, as many go as do.` };
    const out: PanelState = { name: f.name, held: true, left, allowance: this.d.ground.map.rules.allowance, moves: MOVEMENT, lines: [], note: this.made(f), ...(!bare && { roster: fleetCards(f, this.types)!, tabs: this.d.tabs(f.hex) }) };
    if (this.pickable().length && !bare) { out.roster = fleetCards(f, this.types, true)!; out.picked = this.d.picks(); }
    if (!this.look && this.d.picks().size) return { ...out, ...this.picking(f) };
    if (this.shore && !this.look) return { ...out, title: 'Go ashore where?', facts: [load], help: `${tap} one of the golden hexes. The army can go ashore where the fleet lies, or right beside it.`, acts: [{ id: 'aboard', label: 'Stay aboard', small: true }] };
    if (!way) {
      const offers = this.offers(u);
      this.orders = new Map(offers.list.map(o => [o.id, o.order]));
      const storm = api.sea.storm?.(s, f.id), run = this.refuge(u);
      return { ...out, facts: [...(storm ? [{ text: `Storm danger: ${storm}% if it stays at sea`, tip: STORMS, bad: true as const }] : []), ...run.facts, { ...load, ...(run.facts.length && { more: true as const }) }, ...(f.army ? landFacts(this.d.site(f.hex)) : [])], lines: [...run.lines, ...offers.no], acts: [...run.acts, ...offers.acts.map(a => (run.acts.length ? { id: a.id, label: a.label, ...(a.tip && { tip: a.tip }) } : a))],
        help: joinTips(left < 0.4 ? 'It has no movement left. End the turn to rest the crews.' : `${tap} the water to ${touch ? 'see the way there, and again to sail' : 'sail there'}. The pale area is as far as it gets this turn.`, this.pickable().length > 0 && `${tap} squadrons to split them off.`, shipTips(f.ships)) };
    }
    delete out.note;
    out.brief = squadrons(f.ships.length) + hurt(f.ships);
    const { plan, foe, friend } = way, passing = !!this.look && !touch;
    const go = way.storm?.go ?? 'Go ashore';
    if (way.ashore) return { ...out, passing, title: way.storm?.title ?? `Go ashore ${this.landWords(way.to)}`, facts: way.storm?.facts ?? [load], ...(touch ? { march: go, help: 'Tap the same hex again, or the gold button, to give the order.' } : { help: way.storm ? 'Click to attack.' : 'Click to go ashore here.' }), ...(this.shore && { acts: [{ id: 'aboard', label: 'Stay aboard', small: true as const }] }) };
    if (!plan) return { ...out, passing, title: foe ? `Cannot attack the ${foe.name}` : this.shore ? 'Cannot go ashore there' : this.look ? 'No way there' : `Waiting to sail on to ${this.waters(way.to)}`, lines: [way.why ?? 'There is no way there by water.'], blocked: true, stop: !this.look, ...(this.shore && { acts: [{ id: 'aboard', label: 'Stay aboard', small: true as const }] }) };
    const turns = plan.stops.length, moves = plan.stops[0]! > 0, now = !!foe && this.strikes(u, way.to), aim = foe && seaAimWords(f, foe, seaAim(api, s, f, foe, now));
    const facts: PanelFact[] = [...(aim?.facts ?? [])];
    if (way.bar) facts.push({ text: 'Stops short of it', tip: 'An enemy fleet guards its own hex and the water around it. The voyage ends before that water. Attack that fleet, or sail another way.' });
    const cost = turns === 1 || foe ? api.sea.reach(s, f.id).get(foe ? way.to : plan.hexes[plan.hexes.length - 1]!) : undefined;
    // On a small panel an attack says who is stronger and whether he will fight, which is what is to be decided.
    if (!foe || now) facts.push({ ...(foe && { more: true as const }), text: `${turns <= 1 ? 'Arrives this turn' : `${turns} turns, arrives in ${SEASONS[(s.turn - 1 + turns - 1) % SEASONS.length]!}`}${cost === undefined ? '' : `, ${(cost / (cost > 0 ? MARCH_UNIT : 1)).toFixed(1)} movement`}` });
    const worst = worstOf(plan.storms);
    if (worst >= 0) facts.push({ text: `Storm danger: ${plan.storms![worst]}%${turns > 1 ? ` on turn ${worst + 1}` : ''}`, tip: STORMS, bad: true });
    if (!moves && !now) facts.push({ text: 'Sets out next turn', tip: 'It has too little movement left for the first step.' });
    if (friend) facts.unshift({ text: `${squadrons(f.ships.length + (friend as OwnFleet).ships.length)} together`, tip: 'The two become one fleet, with the movement of the more tired of the two.' });
    if (f.army) facts.push({ ...load, more: true });
    Object.assign(out, { passing, facts, title: aim ? aim.title : way.bar ? this.barred(plan.hexes) : friend ? `Join the ${friend.name}` : `To ${this.waters(way.to)}` });
    const verb = !moves && !now ? 'Send' : aim ? aim.go : way.bar ? 'Sail up' : friend ? 'Join' : 'Sail';
    if (!this.look) { out.stop = true; out.help = 'It sails on by itself when you end the turn. Stop takes the order back.'; out.acts = this.refuge(u).acts.map(({ main: _, ...a }) => a); }
    else if (touch) { out.march = verb; out.help = 'Tap the same hex again, or the gold button, to give the order. Tap another hex to look at that way.'; }
    else out.help = `Click to ${verb === 'Send' ? 'send it' : verb === 'Join' ? 'join it' : verb === 'Sail up' ? 'sail up to it' : verb.toLowerCase()}.`;
    return out;
  }
  /**
   * A fleet of his in danger of a storm: the harbor it reaches with the least danger, what it risks on the way, and the button that sends it there (#319).
   * The way is on the map before he presses anything, so one press is enough, for a finger too.
   */
  private run_: { s: CampaignState; id: number; r: ReturnType<NonNullable<SeaApi['refuge']>> } | null = null;
  private refuge(u: Own): { way: Voyage | null; acts: PanelAct[]; facts: PanelFact[]; lines: string[] } {
    const { api } = this.d, s = this.d.state(), f = u.fleet, none = { way: null, acts: [], facts: [], lines: [] };
    if (!api.sea.refuge || !api.sea.storm?.(s, f.id)) return none;
    // The panel is drawn again for every hex he points at, and the search is not free: once for a fleet in each state.
    if (this.run_?.s !== s || this.run_.id !== f.id) this.run_ = { s, id: f.id, r: api.sea.refuge(s, f.id) };
    const { r } = this.run_;
    if (!r) return { ...none, lines: ['There is no safe harbor it can run to.'] };
    if (r.to === f.goal) return none;
    const { plan } = r, turns = plan.stops.length, worst = worstOf(plan.storms), risk = worst < 0 ? 0 : plan.storms![worst]!, when = turns <= 1 ? 'this turn' : `in ${turns} turns`;
    this.orders = new Map([...this.orders, ['refuge', { kind: 'sail', fleet: f.id, to: r.to }]]);
    return { way: { to: r.to, plan, route: this.net.route(plan.hexes, u.pos), haven: true }, lines: [],
      acts: [{ id: 'refuge', label: 'Run for harbor', main: true, small: true, tip: `It sails to ${r.name}, where no storm finds it, and arrives ${when}.${risk ? ` The danger of a storm on the way is ${risk}%.` : ' The way is safe too.'}` }],
      facts: [{ text: `${r.name}: ${when}`, tip: 'Safe water, and the way there with the least danger. It is on the map.' }, risk ? { text: `Storm on the way: ${risk}%${turns > 1 ? ` on turn ${worst + 1}` : ''}`, tip: STORMS, bad: true } : { text: 'No storm on the way' }] };
  }
  /** "3 squadrons of Span Galleys", or only how many when they are of several kinds. */
  private made(f: OwnFleet): string { const t = f.ships.every(x => x.t === f.ships[0]!.t) ? this.types.get(f.ships[0]!.t) : undefined; return `${squadrons(f.ships.length)}${t ? ` of ${t.label}` : ''}${hurt(f.ships)}`; }
  /** Who guards the water where a way ends too soon. Named only when there can be no doubt. */
  private barred(hexes: readonly string[]): string {
    const near = new Set(neighbours(hexes[hexes.length - 1]!).flatMap(h => [h, ...neighbours(h)])), foes = this.units.filter(x => !x.fleet.mine && near.has(x.fleet.hex));
    return foes.length === 1 ? `The ${foes[0]!.fleet.name} bars the way` : 'An enemy fleet bars the way';
  }
  private landWords(hex: string): string { const p = this.d.placeAt(hex), at = this.d.ground.words.place(hex); return p ? `at ${p.name}` : / region$/.test(at) ? `in the ${at}` : `at ${at}`; }

  /** What the cards he has picked come to, and what can be done with them: the same as with the units of an army. */
  private picking(f: OwnFleet): Partial<PanelState> & Pick<PanelState, 'lines'> {
    const mine = f.ships.filter(x => this.d.picks().has(x.id)), offers = splitOffers(this.d.api, this.d.state(), f, mine.map(x => x.id)), said = `${squadrons(mine.length)} picked`;
    this.orders = new Map(offers.list.map(o => [o.id, o.order]));
    return { ...(this.d.i.small ? { note: said, tabs: [] } : { facts: [{ text: said }] }), lines: [...offers.no], help: shipTips(f.ships), acts: [...offers.list, ...(mine.length < f.ships.length ? [{ id: 'all', label: 'Pick all' }] : []), { id: 'none', label: 'Pick none' }] };
  }

  /** What a picked fleet can do at once, one press each. */
  private offers(u: Own): { list: readonly SeaOffer[]; acts: readonly PanelAct[]; no: string[] } {
    const { api, i } = this.d, s = this.d.state(), f = u.fleet, list: SeaOffer[] = [], acts: PanelAct[] = [], no: string[] = [], reach = api.sea.reach(s, f.id);
    const sail = (to: SeenFleet, label: string, tip: string, main: boolean): void => { list.push({ id: `sail:${to.id}`, label, tip, order: { kind: 'sail', fleet: f.id, to: to.hex }, ...(main && { main: true }), ...(main && { small: true as const }) }); };
    for (const x of this.units.filter(x => !x.fleet.mine && reach.has(x.fleet.hex)).slice(0, 2)) { const w = seaAimWords(f, x.fleet, seaAim(api, s, f, x.fleet, true)); sail(x.fleet, w.title, joinTips(...w.facts.map(y => `${y.text}${y.tip ? `\t${y.tip}` : ''}`)), !list.length); }
    if (f.army) {
      const land = this.shores(u);
      if (land.hexes.length) acts.push({ id: 'ashore', label: 'Go ashore', small: true, tip: `Shows where ${called(f.army.name)} can go ashore: where the fleet lies, and right beside it.` });
      else if (land.no) no.push(land.no);
    }
    const on = boardOffers(api, s, this.d.armiesAt(f.hex), [f], 'fleet', x => this.room(x));
    list.push(...on.list); no.push(...on.no);
    // Fleets of his that lie here or that it can reach: the quick way is a press on them with this one picked.
    for (const x of this.units.filter((x): x is Own => x !== u && x.fleet.mine && !(x.fleet.army && f.army) && (x.fleet.hex === f.hex || reach.has(x.fleet.hex))).slice(0, i.small ? 1 : 2)) sail(x.fleet, `Join the ${x.fleet.name}`, `${x.fleet.hex === f.hex ? 'The two become one fleet.' : 'It sails there, and the two become one fleet.'} It has the movement of the more tired of the two. The quick way: ${touchWords(i.touch)} on the map.`, false);
    return { list, acts: [...list, ...acts], no };
  }
  /** What an army can do with the fleets in its hex. The orders go through `act`. */
  boarding(a: OwnArmy, picked?: ReadonlySet<number>): { acts: readonly PanelAct[]; lines: readonly string[] } {
    const here = this.units.filter((u): u is Own => u.fleet.mine && u.fleet.hex === a.hex).map(u => u.fleet), o = boardOffers(this.d.api, this.d.state(), [a], here, 'army', f => this.room(f), picked);
    this.orders = new Map(o.list.map(x => [x.id, x.order]));
    return { acts: o.list, lines: o.no.slice(0, 1) };
  }
  /** How many men a fleet carries. */
  room(f: OwnFleet): number { return f.ships.reduce((n, x) => n + (this.types.get(x.t)?.carries ?? 0), 0); }
  /** On the panel of a place of his with a harbor: the way to its ships. */
  yard(p: SeenPlace): PanelAct[] { const h = this.at.get(p.hex); return p.mine && h?.offers?.length ? [{ id: `yard:${h.id}`, label: 'Harbor', small: true, tip: 'The ships this harbor builds, and what is on the stocks.' }] : []; }

  // ---- showing what happened ----

  /** Fleets sail at the same time, each along its hexes. Null for one that is not on the map. */
  start(id: number, path: readonly string[]): { unit: Sailor; done: Promise<void> } | null {
    const u = this.unit(id);
    if (!u) return null;
    u.route = this.net.route(path, u.pos); u.s = 0;
    const end = u.route.cum[u.route.cum.length - 1]!, k = this.d.stage.scale();
    return { unit: u, done: new Promise<void>(done => { u.sail = { end, pace: Math.max(SAIL_MIN, end / (k * SAIL_S)), path, k: 0, done }; }) };
  }
  /** A storm strikes one of them, or it goes down for good. Comes back when that is over. */
  suffer(id: number, sinks: boolean, storm: boolean, skip: boolean): Promise<void> {
    const u = this.unit(id);
    if (!u) return Promise.resolve();
    if (skip) { if (sinks) this.drop(u); return Promise.resolve(); }
    if (sinks) this.d.panel.dropTag(`f${id}`);
    return new Promise<void>(done => { u.fate = { sinks, t: 0, sky: storm ? new Squall(this.d.i.root, sinks) : null, done }; });
  }
  /** The film of a battle at sea (sea-show.ts). What came of it is settled already. Without the figures there is no film, and a fleet that is lost goes down as in a storm. */
  async film(e: CampaignEvent, gone: readonly number[], after: CampaignState, skip: () => boolean): Promise<void> {
    if (await this.show_.film(e, gone, after, skip)) { if (skip()) for (const id of gone) { const u = this.unit(id); if (u) this.drop(u); } } else for (const id of gone) await this.suffer(id, true, false, skip());
  }
  private endure(u: Sailor, dt: number): void {
    const f = u.fate!;
    f.t = Math.min(1, f.t + dt / (f.sinks ? SINK_S : STORM_S));
    if (f.sinks) u.sunk = f.t; else u.rough = Math.sin(Math.PI * Math.sqrt(f.t));
    if (f.t < 1) return;
    f.sky?.gone();
    delete u.rough; u.fate = null;
    if (f.sinks) this.drop(u);
    f.done();
  }
  /** One frame. True while anything sails. `see`: what is in sight from where the fleets are now. */
  step(dt: number, see: () => void): boolean {
    let any = false, turned = false;
    this.sinceLook += dt;
    if (this.show_.step(dt)) any = true;
    for (const u of [...this.units]) if (u.fate) { any = true; this.endure(u, dt); }
    for (const u of this.units) if (u.sail) {
      any = true;
      const there = this.d.stage.step(u, u.sail.end, u.sail.pace, dt);
      if (this.advance(u)) turned = true;
      if (there) { this.arrive(u); turned = true; this.sinceLook = LOOK_S; }
    }
    if (turned && this.sinceLook >= LOOK_S) { this.sinceLook = 0; see(); }
    return any;
  }
  private advance(u: Sailor): boolean {
    const w = u.sail!, m = u.route!.marks, from = w.k;
    while (w.k + 1 < w.path.length && u.s >= (m[w.k]! + m[w.k + 1]!) / 2 - 1e-6) w.k++;
    if (w.k === from) return false;
    u.fleet = { ...u.fleet, hex: w.path[w.k]! };
    this.posts.set(u.fleet.id, u.fleet.hex);
    return true;
  }
  private arrive(u: Sailor): void { const w = u.sail!; u.s = w.end; this.advance(u); u.sail = null; this.d.stage.rest(u); w.done(); }
  arriveAll(): void { this.show_.finish(); for (const u of [...this.units]) { if (u.sail) this.arrive(u); if (u.fate) this.endure(u, Infinity); } }
  /** His fleets that a winter storm may strike if they stay where they are. */
  inDanger(s: CampaignState): number[] { const { sea } = this.d.api; return this.units.filter(u => u.fleet.mine && !!sea.storm?.(s, u.fleet.id)).map(u => u.fleet.id); }
  /** The state with his fleets where they are on the screen now. */
  posted(s: CampaignState): CampaignState { return s.fleets && this.posts.size ? { ...s, fleets: s.fleets.map(f => { const hex = this.posts.get(f.id); return hex && f.faction === s.player ? { ...f, hex } : f; }) } : s; }
  /** Another faction's fleet comes into sight. */
  reveal(id: number, after: CampaignState): void { const f = lookFleets(this.d.api.sea, after).find(x => x.id === id); if (f && !f.mine) this.place(f); }
  /** Where the events of a battle at sea were, with the card over it. */
  battle(e: CampaignEvent): readonly [number, number] | null { if (!e.sea) return null; const at = this.net.stand(e.sea.hex); this.reports.add(e.sea, at); return at; }
  /** A new order: the battles before it are old. */
  forget(): void { this.show_.finish(); this.reports.clear(); }

  // ---- drawing ----

  setVisible(on: boolean): void { for (const u of this.units) u.fig?.setVisible(on); this.marks.setVisible(on); }
  boxes(): [number, number, number, number][] { return this.marks.boxes; }
  overlay(tags: Map<string, Tag>): void {
    for (const u of this.units) { const [x, z] = this.d.stage.at(u); tags.set(`f${u.fleet.id}`, { ...(u.aside && { off: true as const }), x, y: this.d.i.ctx.groundY(x, z), z, ...(u.fleet.mine && { left: u.fleet.left / MARCH_UNIT }), ...(u.size ? { above: this.d.stage.tall(u) } : { tall: this.d.stage.tall(u) }), ...(this.look?.foe?.id === u.fleet.id && { first: true as const }), selected: u === this.sel }); }
    this.marks.picked = this.port; this.marks.names = this.commands;
    this.marks.update([...this.d.stage.boxes(), ...this.d.panel.boxes]);
    for (const u of this.units) if (u.fate?.sky) { const [x, z] = this.d.stage.at(u); u.fate.sky.put(this.d.i.camera.toScreen(x, this.d.i.ctx.groundY(x, z), z)); }
    this.reports.update(this.show_.busy, () => [...this.d.stage.boxes(), ...this.d.panel.boxes]);
  }
  /** For the card of a hex: who holds the mouth there. */
  rowsOf(hex: string): Row[] { return this.passages.filter(p => p.hex === hex).map(passageRow); }
}

/** The turn of a voyage with the most danger of a storm, or -1 when there is none. */
const worstOf = (storms: readonly number[] | undefined): number => (storms?.some(x => x > 0) ? storms.indexOf(Math.max(...storms)) : -1);
const gateName = (p: PassageView): string => p.name.replace(/^the /, '').replace(/^./, c => c.toUpperCase());
const touchWords = (touch: boolean): string => (touch ? 'press and hold that fleet' : 'hold Shift and click that fleet');

// The campaign on the map (issue #253). The main menu calls openCampaign() with a new or loaded
// campaign. It shows the state, gives the player's orders to the engine in src/campaign/ and never works
// out a rule itself.
//
//   turns.ts    the course of play: orders, saves, into a battle and out again (no 3D, tested)
//   armies.ts   the armies on the map: picking, looking at a way, walking what the engine says was walked
//   hud.ts      the bar with Menu, the news, the card when two armies meet
//   seen.ts     the armies as the player sees them: everything drawn or said goes through here (#280)
//   fleets.ts   the fleets and harbors on the map, for armies.ts (#316)
//   sea.ts      ships as the player sees them, and every word about them (tested)
//   caravans.ts the caravans of the tin road, for armies.ts, and the roads they take (#257)
//   tin-road.ts every word about them, and the way one has walked (tested)
//   film.ts     what is shown after an order, in which order
//   roster.ts   an army's unit cards, its tag, and the words for another faction's army
//   aim.ts      whether an army may attack another or a place, and whether that one would stand
//   fight.ts    the pending battle as the battle view wants it (tested)
//   cities.ts   which cities the map draws anew: grown, building, or with something built (tested)
//   ranks.ts    splitting, joining, garrisons: which of them the panel can offer (tested)
//   sea-meet.ts the card before a battle at sea (tested)
//   outcome.ts  what a battle did to the armies (tested)
//
// The map and the battle are never open together: each is freed before the other opens, so a phone has to
// hold only one. The decoded map files are kept until the campaign closes, so coming back is quick.
//
// The briefing card and the after-battle survey (src/ui/aar/) belong to the sandbox: they ask about a
// build, not about a campaign, so a campaign battle does not open them.
import { createCampaign } from '../../campaign';
import { type CampaignApi, type CampaignEvent, type CampaignHost, type CampaignState, type CampaignView, type CampaignWorld, type ForceView, type HouseOrder, type NewCampaign, type OpenCampaign, type SideId, peopleOf } from '../../shared/campaign';
import type { RegionsFile, FactionCode } from '../../shared/hexmap';
import type { SeaBattleResult } from '../../shared/naval';
import { h } from '../../ui/aar/dom';
import type { BattleView } from '../index';
import { groundWords } from '../land/words';
import { loadMapFiles, openMap, type MapFiles, type MapPlace, type MapView, type Roads } from '../map';
import { joinMapSound } from '../map/sound';
import { closeBattlePage } from '../page';
import type { NewTown } from '../map/settlements/works';
import type { City } from '../map/settlements/grown';
import type { Moment } from '../map/layers/moment';
import { CampaignArmies } from './armies';
import { citiesOf, cityTold, cooled, firstOf, type First } from './cities';
import { newTowns, townTold } from './found';
import { meeting, setupOf } from './fight';
import { CampaignHud } from './hud';
import type { BattleResult } from './outcome';
import { roadsOf, roadTold } from './roads';
import { campsOf } from './siege';
import type { MapCamp } from '../map/settlements/camp';
import { seaMeeting } from './sea-meet';
import { look } from './seen';
import { Turns, waits, type Choice, type PlayerOrder, type Table } from './turns';

/** How far the camera stands off when a campaign opens, km. On a phone near enough that towns and mines are drawn. */
const OPEN_KM = 420, OPEN_KM_SMALL = 370;

/** News that still says something after a battle. Where armies walked, which turn began and who met whom does not. */
const lasts = (e: CampaignEvent): boolean => !['marched', 'spotted', 'slipped', 'turn', 'met', 'battle', 'sailed', 'seaBattle'].includes(e.kind) && !!e.text;

function worldOf(f: MapFiles): CampaignWorld {
  const { movement, settlementsFile: settlements, surveyFiles: { resources, battle: tags, fields } } = f;
  if (!movement || !settlements || !resources) throw new Error('This build of the game has no campaign map.');
  return { grid: f.networkGrid, terrain: f.networkTerrain, regions: f.network.regions, roads: f.network.roads, rivers: f.network.riverHexes, movement, settlements, resources, ...(tags && { tags }), ...(fields && { fields }) };
}
/** The regions file with the owners of the campaign in it, and with what the regions are called in it. */
const heldBy = (f: RegionsFile, owner: Readonly<Record<string, SideId>>, names: ReadonlyMap<string, string>, seats: CampaignState['seats']): RegionsFile => {
  const of = new Set(Object.values(seats ?? {})), split = seats && Object.keys(seats).some(x => peopleOf(x as SideId) !== x); // a divided Aquilar has a seat for each heir, and none of its own
  return { ...f, regions: f.regions.map(({ seat, ...r }) => ({ ...r, ...(owner[r.id] && { faction: peopleOf(owner[r.id]!), by: owner[r.id]! }), ...((of.has(`capital:${r.id}`) || (seat && !(split && r.faction === 'valley'))) && { seat: true as const }), name: names.get(r.id) ?? r.name })) };
};

export const openCampaign: OpenCampaign = async (root, start, host) => {
  const files = await loadMapFiles().catch((e: unknown) => { console.warn(e); throw new Error('The map files could not be loaded. Check the signal and try again.'); });
  const api = createCampaign(worldOf(files)), game = new OpenGame(root, host, files, api, 'turn' in start ? (api.open?.(start) ?? start) : api.newGame(start satisfies NewCampaign));
  try { await game.open(); } catch (e) { game.close(); throw e; }
  return game;
};

class OpenGame implements CampaignView, Table {
  private readonly turns: Turns;
  private map: MapView | null = null;
  private armies: CampaignArmies | null = null;
  private hud: CampaignHud | null = null;
  /** The map's sound (#340). It listens only. */
  private sound: ReturnType<typeof joinMapSound> | null = null;
  /** The battle that is open, on land or at sea (#379). */
  private battle: Pick<BattleView, 'pause' | 'close'> | null = null;
  /** Between the map and a battle, when neither is open. */
  private cover: HTMLElement | null = null;
  private place: MapPlace | null = null;
  /** Who holds each region and town on the map now. While the news of an order is told, a place changes hands when its event is. */
  private regions: CampaignState['regions']; private towns: CampaignState['towns'];
  /** The towns of this campaign as they are on the map: they are in no file (#316). */
  private founded: readonly NewTown[] = [];
  /** The places that are not as their files have them, as they are on the map (#352). */
  private cities: readonly City[] = [];
  private readonly first: First;
  /** The roads that are paved or being paved, as they are on the map (#306). */
  private roads: Roads | null = null;
  /** The camps before walled cities that he sees (#373). */
  private camps: readonly MapCamp[] = [];
  /** What the news of this order has told, and what of it is to be told again after the battle that follows (#352). */
  private told: CampaignEvent[] = []; private unread: readonly CampaignEvent[] = [];
  /** The cities whose change he had not seen when the map was closed for a battle. */
  private late: readonly string[] = [];
  /** How the cities were that the news tells of. */
  private readonly was = new Map<string, City | undefined>();
  private redraw = 0;
  /** His army or fleet in the battle he comes back from, to go on with. */
  private fought: { readonly army: number } | { readonly fleet: number } | null = null;
  private leave: (() => void) | null = null;
  private paused = false;
  private closed = false;
  private readonly end = new AbortController();

  /** Envoys of others who wait for the player's answer (#378). */
  private callers(s: CampaignState): number { return s.relations && this.api.diplomacy ? [...this.api.diplomacy.envoys(s).values()].filter(e => e.waits).length : 0; }

  constructor(private readonly root: HTMLElement, private readonly host: CampaignHost, private readonly files: MapFiles, private readonly api: CampaignApi, s: CampaignState) {
    this.turns = new Turns(api, host, this, s);
    // Whether a campaign has treaties is settled when it begins (#378).
    const d = api.diplomacy;
    if (d && s.relations) this.books = { ...this.books, diplomacy: { relations: () => d.relations(this.state()), envoys: () => d.envoys(this.state()), route: f => d.route(this.state(), f), canOffer: (id, terms) => d.canOffer(this.state(), id, terms) } };
    this.regions = s.regions; this.towns = s.towns;
    const f = files.settlementsFile;
    this.first = firstOf(api, new Map([...Object.entries(f?.capitals ?? {}).map(([id, n]) => [`capital:${id}`, n] as const), ...(f?.towns ?? []).map(t => [`town:${t.id}`, t.size] as const)]));
    root.style.isolation = 'isolate'; // nothing in here may rise over the menu that covers it
    window.addEventListener('keydown', e => this.key(e), { signal: this.end.signal });
  }

  /** Opens the map, and the card at once when the save stands at a battle. */
  async open(): Promise<void> {
    await this.openTheMap();
    void this.turns.start();
    if (this.closed) return;
    this.handle();
  }
  /**
   * `__campaign`, for the QA scripts. The page is public, so what a player can open in the browser's console
   * follows the fog too: the armies he sees and no more. The whole state is there only in the dev server and
   * in a build made with `npx vite build --mode qa`.
   */
  private handle(): void {
    const armies = () => this.armies?.qa ?? null, state = () => this.state(); // no armies on a map while a battle is open
    const seen = () => { const { turn, player, won, lost, battle, seaBattle } = state(); return { turn, player, won, lost, battle: !!battle, seaBattle: !!seaBattle, armies: look(this.api, state()) }; };
    const handle = {
      seen, get armies() { return armies(); }, give: (o: PlayerOrder) => this.turns.give(o),
      get open() { return { map: '__map' in window, battle: '__battle' in window, sea: '__naval' in window }; },
      ...(import.meta.env.MODE !== 'production' && { state, api: this.api }),
    };
    (window as unknown as { __campaign: unknown }).__campaign = handle;
  }

  // ---- what the screens ask ----

  state(): CampaignState { return this.turns.state; }
  canSave(): boolean { return !this.turns.fighting; }
  readonly books: CampaignView['books'] = { realm: () => this.api.realm(this.state()), city: p => this.api.city(this.state(), p), places: () => this.api.places(this.state()), forces: () => this.api.forces?.(this.state()) ?? [], standing: () => this.api.standing?.(this.state()),
    trade: { caravans: () => this.api.trade!.caravans(this.state()), roads: () => this.api.trade!.roads(this.state()), buying: () => this.api.trade!.buying(this.state()), idle: () => this.api.trade!.idle(this.state()), partners: () => this.api.trade!.partners(this.state()), chain: () => this.api.trade!.chain!(this.state()) } };
  keep(o: HouseOrder): true | string { const r = this.turns.keep(o); if (r !== true) this.sound?.refused(); return r; }
  answered(): readonly CampaignEvent[] { return this.turns.told; }
  pause(on: boolean): void { this.paused = on; this.map?.pause(on); this.sound?.quiet(on); this.battle?.pause(on); }
  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.turns.close();
    this.end.abort();
    this.leave?.();
    this.shutMap();
    this.shutBattle();
    delete (window as unknown as { __campaign?: unknown }).__campaign;
    this.root.replaceChildren();
  }

  private key(e: KeyboardEvent): void {
    // In a battle its own keys work, and Escape asks for the menu there (input/keyboard.ts).
    if (this.paused || !this.map || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement | null)?.tagName ?? '')) return;
    const a = this.armies;
    if (e.key === 'Escape') { if (a?.picked && !a.walking) a.back(); else this.host.menu(); }
    else if (a?.walking && (e.key === ' ' || e.key === 'Enter')) a.skip();
    else if (e.key === 'n' || e.key === 'N') a?.next();
    else return;
    e.preventDefault();
  }

  // ---- the map ----

  private async openTheMap(): Promise<void> {
    const s = this.state(), mine = look(this.api, s).find(a => a.mine), own = s.seats?.[s.player], seat = this.files.network.regions.regions.find(r => (own ? own === `capital:${r.id}` : r.seat && r.faction === peopleOf(s.player)));
    this.founded = newTowns(this.api, s);
    const now = this.cities = citiesOf(this.api, s, this.first), late = new Set(this.late);
    // What changed out of his sight before a battle is on the map as it was, and changes when he comes there.
    if (late.size) this.cities = [...now.filter(c => !late.has(c.id)), ...[...late].flatMap(id => this.was.get(id) ?? [])];
    const map = await openMap({
      host: this.root, files: this.files, regions: heldBy(this.files.network.regions, this.regions, this.names(s), s.seats), towns: this.towns, founded: this.founded, cities: this.cities, roads: this.roads = roadsOf(this.api, s), camps: this.camps = campsOf(look(this.api, s)),
      armies: i => {
        const treaties = this.host.treaties && this.books.diplomacy && (() => { if (!this.turns.waiting) { this.hud?.stay(); this.host.treaties!(); } });
        const armies = this.armies = new CampaignArmies(i, this.api, {
          state: () => this.state(),
          march: (army, to) => { void this.turns.give({ kind: 'march', army, to }); },
          halt: army => { void this.turns.give({ kind: 'halt', army }); },
          endTurn: () => { void this.turns.give({ kind: 'endTurn' }); },
          order: o => { void this.turns.give(o); },
          city: place => { if (!this.turns.waiting) { this.hud?.stay(); this.host.city(place); } },
          picks: () => this.hud?.stay(),
          ...(treaties && { treaties }),
          tell: e => { this.hud?.tell(e); this.told.push(e); this.sound?.told(e); if (e.kind === 'taken' && e.place) this.taken(e.place); if (e.kind === 'town') this.showTowns(townTold(this.founded, newTowns(this.api, this.state()), e)); if (e.kind === 'works') { this.was.set(e.place ?? '', this.cities.find(c => c.id === e.place)); this.showCities(cityTold(this.cities, citiesOf(this.api, this.state(), this.first), e, id => this.first.size(id))); } if (e.kind === 'road') this.showRoads(); if (e.kind === 'renamed') { this.map?.setNames(this.names(this.state())); if (e.place) this.map?.hail(e.place, 'renamed'); } },
        });
        this.hud = new CampaignHud({ root: i.root, ...(treaties && { treaties }), ...(this.host.news && { log: () => { if (!this.turns.waiting) { this.hud?.stay(); this.host.news!(); } } }), small: i.small, touch: i.touch, menu: () => this.host.menu(), realm: () => { if (!this.turns.waiting) { this.hud?.stay(); this.host.city(null); } }, ...(this.host.armies && { armies: () => { if (!this.turns.waiting) { this.hud?.stay(); this.host.armies!(); } } }), goTo: e => this.goTo(e) });
        this.hud.setState(s, this.books.realm(), this.callers(s));
        const at = s.battle?.hex ?? s.seaBattle?.hex ?? mine?.hex ?? seat?.hex, [x, z] = at ? armies.ground.net.centre(at) : [0, 0];
        this.place ??= { x, z, dist: i.small ? OPEN_KM_SMALL : OPEN_KM };
        return armies;
      },
      view: () => this.place!,
    });
    if (this.closed) { map.close(); return; }
    this.map = map;
    this.late = [];
    if (late.size) this.showCities(now);
    this.sound = joinMapSound(this.files, map.camera, { root: this.root, state: () => this.state(), places: () => this.api.places(this.state()).values(), armies: this.armies! });
    this.cover?.remove(); this.cover = null;
    if (this.paused) { map.pause(true); this.sound.quiet(true); }
  }
  /** A press on a line of the news. What is told of a city is shown from near, and happens once more there. */
  private goTo(e: CampaignEvent & { readonly hex: string }): void {
    const id = e.place ?? (e.kind === 'town' ? this.founded.find(t => t.hex === e.hex) : undefined), place = typeof id === 'object' ? `town:${id.id}` : id;
    const road = roadTold(this.api, this.state(), e, this.files.network.roads.roads);
    if (road && this.map) this.map.visitRoad(road, true);
    else if (place && this.map && (e.kind === 'renamed' || e.kind === 'works' || e.kind === 'town' || e.kind === 'taken')) this.map.visit(place, e.hex, this.momentOf(e, place)); else if (e.kind === 'camp') this.map?.visit('', e.hex); else this.pan(e.hex);
  }
  private momentOf(e: CampaignEvent, place: string): Moment | undefined {
    if (e.kind === 'renamed') return 'renamed';
    if (e.kind === 'town') return e.town === 'stands' ? 'founded' : e.town === 'lost' ? 'lost' : undefined;
    if (e.works === 'grown' || e.works === 'lost') return e.works;
    if (e.works !== 'stands') return undefined;
    // The news does not say which building it is, but the city was at work on it.
    const now = this.api.city(this.state(), place), was = this.was.get(place)?.work?.building;
    return was ?? now?.buildings?.find(b => b.level && e.text.toLowerCase().includes(b.building))?.building;
  }
  private pan(hex: string): void { const c = this.map?.camera, at = this.armies?.ground.net.centre(hex); if (c && at) c.panBy(at[0] - c.tx, at[1] - c.tz); }
  /** Any hex, near enough to see what lies there: a mine, or a gap in the supply chain (#359). */
  showHex(hex: string, back?: () => void): void { this.armies?.select(null); this.map?.visit('', hex); this.map?.pin(hex); if (back) this.hud?.offerBack(back); }
  showForce(f: Pick<ForceView, 'kind' | 'id' | 'hex'>): void { this.armies?.showForce(f); }
  private showTowns(list: readonly NewTown[]): void {
    const now = [...list].sort((a, b) => (a.id < b.id ? -1 : 1));
    if (JSON.stringify(now) === JSON.stringify(this.founded)) return;
    this.founded = now;
    const { towns } = this.state();
    // A town that stands now has its holder from here on, so that it is not taken for one that has changed hands.
    this.towns = { ...this.towns, ...Object.fromEntries(now.flatMap(t => (this.towns[t.id] === undefined && towns[t.id] !== undefined && t.turns === undefined ? [[t.id, t.by]] : []))) };
    this.map?.setFounded(now);
  }
  private showCities(list: readonly City[]): void {
    const now = [...list].sort((a, b) => (a.id < b.id ? -1 : 1));
    if (JSON.stringify(now) === JSON.stringify(this.cities)) return;
    this.cities = now;
    this.map?.setCities(now);
  }
  /** What every region and its capital are called now. */
  private names(s: CampaignState): ReadonlyMap<string, string> { return new Map([...this.api.places(s).values()].flatMap(p => (p.kind === 'capital' ? [[p.region, p.name] as const] : []))); }
  private showCamps(): void {
    const now = campsOf(look(this.api, this.state()));
    if (JSON.stringify(now) === JSON.stringify(this.camps)) return;
    this.camps = now;
    this.map?.setCamps(now);
  }
  private showRoads(): void {
    const now = roadsOf(this.api, this.state());
    if (JSON.stringify(now) === JSON.stringify(this.roads)) return;
    this.roads = now;
    this.map?.setRoads(now);
  }
  /** A place has a new holder. A capital brings its region and the towns that fall with it. Several of them in one order are drawn together. */
  private taken(id: string): void {
    const s = this.state(), key = id.slice(id.indexOf(':') + 1), pick = (keys: readonly string[]) => Object.fromEntries(keys.flatMap(k => { const f = s.towns[k]; return f ? [[k, f]] : []; }));
    if (id.startsWith('capital:')) { this.regions = { ...this.regions, [key]: s.regions[key]! }; this.towns = { ...this.towns, ...pick([...this.files.settlementsFile!.towns.filter(t => t.region === key).map(t => t.id), ...this.founded.filter(t => t.region === key && t.turns === undefined).map(t => t.id)]) }; }
    else this.towns = { ...this.towns, ...pick([key]) };
    clearTimeout(this.redraw);
    this.redraw = window.setTimeout(() => this.drawHolders());
  }
  private drawHolders(): void { clearTimeout(this.redraw); this.redraw = 0; this.map?.setHolders(heldBy(this.files.network.regions, this.regions, this.names(this.state()), this.state().seats), this.towns); this.showTowns(this.founded.map(t => { const now = t.turns === undefined ? this.towns[t.id] : undefined, by = now; return by && by !== t.by ? { ...t, by } : t; })); }
  private shutMap(): void {
    clearTimeout(this.redraw); this.redraw = 0;
    const c = this.map?.camera;
    if (c) this.place = { x: c.tx, z: c.tz, dist: c.dist };
    this.late = (this.map?.unseen() ?? []).filter(id => this.was.has(id));
    this.sound?.close(); this.sound = null;
    this.hud?.close(); this.hud = null;
    this.map?.close(); this.map = null;
    this.armies = null;
  }
  private shutBattle(): void { this.battle?.close(); this.battle = null; closeBattlePage(); }
  private wait(text: string): void { this.cover?.remove(); this.cover = h('div', { class: 'wait', role: 'status', style: 'z-index:5' }, h('p', { text })); this.root.append(this.cover); }

  // ---- the course of play ----

  async show(events: readonly CampaignEvent[], after: CampaignState): Promise<void> {
    if (!this.armies || !this.hud) return;
    this.hud.stay();
    this.hud.clear();
    this.hud.recall(this.unread);
    this.told = []; if (!this.unread.length) this.was.clear();
    this.showTowns(this.founded.filter(t => !t.burnt)); // the smoke of the last order has blown away
    this.showCities(cooled(this.cities));
    this.hud.setState(after, this.api.realm(after), this.callers(after));
    this.sound?.ordered(events, after);
    await this.armies.play(events, after);
    // The card of a battle comes next and lies over the news, so what was told is told again after it.
    // Nor has he had time for the report of a battle at sea, which lies over the water and is in no line.
    this.unread = waits(after) ? [...this.unread, ...this.told.filter(lasts), ...events.filter(e => e.sea?.sides.some(x => x.faction === after.player))] : [];
    if (this.closed || !this.map) return;
    const same = (a: Readonly<Record<string, SideId>>, b: Readonly<Record<string, SideId>>): boolean => a === b || Object.keys(b).every(k => a[k] === b[k]);
    const late = this.redraw !== 0 || !same(this.regions, after.regions) || !same(this.towns, after.towns);
    this.regions = after.regions; this.towns = after.towns;
    if (late) this.drawHolders();
    // The turns that are left, and whatever no news told of. What burns goes on burning until the next order.
    this.showTowns([...newTowns(this.api, after), ...this.founded.filter(t => t.burnt)]);
    const fires = new Map(this.cities.flatMap(c => (c.burnt ? [[c.id, c] as const] : []))), left = citiesOf(this.api, after, this.first);
    this.showCities([...left.map(c => { const f = fires.get(c.id); return f ? { ...c, burnt: f.burnt! } : c; }), ...[...fires.values()].filter(f => !left.some(c => c.id === f.id))]);
    this.showRoads(); this.showCamps();
    this.map.setNames(this.names(after));
    // One click to go on after a battle: to chase whom he has beaten, or to march on.
    const go = this.fought;
    this.fought = null;
    if (go && !waits(after) && !this.armies.picked) { if ('army' in go) this.armies.qa.select(go.army); else this.armies.qa.fleet(go.fleet); }
  }
  refuse(reason: string): void { this.hud?.refuse(reason); this.sound?.refused(); }
  ready(): void { /* The map shows the state already. */ }

  async meet(s: CampaignState): Promise<Choice> {
    if (s.seaBattle) return this.meetAtSea(s);
    const m = meeting(this.api, s);
    if (!this.hud || !this.armies || !s.battle || !m) throw new Error('there is no battle to show, or no map to show it on');
    this.armies.select(null);
    this.pan(s.battle.hex);
    this.map?.cover(true);
    const choice = await this.hud.meet(m, this.ground(s), this.api.settling?.(s) ?? null, s.battle.place === undefined ? groundWords(this.api.battleSite?.(s) ?? null) : null, s.battle.siege, this.api.withdrawing?.(s) ?? null);
    this.map?.cover(false);
    const his = this.his(s);
    this.fought = his === null ? null : { army: his };
    return choice;
  }

  private async meetAtSea(s: CampaignState): Promise<Choice> {
    const { sea } = this.api, m = sea && seaMeeting(sea, s);
    if (!this.hud || !this.armies || !s.seaBattle || !m) throw new Error('there is no battle at sea to show, or no map to show it on');
    this.armies.select(null);
    this.pan(s.seaBattle.hex);
    this.map?.cover(true);
    const choice = await this.hud.meetAtSea(m, sea.settling?.(s) ?? null), his = m.sides[m.me].fleets[0]!.id;
    this.map?.cover(false);
    this.fought = { fleet: his };
    return choice;
  }

  /** What the ground of the pending battle is called. A town that was founded in this campaign is on no map, so the engine names it. */
  private ground(s: CampaignState): string { const { place, hex } = s.battle!; return (place && this.api.places(s).get(place)?.name) ?? this.armies!.ground.words.place(hex); }
  /** His army in the pending battle, or null when only a garrison of his fights. */
  private his(s: CampaignState): number | null { return [s.battle!.attacker, s.battle!.defender].find(id => s.armies.some(a => a.id === id && a.faction === s.player)) ?? null; }

  async fight(s: CampaignState): Promise<BattleResult | null> {
    const place = this.ground(s);
    return this.play<BattleResult>('Taking the field', async on => {
      const { startBattleView } = await import('../index');
      return this.closed ? null : startBattleView(setupOf(this.api, s, place, on));
    });
  }
  async fightAtSea(s: CampaignState): Promise<SeaBattleResult | null> {
    return this.play<SeaBattleResult>('Clearing the decks', async on => {
      const setup = this.api.sea?.battle?.(s);
      if (!setup) throw new Error('there is no battle at sea to fight');
      const { startSeaBattle } = await import('../naval/campaign');
      return this.closed ? null : startSeaBattle(setup, on);
    });
  }
  /** Out of the map, into a battle and back. Comes back with what it came to, or null when he left before that. */
  private async play<R>(words: string, start: (on: { menu(): void; decided(r: R): void; leave(): void }) => Promise<Pick<BattleView, 'pause' | 'close'> | null>): Promise<R | null> {
    this.shutMap();
    this.wait(words);
    try {
      let result: R | null = null;
      await new Promise<void>((leave, fail) => {
        this.leave = leave; // the campaign may be closed meanwhile
        start({ menu: () => this.host.menu(), decided: r => { result = r; }, leave }).then(view => { if (this.closed) { view?.close(); return; } this.battle = view; if (this.paused) view?.pause(true); }, fail);
      });
      return this.closed ? null : result;
    } finally {
      this.leave = null;
      this.shutBattle();
      if (!this.closed) { this.wait('Back to the map'); await this.openTheMap(); }
    }
  }
}

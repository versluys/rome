// The panels over the map (#306): which one is open, and what happens after an order. An order goes to the engine
// at once, and the page is drawn anew in place from what the engine says then.
import type { Building, CampaignUnit, CampaignView, ForceView, HouseOrder, PlaceId } from '../shared/campaign';
import { armiesPage } from './armies';
import { cityPage } from './city';
import type { Question } from './dialog';
import { holding, holdings, many, num } from './household';
import type { Page } from './page';
import { realmPage } from './realm';
import { tradeOf } from './trade';

export interface HouseUi {
  view(): CampaignView | null;
  /** A new page, from its top. `key`: the button the keyboard is on. `there`: scroll to it, on a page he comes back to. */
  show(p: Page, key?: string, there?: boolean): void;
  /** The same page drawn anew: scroll position and keyboard stay. `see`: what has to be in sight then. */
  again(p: Page, see?: string): void;
  /** Close the panels: the map is in front again. */
  leave(): void;
  ask(q: Question<'yes'>): Promise<'yes' | null>;
}

/** A way that leads to a part of a page, and not to its top. */
const WAYS: ReadonlySet<string> = new Set(['building', 'growth', 'tax']);

export class House {
  private at: PlaceId | null = null;
  private wrong = '';
  /** Units inside the open city that he picked. */
  private picked: ReadonlySet<number> = new Set();
  /** The building he looks at in the open city. */
  private building: Building | null = null;
  /** The window with his armies (#341): showing, or behind the city he opened from it. Null when he came from the map. */
  private war: { showing: boolean; from?: string } | null = null;
  /** What is unfolded in that window, and the empty town he picked. Kept while he looks at a city. */
  private unfolded: ReadonlySet<string> = new Set();
  private empty: PlaceId | null = null;
  constructor(private readonly ui: HouseUi) {}

  open(place: PlaceId | null, key?: string): void { this.war = null; this.go(place, key); }

  /** The window with all his armies. */
  armies(): void {
    this.unfolded = new Set();
    this.empty = null;
    this.toArmies();
  }
  private toArmies(back?: string): void {
    const view = this.ui.view();
    if (!view) return;
    this.war = { showing: true };
    this.wrong = '';
    this.ui.show(this.page(view), back, back !== undefined);
  }
  /** Where the way back leads: to the window with his armies when he came from there, else to the map. */
  back(): void {
    if (this.war && !this.war.showing) this.toArmies(this.war.from); else { this.war = null; this.ui.leave(); }
  }

  private go(place: PlaceId | null, key?: string): void {
    const view = this.ui.view();
    if (!view) return;
    this.at = place;
    this.wrong = '';
    this.picked = new Set();
    this.building = null;
    this.ui.show(this.page(view), key, key !== undefined && WAYS.has(key));
  }

  private order(o: HouseOrder, see?: string): void {
    const view = this.ui.view();
    if (!view) return;
    const done = view.keep(o);
    this.wrong = done === true ? '' : done;
    this.ui.again(this.page(view), see);
  }

  private pick(units: readonly number[]): void {
    const view = this.ui.view();
    this.picked = new Set(units);
    if (view) this.ui.again(this.page(view));
  }
  private look(b: Building, jump = false): void {
    const view = this.ui.view();
    this.building = b;
    if (view) if (jump) this.ui.show(this.page(view), `building:${b}`, true); else this.ui.again(this.page(view), `building:${b}`);
  }
  /** Down to how it grows, on the page that is open. */
  private toGrowth(): void { const view = this.ui.view(); if (view) this.ui.show(this.page(view), 'growth', true); }
  /** What goes up then stands on top, so the one he looked at folds away. */
  private erect(building: Building): void {
    if (this.at === null) return;
    this.building = null;
    this.order({ kind: 'erect', place: this.at, building }, 'building');
  }
  /** It grows where a building would go up, so that comes into sight. */
  private grow(): void { if (this.at !== null) { this.building = null; this.order({ kind: 'grow', place: this.at }, 'building'); } }
  /** The map picks the new army by itself when it hears of it. */
  private sendOut(): void {
    const view = this.ui.view(), place = this.at;
    if (!view || place === null) return;
    const done = view.keep({ kind: 'muster', place, units: [...this.picked] });
    if (done === true) { this.picked = new Set(); this.war = null; this.ui.leave(); return; }
    this.wrong = done;
    this.ui.again(this.page(view));
  }

  private page(view: CampaignView): Page {
    if (this.war?.showing) return this.armiesPage(view);
    const p = this.housePage(view);
    return this.war ? { ...p, backLabel: 'Back to armies' } : p;
  }

  private armiesPage(view: CampaignView): Page {
    const s = view.state(), forces = view.books.forces?.(), draw = () => { const v = this.ui.view(); if (v) this.ui.again(this.page(v)); };
    return armiesPage({
      player: s.player, places: view.books.places(), open: this.unfolded, empty: this.empty, ...(forces && { forces }), ...(view.showForce && { show: (f: ForceView) => this.toForce(f) }),
      fold: key => { const open = new Set(this.unfolded); if (!open.delete(key)) open.add(key); this.unfolded = open; draw(); },
      pickEmpty: place => { this.empty = this.empty === place ? null : place; draw(); },
      city: (place, key) => { this.war = { showing: false, from: key }; this.go(place); },
    });
  }
  /** The window closes first, so that the map draws again before it moves. */
  private toForce(f: ForceView): void {
    this.war = null;
    this.ui.leave();
    this.ui.view()?.showForce?.({ kind: f.kind, hex: f.hex, ...(f.id !== undefined && { id: f.id }) });
  }

  private housePage(view: CampaignView): Page {
    const { player } = view.state(), trade = tradeOf(view), all = holdings(view, player), here = this.at === null ? undefined : all.find(x => x.at.id === this.at), order = (o: HouseOrder) => this.order(o);
    const realm = view.books.realm(), go = (place: PlaceId | null, key?: string) => this.go(place, key);
    if (!here) { this.at = null; return realmPage({ player, realm, all, places: view.books.places(), ...(trade && { trade }), wrong: this.wrong, order, go, ...(view.books.forces && { armies: () => this.armies() }) }); }
    return cityPage({ here, all, realm, ...(trade && { trade }), wrong: this.wrong, order, go, picked: this.picked, pick: us => this.pick(us), sendOut: () => this.sendOut(), dismiss: u => void this.dismiss(u), cancel: (id, name) => void this.cancel(id, name),
      building: this.building, look: (b, jump) => this.look(b, jump), erect: b => this.erect(b), grow: () => this.grow(), toGrowth: () => this.toGrowth(), abandon: () => void this.abandon() });
  }

  private async dismiss(u: CampaignUnit): Promise<void> {
    if (await this.ui.ask({ title: `Send the ${u.name} home?`, body: [`${many(u.men, 'man leaves', 'men leave')} for good. The coin they cost does not come back.`], buttons: [{ value: 'yes', label: 'Send home', look: 'danger' }] }) === 'yes') this.order({ kind: 'disband', units: [u.id] });
  }
  /** Begun this turn, it costs nothing to change his mind. Later it costs the coin, so it is asked. */
  private async cancel(id: number, name: string): Promise<void> {
    const view = this.ui.view(), place = view && this.at !== null ? view.books.places().get(this.at) : undefined, c = place && holding(view!, place)?.city, t = c?.training.find(x => x.id === id);
    if (!c || !t) return;
    const offer = c.offers.find(o => o.t === t.t), fresh = offer?.turns === t.turnsLeft;
    if (fresh || await this.ui.ask({ title: `Stop training the ${name}?`, body: [`The men come back. The coin ${offer?.bronze ? 'and the bronze do' : 'does'} not.`], buttons: [{ value: 'yes', label: 'Stop training', look: 'danger' }] }) === 'yes') this.order({ kind: 'cancel', training: id });
  }
  /** The same for a building and for growing: begun this turn, its coin comes back. */
  private async abandon(): Promise<void> {
    const view = this.ui.view(), place = this.at, c = view && place !== null ? view.books.city(place) : null, w = c?.work, next = c?.buildings?.find(b => b.building === w?.building)?.next;
    const { now, next: size } = c?.growth ?? {};
    if (place !== null && now && size && (size.turns === now.turnsLeft || await this.ui.ask({ title: `Stop the growth of ${view!.books.places().get(place)?.name}?`, body: [`The ${num(size.coin)} coin you paid does not come back.`], buttons: [{ value: 'yes', label: 'Stop growing', look: 'danger' }] }) === 'yes')) this.order({ kind: 'abandon', place });
    if (place === null || !w) return;
    if (next?.turns === w.turnsLeft || await this.ui.ask({ title: `Stop building the ${w.building}?`, body: [`The ${next ? `${num(next.coin)} ` : ''}coin you paid does not come back.`], buttons: [{ value: 'yes', label: 'Stop building', look: 'danger' }] }) === 'yes') this.order({ kind: 'abandon', place });
  }
}

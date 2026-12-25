// The panels over the map (#306): which one is open, and what happens after an order. An order goes to the engine
// at once, and the page is drawn anew in place from what the engine says then.
import type { CampaignUnit, CampaignView, HouseOrder, PlaceId } from '../shared/campaign';
import { cityPage } from './city';
import type { Question } from './dialog';
import { holding, holdings, many } from './household';
import type { Page } from './page';
import { realmPage } from './realm';
import { tradeOf } from './trade';

export interface HouseUi {
  view(): CampaignView | null;
  /** A new page, from its top. `key`: the button the keyboard is on. */
  show(p: Page, key?: string): void;
  /** The same page drawn anew: scroll position and keyboard stay. */
  again(p: Page): void;
  /** Close the panels: the map is in front again. */
  leave(): void;
  ask(q: Question<'yes'>): Promise<'yes' | null>;
}

export class House {
  private at: PlaceId | null = null;
  private wrong = '';
  /** Units inside the open city that he picked. */
  private picked: ReadonlySet<number> = new Set();
  constructor(private readonly ui: HouseUi) {}

  open(place: PlaceId | null, key?: string): void {
    const view = this.ui.view();
    if (!view) return;
    this.at = place;
    this.wrong = '';
    this.picked = new Set();
    this.ui.show(this.page(view), key);
  }

  private order(o: HouseOrder): void {
    const view = this.ui.view();
    if (!view) return;
    const done = view.keep(o);
    this.wrong = done === true ? '' : done;
    this.ui.again(this.page(view));
  }

  private pick(units: readonly number[]): void {
    const view = this.ui.view();
    this.picked = new Set(units);
    if (view) this.ui.again(this.page(view));
  }
  /** The map picks the new army by itself when it hears of it. */
  private sendOut(): void {
    const view = this.ui.view(), place = this.at;
    if (!view || place === null) return;
    const done = view.keep({ kind: 'muster', place, units: [...this.picked] });
    if (done === true) { this.picked = new Set(); this.ui.leave(); return; }
    this.wrong = done;
    this.ui.again(this.page(view));
  }

  private page(view: CampaignView): Page {
    const { player } = view.state(), trade = tradeOf(view), all = holdings(view, player), here = this.at === null ? undefined : all.find(x => x.at.id === this.at), order = (o: HouseOrder) => this.order(o);
    const realm = view.books.realm(), go = (place: PlaceId | null, key?: string) => this.open(place, key);
    if (!here) { this.at = null; return realmPage({ player, realm, all, places: view.books.places(), ...(trade && { trade }), wrong: this.wrong, order, go }); }
    return cityPage({ here, all, realm, ...(trade && { trade }), wrong: this.wrong, order, go, picked: this.picked, pick: us => this.pick(us), sendOut: () => this.sendOut(), dismiss: u => void this.dismiss(u), cancel: (id, name) => void this.cancel(id, name) });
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
}

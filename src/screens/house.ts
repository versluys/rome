// The panels over the map (#306): which one is open, and what happens after an order. An order goes to the engine
// at once, and the page is drawn anew in place from what the engine says then.
import { h } from '../ui/aar/dom';
import type { Kit } from '../shared/battle';
import { BUILDINGS, FACTION_NAMES, type Building, type CampaignEvent, type CampaignUnit, type CampaignView, type ForceView, type HouseOrder, type PlaceId, type RelationView, type RoadView, type SideId, sidesOf } from '../shared/campaign';
import { armiesPage } from './armies';
import { arsenalPage, type Step } from './arsenal';
import { chroniclePage, LINES, type About } from './chronicle';
import { cityPage } from './city';
import { eliteOf, nearest } from './elites';
import type { Question } from './dialog';
import { holding, holdings, many, num } from './household';
import type { Page } from './page';
import { FACES } from './heir-pictures';
import { realmPage } from './realm';
import { kitOf, listed, type Piece } from './smiths';
import { tradeOf } from './trade';
import { EMPTY, treatiesPage, type Draft } from './treaties';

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

/** What does not come back when a training is stopped late: "The coin, the bronze and the arms do not." */
function lost(bronze: boolean, kit: Kit | undefined): string {
  const all = ['coin', ...(bronze ? ['the bronze'] : []), ...(kit?.arms ? ['the arms'] : []), ...(kit?.armor ? ['the armor'] : [])];
  return `The ${listed(all)} ${all.length > 1 ? 'do' : 'does'} not.`;
}
/** A way that leads to a part of a page, and not to its top. */
const WAYS: ReadonlySet<string> = new Set(['building', 'growth', 'tax', 'arming', 'trade', 'elite', 'men', 'training', 'generals', 'roads']);
/** A window of its own beside the pages of the cities and the realm: all his armies (#341), the supply chain (#359), the other factions (#378), or the news (#382). */
type Window = 'armies' | 'arsenal' | 'treaties' | 'news';
/** A page he came from. `key`: the button that led on, where the keyboard goes when he is back. */
interface Behind { readonly win: Window | null; readonly at: PlaceId | null; readonly key?: string }

export class House {
  private at: PlaceId | null = null;
  private wrong = '';
  /** Units inside the open city that he picked. */
  private picked: ReadonlySet<number> = new Set();
  /** The building he looks at in the open city. */
  private building: Building | null = null;
  /** The window that is showing. Null: the page of a city or of the realm. */
  private win: Window | null = null;
  /** The pages behind this one, the last one next. None: the map is. */
  private behind: Behind[] = [];
  /** What the men he trains get besides. It stays while he goes from city to city. */
  private kit: Kit = {};
  /** All who can be armed in the open city are listed. */
  private allArmed = false;
  /** The piece a gap sent him here for, and what the last tap on arms or armor did. */
  private armFirst: Piece | null = null;
  private armed = '';
  /** Where the last order was given, when its refusal belongs there. */
  private wrongAt: 'elite' | 'sendout' | null = null;
  /** Whether he wants to see all of the elite's card. Null until he says so. */
  private eliteOpen: boolean | null = null;
  /** What he looks at in the supply chain. */
  private step: Step | null = null;
  /** What they answered to the offer he made just now. */
  private answer: CampaignEvent | null = null;
  /** What he picked to read of the news. */
  private reading: { readonly about: About | null; readonly by: SideId | null; readonly shown: number } = { about: null, by: null, shown: LINES };
  /** The offers he is putting together. */
  private drafts = new Map<SideId, Draft>();
  /** Whose earlier letters are unfolded (#420). */
  private earlier: ReadonlySet<SideId> = new Set();
  /** What is unfolded in that window, and the empty town he picked. Kept while he looks at a city. */
  private unfolded: ReadonlySet<string> = new Set();
  private empty: PlaceId | null = null;
  constructor(private readonly ui: HouseUi) {}

  open(place: PlaceId | null, key?: string): void { this.clear(); this.go(place, key); }
  private clear(): void { this.win = null; this.behind = []; }

  /** The window with all his armies. */
  armies(): void {
    this.unfolded = new Set();
    this.empty = null;
    this.clear();
    this.toWindow('armies');
  }
  /** The same window over the page he is on, at his generals. */
  private toGenerals(from: string): void { this.behind.push({ win: this.win, at: this.at, key: from }); this.toWindow('armies', 'generals'); }
  /** The window with the whole supply chain (#359), over the page he is on. `key`: the button that led here. When it lies behind this page already, he goes back to it. */
  arsenal(key?: string): void {
    const at = this.behind.findIndex(b => b.win === 'arsenal');
    if (at >= 0) this.behind.length = at; else { this.step = null; if (this.win !== 'arsenal') this.behind.push({ win: this.win, at: this.at, ...(key !== undefined && { key }) }); }
    this.toWindow('arsenal');
  }
  /** The window with the other factions (#378). */
  treaties(): void { this.answer = null; this.drafts.clear(); this.earlier = new Set(); this.clear(); this.toWindow('treaties'); }
  /** The news of the whole campaign (#382), from the newest. */
  news(): void { this.reading = { about: null, by: null, shown: LINES }; this.clear(); this.toWindow('news'); }
  private toWindow(win: Window, back?: string): void {
    const view = this.ui.view();
    if (!view) return;
    this.win = win;
    this.wrong = '';
    this.ui.show(this.page(view), back, back !== undefined);
  }
  /** Where the way back leads: to the page he came from, else to the map. */
  back(): void {
    const to = this.behind.pop();
    if (!to) { this.clear(); this.ui.leave(); return; }
    this.win = to.win;
    if (to.win) this.toWindow(to.win, to.key); else this.go(to.at, to.key, true);
  }
  /** From a window to the page of a city or of the realm. */
  private into(place: PlaceId | null, from: string, key?: string): void { this.behind.push({ win: this.win, at: this.at, key: from }); this.win = null; this.go(place, key); }

  private go(place: PlaceId | null, key?: string, back = false): void {
    const view = this.ui.view();
    if (!view) return;
    this.at = place;
    this.wrong = '';
    this.wrongAt = null;
    this.picked = new Set();
    // From the arsenal straight to the foundry or forge there.
    this.building = BUILDINGS.find(b => key === `building:${b}`) ?? null;
    this.allArmed = false;
    this.armed = '';
    // From a gap to the very unit it names: the engine arms that one first.
    const piece = key === 'arming:arms' ? 'arms' : key === 'arming:armor' ? 'armor' : null, first = piece && place !== null ? view.books.city(place)?.equipAll?.[piece]?.units[0] : undefined;
    this.armFirst = piece;
    this.ui.show(this.page(view), first === undefined ? key : `${key}:${first}`, key !== undefined && (back || piece !== null || this.building !== null || WAYS.has(key)));
  }

  private order(o: HouseOrder, see?: string, from: 'elite' | null = null): void {
    const view = this.ui.view();
    if (!view) return;
    const done = view.keep(o);
    this.wrong = done === true ? '' : done;
    this.wrongAt = from;
    this.answer = (o.kind === 'offer' || o.kind === 'answer') && done === true ? view.answered?.().find(e => e.treaty === 'yes' || e.treaty === 'no') ?? null : null;
    if (this.answer?.treaty === 'yes' && this.answer.faction) this.drafts.delete(this.answer.faction);
    this.ui.again(this.page(view), see);
  }

  /** Everybody of his who stands at a place: the garrison, and his armies there. */
  private present(view: CampaignView, place: PlaceId): readonly CampaignUnit[] {
    const at = view.books.places().get(place), s = view.state();
    return [...(at?.garrison?.units ?? []), ...s.armies.filter(a => a.faction === s.player && a.hex === at?.hex).flatMap(a => a.units)];
  }
  /** Arms or armor for units that stand there. For all of them together the engine says whom it reaches. */
  private equip(units: readonly number[], piece: Piece): void {
    const view = this.ui.view(), place = this.at;
    if (!view || place === null) return;
    const { equip } = view.books.city(place) ?? {}, who = this.present(view, place), need = units.reduce((n, id) => n + (equip?.[id]?.find(k => k.piece === piece)?.need ?? 0), 0), names = units.flatMap(id => who.find(u => u.id === id)?.name ?? []);
    const done = view.keep({ kind: 'equip', place, units, kit: kitOf([piece]) });
    this.wrong = done === true ? '' : done;
    this.wrongAt = null;
    this.armed = done === true ? `${num(need)} ${piece} went to ${names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${num(names.length - 2)} more` : listed(names)}.` : '';
    this.ui.again(this.page(view));
  }
  private draw(see?: string): void { const view = this.ui.view(); if (view) this.ui.again(this.page(view), see); }

  private pick(units: readonly number[]): void {
    const view = this.ui.view();
    this.picked = new Set(units);
    if (this.wrongAt === 'sendout') this.wrong = '';
    if (view) this.ui.again(this.page(view));
  }
  private look(b: Building, jump = false): void {
    const view = this.ui.view();
    this.building = b;
    if (view) if (jump) this.ui.show(this.page(view), `building:${b}`, true); else this.ui.again(this.page(view), `building:${b}`);
  }
  /** Down to how it grows, on the page that is open. */
  private toGrowth(): void { this.jump('growth'); }
  /** Down to a part of the page that is open. */
  private jump(key: string): void { const view = this.ui.view(); if (view) this.ui.show(this.page(view), key, true); }
  /** What goes up then stands on top, so the one he looked at folds away. */
  private erect(building: Building): void {
    if (this.at === null) return;
    this.building = null;
    this.order({ kind: 'erect', place: this.at, building }, 'building');
  }
  /** It grows where a building would go up, so that comes into sight. */
  private grow(): void { if (this.at !== null) { this.building = null; this.order({ kind: 'grow', place: this.at }, 'building'); } }
  /** The turn in which he had each road begun, as far as this window has seen it. Then its coin comes back. */
  private readonly begun = new Map<string, number>();
  private pave(road: string): void {
    this.order({ kind: 'pave', road }, `roads:${road}`);
    if (!this.wrong) this.begun.set(road, this.ui.view()!.state().turn);
  }
  /** The engine does not say when a road was begun. One he began this turn costs nothing to give up, and after any other he is asked. */
  private async unpave(r: RoadView): Promise<void> {
    if (this.begun.get(r.id) === this.ui.view()?.state().turn || await this.ui.ask({ title: `Stop paving the road to ${r.to}?`, body: ['The coin you paid does not come back, unless the work began this turn.'], buttons: [{ value: 'yes', label: 'Stop paving', look: 'danger' }] }) === 'yes') this.order({ kind: 'pave', road: r.id, stop: true }, `roads:${r.id}`);
  }
  private trainElite(t: string): void { if (this.at !== null) this.order({ kind: 'recruit', place: this.at, t }, undefined, 'elite'); }
  /** The map picks the new army by itself when it hears of it. */
  private sendOut(units: readonly number[] = [...this.picked]): void {
    const view = this.ui.view(), place = this.at;
    if (!view || place === null) return;
    const done = view.keep({ kind: 'muster', place, units });
    if (done === true) { this.picked = new Set(); this.clear(); this.ui.leave(); return; }
    this.wrong = done;
    this.wrongAt = 'sendout';
    this.ui.again(this.page(view));
  }

  private page(view: CampaignView): Page {
    const p = this.win === 'armies' ? this.armiesPage(view) : this.win === 'arsenal' ? this.arsenalPage(view) : this.win === 'treaties' ? this.treatiesPage(view) : this.win === 'news' ? this.newsPage(view) : this.housePage(view), to = this.behind[this.behind.length - 1];
    if (!to) return p;
    return { ...p, backLabel: `Back to ${to.win ?? (to.at !== null && view.books.places().get(to.at)?.name || FACTION_NAMES[view.state().player])}` };
  }

  private newsPage(view: CampaignView): Page {
    return chroniclePage({
      ...this.reading, log: view.state().log ?? [], sides: sidesOf(view.state()), pick: (about, by) => { this.reading = { about, by, shown: LINES }; this.draw(); }, more: () => { this.reading = { ...this.reading, shown: this.reading.shown + LINES }; this.draw(); },
      ...(view.showHex && { show: (hex: string) => { this.clear(); this.ui.leave(); view.showHex!(hex); } }),
    });
  }
  private treatiesPage(view: CampaignView): Page {
    const book = view.books.diplomacy;
    if (!book) return this.housePage(view);
    return treatiesPage({
      player: view.state().player, book, places: view.books.places(), answer: this.answer, wrong: this.wrong, order: o => this.order(o),
      draft: f => this.drafts.get(f) ?? EMPTY, change: (f, d, see) => { this.drafts.set(f, d); this.draw(see); }, war: r => void this.war(r), face: who => h('img', { src: FACES[who], alt: '' }),
      earlier: this.earlier, fold: f => { const open = new Set(this.earlier); if (!open.delete(f)) open.add(f); this.earlier = open; this.draw(); },
      ...(view.showHex && { show: (hex: string) => { this.clear(); this.ui.leave(); view.showHex!(hex); } }),
    });
  }
  /** Selling metal, or no longer. Against a promise he gave by treaty only after a question. */
  private sell(o: Extract<HouseOrder, { kind: 'trade' }>): void {
    const word = this.ui.view()?.books.trade?.partners().find(p => p.faction === o.to)?.word;
    if (!word) return this.order(o);
    const body = [word, 'That treaty is over at once, and a truce between you at the end of this turn. Everybody will remember it for three years.'];
    void this.ui.ask({ title: 'Break your word?', body, buttons: [{ value: 'yes', label: 'Break your word', look: 'danger' }] }).then(x => (x === 'yes' ? this.order(o) : this.draw(`trade:${o.to}`)));
  }
  private async war(r: RelationView): Promise<void> {
    const name = FACTION_NAMES[r.faction], mine = r.ally?.yields === 'you', body = r.ally ? [`This is war with ${name}, from next turn on.`, `You break your word: you are allies. Everybody will remember it for three years.${mine ? '' : ` ${name} will claim the throne again.`}`] : ['It begins next turn.', ...(r.bound ? [`You break your word: the truce still holds for ${many(r.turns ?? 1, 'turn')}. Everybody will remember it for three years.`] : [])];
    // Whoever gave up the throne and goes to war with the holder of the city that makes it his again hears what taking it means.
    const sworn = this.ui.view()?.books.diplomacy?.relations().find(x => x.ally?.claim?.holder === r.faction);
    if (sworn) body.push(`If you take ${sworn.ally!.claim!.name}, you claim the throne again. That is war with ${FACTION_NAMES[sworn.faction]} too, and a broken word.`);
    // The promise of a treaty with the people of an heir's mother (#420). War breaks it after he has kept it, too.
    const promised = r.faction === 'southland' && this.ui.view()?.books.diplomacy?.relations().find(x => x.promise?.vow === 'treaty' && x.promise.state !== 'broken');
    if (promised) body.push(`You promised ${FACTION_NAMES[promised.faction]} a treaty with ${name}. This breaks it.`);
    if (await this.ui.ask({ title: mine ? 'Claim the throne again?' : r.ally ? 'End the alliance?' : `Declare war on ${name}?`, body, buttons: [{ value: 'yes', label: mine ? 'Claim the throne' : r.ally ? 'End the alliance' : r.bound ? 'Break the truce' : 'Declare war', look: 'danger' }] }) === 'yes') this.order({ kind: 'declare', on: r.faction }, r.faction);
  }

  private armiesPage(view: CampaignView): Page {
    const s = view.state(), forces = view.books.forces?.(), draw = () => this.draw(), elite = eliteOf(holdings(view, s.player));
    return armiesPage({
      player: s.player, places: view.books.places(), open: this.unfolded, empty: this.empty, ...(forces && { forces }), ...(elite !== undefined && { elite }), ...(view.showForce && { show: (f: ForceView) => this.toForce(f) }),
      fold: key => { const open = new Set(this.unfolded); if (!open.delete(key)) open.add(key); this.unfolded = open; draw(); },
      pickEmpty: place => { this.empty = this.empty === place ? null : place; draw(); },
      city: (place, key) => this.into(place, key),
    });
  }
  /** The window closes first, so that the map draws again before it moves. */
  private toForce(f: ForceView): void {
    this.clear();
    this.ui.leave();
    this.ui.view()?.showForce?.({ kind: f.kind, hex: f.hex, ...(f.id !== undefined && { id: f.id }) });
  }

  private arsenalPage(view: CampaignView): Page {
    const { player } = view.state(), trade = tradeOf(view), chain = trade?.chain?.(), places = view.books.places(), at = new Set([...places.values()].map(p => p.hex)), forces = view.books.forces, army = (hex: string) => forces?.().find(f => f.kind === 'army' && f.hex === hex);
    const all = holdings(view, player), goal = nearest(all);
    return arsenalPage({
      player, places, ...(goal && { goal }), ...(forces && { forces: forces() }), ...(chain && { chain }), ...(trade && { trade }), bronzeMen: all.some(x => x.city.offers.some(o => o.bronze && !o.lacks)), step: this.step, pick: step => { this.step = this.step === step ? null : step; this.draw('arsenal:step'); },
      city: (place, from, part) => this.into(place, from, part), realm: (from, part) => this.into(null, from, part),
      ...(forces && { armies: from => { this.behind.push({ win: 'arsenal', at: null, key: from }); this.toWindow('armies'); } }),
      // A hex with a place or an army of his on it can be shown today, any other one once the map offers it.
      shows: hex => !!view.showHex || (!!view.showForce && (at.has(hex) || army(hex) !== undefined)),
      show: (hex, key) => {
        const f = army(hex), here = { behind: this.behind, step: this.step };
        this.clear(); this.ui.leave();
        if (view.showHex) view.showHex(hex, () => { this.behind = here.behind; this.step = here.step; this.toWindow('arsenal', key); });
        else view.showForce?.(f && !at.has(hex) ? { kind: 'army', id: f.id!, hex } : { kind: 'garrison', hex });
      },
    });
  }

  private housePage(view: CampaignView): Page {
    const { player } = view.state(), trade = tradeOf(view), all = holdings(view, player), here = this.at === null ? undefined : all.find(x => x.at.id === this.at), order = (o: HouseOrder) => (o.kind === 'trade' ? this.sell(o) : this.order(o));
    const chain = trade?.chain, arsenal = chain && ((from: string) => this.arsenal(from));
    const realm = view.books.realm(), go = (place: PlaceId | null, key?: string) => this.go(place, key);
    const standing = here ? undefined : view.books.standing?.();
    if (!here) { this.at = null; return realmPage({ player, realm, all, places: view.books.places(), ...(standing && { standing }), ...(trade && { trade }), wrong: this.wrong, order, go, ...(arsenal && { arsenal }), ...(view.books.forces && { armies: () => this.armies() }) }); }
    return cityPage({ here, all, realm, ...(trade && { trade }), wrong: this.wrong, order, go, picked: this.picked, pick: us => this.pick(us), sendOut: () => this.sendOut(), dismiss: u => void this.dismiss(u), cancel: (id, name) => void this.cancel(id, name),
      building: this.building, look: (b, jump) => this.look(b, jump), jump: k => this.jump(k), wrongAt: this.wrongAt, trainElite: t => this.trainElite(t), eliteOpen: this.eliteOpen, foldElite: open => { this.eliteOpen = open; this.draw(); }, fetch: us => this.sendOut(us), ...(view.books.forces && { forces: view.books.forces(), armies: (from: string) => this.toGenerals(from) }), erect: b => this.erect(b), grow: () => this.grow(), toGrowth: () => this.toGrowth(), abandon: () => void this.abandon(), paver: { pave: road => this.pave(road), stop: r => void this.unpave(r) },
      kit: this.kit, pickKit: k => { this.kit = k; this.draw(); }, present: this.present(view, here.at.id), equip: (us, p) => this.equip(us, p), armed: this.armed, ...(this.armFirst && { armFirst: this.armFirst }), allArmed: this.allArmed, unfoldArming: () => { this.allArmed = true; this.draw(); }, ...(arsenal && { arsenal }) });
  }

  private async dismiss(u: CampaignUnit): Promise<void> {
    if (await this.ui.ask({ title: `Send the ${u.name} home?`, body: [`${many(u.men, 'man leaves', 'men leave')} for good. The coin they cost does not come back.`], buttons: [{ value: 'yes', label: 'Send home', look: 'danger' }] }) === 'yes') this.order({ kind: 'disband', units: [u.id] });
  }
  /** Begun this turn, it costs nothing to change his mind. Later it costs the coin, so it is asked. */
  private async cancel(id: number, name: string): Promise<void> {
    const view = this.ui.view(), place = view && this.at !== null ? view.books.places().get(this.at) : undefined, c = place && holding(view!, place)?.city, t = c?.training.find(x => x.id === id);
    if (!c || !t) return;
    const offer = c.offers.find(o => o.t === t.t), fresh = offer?.turns === t.turnsLeft;
    if (fresh || await this.ui.ask({ title: `Stop training the ${name}?`, body: [`The men come back. ${lost(!!offer?.bronze, t.kit)}`], buttons: [{ value: 'yes', label: 'Stop training', look: 'danger' }] }) === 'yes') this.order({ kind: 'cancel', training: id });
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

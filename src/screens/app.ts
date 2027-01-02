// The way between the screens. One page shows at a time, over the campaign map if a campaign is open.
import { GAME_NAME, type CampaignView, type SaveMeta, type SaveStore } from '../shared/campaign';
import { h } from '../ui/aar/dom';
import { mayPlay, readWho, type Choice, type Who } from './access';
import { AdminApi } from './admin-api';
import { askConflict } from './conflict';
import { endPage } from './ending';
import { ask, dialogOpen } from './dialog';
import { loadPage, type Listed } from './load';
import { menuPage } from './menu';
import { newGamePage, storyAsked, storyPage } from './new-game';
import { button, explained, pageNodes, type Page } from './page';
import { newSeed, NO_SAVE_IN_BATTLE, Playing } from './play';
import { playersPage } from './players';
import { findMap, SAVES_STAY_HERE } from './seams';
import { settingsPage } from './settings';
import { titleNodes } from './title';
import { House } from './house';
import { errorText, saveTitle, seasonText, whoText } from './words';

const NOTE_MS = 7000;

export class App {
  private who: Who = { status: 'checking' };
  private readonly api = new AdminApi();
  private readonly playing: Playing;
  private readonly house = new House({
    view: () => this.playing.view,
    show: (p, key, there) => { this.show(p, () => this.house.back()); if (key) this.focusOn(key, there); },
    again: (p, see) => this.again(p, see),
    leave: () => this.toMap(),
    ask: q => ask(this.root, q),
  });
  /** Holds the page. Hidden while the map has the window. */
  private readonly sheet = h('div', { class: 'sheet' });
  private readonly noteBox = h('div', { class: 'note', role: 'status', hidden: true });
  private noteTimer = 0;
  /** Where Back and Escape lead from the page that is showing. Null on the title. */
  private back: (() => void) | null = null;
  /** The browser has an entry of ours that its Back button can use up. */
  private entry = false;
  private dropping = false;
  private busy = false;
  /** Counts pages shown, so an answer that comes late does not replace a newer page. */
  private shown = 0;
  private conflicts: Promise<unknown> = Promise.resolve();

  /** The highlight reel (#441) plays around the map. Its visitors have no menu, no title and no saves. */
  private reel = false;

  constructor(private readonly root: HTMLElement, private readonly store: SaveStore) {
    this.playing = new Playing(store, findMap, {
      room: () => { const room = h('div', { class: 'room' }); root.prepend(room); return room; },
      menu: () => this.menu(),
      city: place => this.house.open(place),
      armies: () => this.house.armies(),
      treaties: () => this.house.treaties(),
      news: () => this.house.news(),
      ended: how => this.ended(how),
      note: t => this.note(t),
    });
    root.append(this.sheet, this.noteBox);
    // One question at a time, whatever is on the screen.
    store.onConflict((mine, theirs) => {
      const pick = this.conflicts.then(() => this.conflict(mine, theirs));
      this.conflicts = pick.catch(() => undefined);
      return pick;
    });
    // First in line, so the Escape that closes a page is never also seen by the map behind it.
    window.addEventListener('keydown', e => {
      if (this.sheet.hidden || e.key !== 'Escape' || dialogOpen(root) || !this.back) return;
      e.preventDefault(); e.stopImmediatePropagation();
      this.back();
    }, true);
    window.addEventListener('popstate', () => this.browserBack());
    // Coming back from the battle or the map, the browser may show this page as it was left.
    window.addEventListener('pageshow', e => { if (e.persisted && !this.playing.on) void this.title(); });
  }

  /** For the highlight reel: opens this save, and lets the page around the map open the same windows a player opens. */
  async showcase(id: string): Promise<{ readonly view: () => CampaignView | null; readonly house: House; readonly map: () => void }> {
    this.reel = true;
    await this.opening(() => this.playing.resume(id));
    return { view: () => this.playing.view, house: this.house, map: () => this.toMap() };
  }

  // ---- Showing pages ----

  private put(nodes: readonly Node[], back: (() => void) | null): void {
    this.shown++;
    this.back = back;
    this.sheet.classList.toggle('over', this.playing.on);
    this.sheet.replaceChildren(...nodes);
    this.sheet.hidden = false;
    this.sheet.scrollTop = 0;
    this.playing.pause(true);
    this.room(true);
    this.sheet.querySelector('h1')?.focus({ preventScroll: true });
    if (back) this.enter();
  }
  private show(p: Page, back: () => void): void { this.put(pageNodes(p, back), back); document.title = `${p.title}: ${GAME_NAME}`; }

  /** The page that is showing, drawn anew after an order. The scroll position and the keyboard stay where they were. `see`: scroll no further than it takes to show this. */
  private again(p: Page, see?: string): void {
    const key = document.activeElement?.closest('[data-k]')?.getAttribute('data-k'), y = this.sheet.scrollTop;
    this.sheet.replaceChildren(...pageNodes(p, () => this.back?.()));
    this.sheet.scrollTop = y;
    if (key) this.focusOn(key);
    if (see) this.sheet.querySelector(`[data-k="${CSS.escape(see)}"]`)?.scrollIntoView({ block: 'nearest' });
  }
  /** The button of that key, or the heading of its section when the button is gone or off. */
  private focusOn(key: string, there = false): void {
    const at = (k: string) => this.sheet.querySelector<HTMLElement>(`[data-k="${CSS.escape(k)}"]:not(:disabled)`);
    const el = at(key) ?? at(key.split(':')[0]!) ?? this.sheet.querySelector('h1');
    el?.focus({ preventScroll: true });
    if (!there || !el) return;
    el.scrollIntoView({ block: 'center' });
    // The heading it stands under comes out from below the bar, as long as the thing itself stays in sight.
    const over = el.closest('section')?.querySelector('h2'), bar = this.sheet.querySelector('.top')?.getBoundingClientRect().bottom ?? 0, hidden = over ? bar + 8 - over.getBoundingClientRect().top : 0;
    if (hidden > 0 && el.getBoundingClientRect().bottom + hidden < this.sheet.getBoundingClientRect().bottom) this.sheet.scrollTop -= hidden;
  }

  /** The map cannot be reached by keyboard or read aloud while a page covers it. */
  private room(covered: boolean): void { this.root.querySelector('.room')?.toggleAttribute('inert', covered); }

  private toMap(): void {
    this.shown++;
    this.sheet.hidden = true;
    this.sheet.replaceChildren();
    this.back = null;
    this.room(false);
    this.playing.pause(false);
    document.title = GAME_NAME;
    this.enter();
  }

  private note(text: string): void {
    this.noteBox.textContent = text;
    this.noteBox.hidden = false;
    clearTimeout(this.noteTimer);
    this.noteTimer = window.setTimeout(() => { this.noteBox.hidden = true; }, NOTE_MS);
  }

  /** One thing at a time, and nothing fails in silence. */
  private async run(what: () => Promise<void>): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try { await what(); } catch (e) { this.note(errorText(e)); } finally { this.busy = false; }
  }

  // ---- The browser's own Back button ----

  private enter(): void { if (!this.entry && !this.reel) { history.pushState({ sierra: true }, ''); this.entry = true; } }
  private browserBack(): void {
    if (this.dropping) { this.dropping = false; return; }
    if (!this.entry) return;
    this.entry = false;
    if (dialogOpen(this.root) || this.busy) this.enter(); // A question is open, or a campaign is opening: stay.
    else if (this.back) this.back();
    else if (this.playing.on) this.menu(); // Back on the map opens the menu. It never throws a campaign away.
  }

  // ---- Title ----

  async title(notice?: string): Promise<void> {
    if (this.entry) { this.entry = false; this.dropping = true; history.back(); }
    document.title = GAME_NAME;
    const draw = (latest?: SaveMeta, lit = false): void => this.put(titleNodes({ who: this.who, latest, lit, notice, savesStayHere: SAVES_STAY_HERE, pick: c => this.pick(c) }), null);
    draw();
    const mine = this.shown;
    try { this.who = readWho(await this.store.me()); } catch { this.who = { status: 'unavailable' }; }
    let latest: SaveMeta | undefined, lit = false;
    if (mayPlay(this.who)) try { const saves = await this.store.list(); latest = saves[0]; lit = saves.some(m => m.summary.ended === 'won'); } catch (e) { this.note(errorText(e)); }
    if (mine === this.shown) draw(latest, lit);
  }

  private pick(c: Exclude<Choice, 'signin'>): void {
    const home = () => void this.title();
    switch (c) {
      case 'again': return home();
      case 'new': if (storyAsked(location.search)) return this.show(storyPage(heir => this.opening(() => this.playing.begin({ seed: newSeed(), faction: 'valley', heir, story: true }))), home);
        return this.show(newGamePage((faction, heir) => this.opening(() => this.playing.begin({ seed: newSeed(), faction, peace: true, ...(heir && { heir }) }))), home);
      case 'continue': return void this.run(async () => { const m = (await this.store.list())[0]; if (m) await this.opening(() => this.playing.resume(m.id)); });
      case 'load': return void this.run(() => this.load('Back to title', home));
      case 'settings': return this.show(settingsPage('Back to title'), home);
      case 'players': return this.show(playersPage(this.api, q => ask(this.root, q)), home);
      case 'signout': return void this.run(async () => { await this.api.signOut(); this.who = { status: 'checking' }; await this.title('You are signed out.'); });
    }
  }

  /** Opens a campaign and gives it the window. If that fails, the page that asked for it is still there. */
  private async opening(what: () => Promise<void>): Promise<void> {
    const wait = h('div', { class: 'wait', role: 'status' }, h('p', { text: 'Opening the map' }));
    this.root.append(wait);
    this.sheet.toggleAttribute('inert', true);
    try {
      await what();
      this.toMap();
      const s = this.playing.state();
      if (s?.out?.[s.player] !== undefined) this.ended('lost'); // nothing can be done in it but look (#344)
    } finally { wait.remove(); this.sheet.toggleAttribute('inert', false); }
  }

  // ---- Load ----

  private async load(backLabel: string, back: () => void): Promise<void> {
    const saves: readonly Listed[] = await this.store.list();
    this.show(loadPage(saves, backLabel, SAVES_STAY_HERE || this.who.status === 'test', {
      load: m => void this.run(async () => {
        if (this.playing.unsaved() && (await ask(this.root, {
          title: 'Load without saving?', body: [this.playing.refusal() ? 'You leave the battle you are fighting.' : explained(h('p', { text: 'What you did since the last save is lost.' }), 'To keep it, go back to the menu and save it under a name first.')],
          buttons: [{ value: 'yes', label: 'Load anyway', look: 'danger' }],
        })) !== 'yes') return;
        await this.opening(() => this.playing.resume(m.id));
      }),
      remove: m => void this.run(async () => {
        const yes = await ask(this.root, { title: `Delete "${saveTitle(m)}"?`, body: [`${whoText(m.summary)}. ${seasonText(m.summary.turn)}. It cannot be brought back.`], buttons: [{ value: 'yes', label: 'Delete', look: 'danger' }] });
        if (yes !== 'yes') return;
        await this.store.remove(m.id);
        await this.load(backLabel, back);
      }),
    }), back);
  }

  // ---- The end of a campaign ----

  private ended(how: 'won' | 'lost'): void {
    const s = this.playing.state();
    if (!s) return;
    const map = () => this.toMap(), again = () => this.ended(how);
    this.show(endPage(how, s, this.playing.view?.books.standing?.(), { map, load: () => void this.run(() => this.load('Back', again)), title: () => void this.run(() => this.leave()) }), map);
  }

  // ---- The menu over the map ----

  private menu(): void {
    if (!this.playing.on || this.reel) return;
    const again = () => this.menu();
    this.show(menuPage({
      refusal: () => this.playing.refusal(),
      save: name => this.saveAs(name),
      go: where => {
        if (where === 'load') void this.run(() => this.load('Back to menu', again));
        else if (where === 'settings') this.show(settingsPage('Back to menu'), again);
        else void this.run(() => this.leave());
      },
    }), () => this.toMap());
  }

  private async saveAs(name: string): Promise<boolean> {
    const old = await this.playing.named(name);
    if (old && (await ask(this.root, { title: `Replace "${name}"?`, body: [`You already have a save with that name: ${seasonText(old.summary.turn)}.`], buttons: [{ value: 'yes', label: 'Replace', look: 'main' }] })) !== 'yes') return false;
    await this.playing.saveAs(name, old?.id);
    return true;
  }

  private async leave(): Promise<void> {
    const no = this.playing.refusal();
    if (no) {
      if ((await ask(this.root, { title: 'Leave the battle?', body: [no === NO_SAVE_IN_BATTLE ? 'The battle is not saved. When you continue, you are back just before it.' : 'The save just before this battle did not work. When you continue, you are back at the save before that.'], buttons: [{ value: 'yes', label: 'Leave', look: 'danger' }] })) !== 'yes') return;
    } else {
      try { await this.playing.keepForLeaving(); } catch (e) {
        if ((await ask(this.root, { title: 'Leave without saving?', body: [errorText(e), 'What you did since the last save is lost.'], buttons: [{ value: 'yes', label: 'Leave anyway', look: 'danger' }] })) !== 'yes') return;
      }
    }
    this.playing.close();
    await this.title();
  }

  // ---- Two devices ----

  private async conflict(mine: SaveMeta, theirs: SaveMeta): Promise<'mine' | 'theirs' | 'both'> {
    const live = this.playing.writesTo(mine.id), covered = !this.sheet.hidden;
    if (live) this.playing.pause(true);
    const pick = await askConflict(this.root, mine, theirs, live);
    if (!live || !this.playing.writesTo(mine.id)) return pick;
    if (pick === 'theirs') {
      // The map still holds the copy that was turned down. Playing on would write it over the one he chose.
      this.playing.close();
      void this.title('The other device\'s copy is kept. Continue plays on from it.');
    } else if (!covered) this.playing.pause(false);
    return pick;
  }
}

/** Shown when even the store cannot be loaded. */
export const brokenNodes = (e: unknown): Node[] => [h('main', { class: 'title' }, h('div', {}, h('h1', { text: GAME_NAME }), h('p', { text: `The game could not start. ${errorText(e)}` }), button('Try again', () => location.reload(), 'main')))];

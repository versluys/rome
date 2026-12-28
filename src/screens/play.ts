// The campaign that is open: it holds the map, answers the map's calls, and writes the saves.
import { SAVE_FORMAT, type CampaignHost, type CampaignState, type CampaignView, type NewCampaign, type OpenCampaign, type PlaceId, type SaveMeta, type SaveStore } from '../shared/campaign';
import { START_OF_TURN } from '../saves/wire';
import { errorText, summaryOf } from './words';

export const NO_SAVE_IN_BATTLE = 'There is no saving during a battle. The game saved by itself just before it.';
export const NO_SAVE_EVEN_BEFORE = 'There is no saving during a battle, and the save just before it did not work.';

/** His orders are kept this long after the last one, and while he gives one after the other at least this often. */
export const KEEP_MS = 3000, KEEP_MOST_MS = 20_000;

/** When to keep. The page in the browser, or a test. */
export interface Clock {
  /** Runs something later. Returns what stops it. */
  later(what: () => void, ms: number): () => void;
  /** Calls whenever the page goes out of sight or is closed. On a phone there is no other sign before it is thrown away. Returns what stops it. */
  leaving(what: () => void): () => void;
}
const browser: Clock = {
  later: (what, ms) => { const t = setTimeout(what, ms); return () => clearTimeout(t); },
  leaving: what => {
    const seen = () => { if (document.visibilityState === 'hidden') what(); }, end = new AbortController(), o = { capture: true, signal: end.signal };
    document.addEventListener('visibilitychange', seen, o); // Before the store sends what it has (src/saves/index.ts).
    window.addEventListener('pagehide', what, o);
    return () => end.abort();
  },
};

/** 128 random bits as text. crypto.randomUUID is missing on plain http, which a phone on the same network uses. */
export const randomId = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
export const newSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;

export interface PlayUi {
  /** An empty box over the whole window for the map. */
  room(): HTMLElement;
  menu(): void;
  /** One of his places, or his whole realm. */
  city(place: PlaceId | null): void;
  /** The window with all his armies (#341). */
  armies(): void;
  /** The window with the other factions (#378). */
  treaties(): void;
  /** The news of the whole campaign (#382). */
  news(): void;
  /** The campaign was won or lost, and he has seen how on the map (#344). */
  ended(how: 'won' | 'lost'): void;
  /** Tell the player something without stopping him. */
  note(text: string): void;
}

interface Table {
  readonly campaign: string;
  /** One id for each slot, kept for the life of the campaign, so every device writes to the same ones. */
  readonly slot: Readonly<Record<'auto' | 'start' | 'battle', string>>;
  readonly room: HTMLElement;
  view: CampaignView | null;
  /** The last state that is in a save. */
  kept: CampaignState | null;
  /** The last state given to the store for one of the game's own saves. */
  handed: CampaignState | null;
  /** The last state the map told of. */
  now: CampaignState | null;
  /** How this turn began. */
  start: Start | null;
  /** Orders wait to be kept since then. */
  since: number | null;
  stop: (() => void) | null;
  /** Stops listening to the page. */
  deaf: (() => void) | null;
  /** The game's own last save did not work. */
  failed: boolean;
  closed: boolean;
}

/**
 * The turn as it was before his first order in it. Until then the automatic save holds it, and with that order
 * it is `owed` a save of its own, so a turn without orders needs no second one.
 */
interface Start { readonly turn: number; readonly state: CampaignState | null; readonly at: string; owed: boolean; told: boolean }

export class Playing {
  private table: Table | null = null;
  constructor(private readonly store: SaveStore, private readonly open: () => Promise<OpenCampaign>, private readonly ui: PlayUi, private readonly now: () => Date = () => new Date(), private readonly clock: Clock = browser) {}

  get on(): boolean { return this.table !== null; }

  /** A new campaign, and its first save, so Continue finds it even if no turn is ever ended. */
  async begin(o: NewCampaign): Promise<void> {
    const t = await this.sit(o, randomId(), []);
    if (!t.kept) await this.keep(t, t.view!.state(), 'auto');
  }

  async resume(id: string): Promise<void> {
    await this.keepOrders(); // Those of the campaign that is open now.
    const file = await this.store.load(id);
    await this.sit(file.state, file.campaign, await this.store.list(), file);
  }

  private async sit(start: CampaignState | NewCampaign, campaign: string, saves: readonly SaveMeta[], from?: SaveMeta): Promise<Table> {
    const open = await this.open();
    this.close();
    // The newest of its kind that is not from a later turn: a campaign played on from an older save leaves those alone.
    const own = (kind: 'auto' | 'battle', name?: string) => saves.filter(m => m.campaign === campaign && m.kind === kind && m.name === name && !(from && m.summary.turn > from.summary.turn));
    const slot = (kind: 'auto' | 'battle', name?: string) => (from?.kind === kind && from.name === name ? from : own(kind, name)[0])?.id ?? randomId();
    const t: Table = { campaign, slot: { auto: slot('auto'), start: slot('auto', START_OF_TURN), battle: slot('battle') }, room: this.ui.room(), view: null, kept: null, handed: null, now: null, start: null, since: null, stop: null, deaf: null, failed: false, closed: false };
    this.table = t;
    const host: CampaignHost = {
      save: (s, kind) => this.keep(t, s, kind),
      menu: () => { if (!t.closed) this.ui.menu(); },
      city: place => { if (!t.closed) this.ui.city(place); },
      armies: () => { if (!t.closed) this.ui.armies(); },
      treaties: () => { if (!t.closed) this.ui.treaties(); },
      news: () => { if (!t.closed) this.ui.news(); },
      ended: how => { if (!t.closed) this.ui.ended(how); },
      changed: s => this.moved(t, s), // A panel that is open gave the order itself, and draws itself anew.
    };
    try {
      t.view = await open(t.room, start, host);
    } catch (e) {
      this.close();
      throw e;
    }
    // A save that opened at its battle may have been written again already. Otherwise what was loaded is what is saved.
    const s = t.view.state();
    if (!t.kept && 'turn' in start) t.kept = t.handed = s;
    // No save of this turn's start: then this is it, also for a campaign from before there were such saves. Under a name it stays anyway.
    const owed = from?.kind !== 'named' && !own('auto', START_OF_TURN).some(m => m.summary.turn === s.turn);
    if (!t.now) { t.now = s; t.start = { turn: s.turn, state: owed ? s : null, at: from?.savedAt ?? this.now().toISOString(), owed, told: false }; }
    t.deaf = this.clock.leaving(() => void this.keepOrders());
    return t;
  }

  /** Something changed: an order, the end of a turn, or the result of a battle. */
  private moved(t: Table, s: CampaignState): void {
    if (t.closed) return;
    const b = t.start, now = this.now().getTime();
    // A battle that the end of the turn brought is no order of his, so its result still belongs to the start.
    if (!b || s.turn !== b.turn || ((b.state?.battle ?? b.state?.seaBattle) && b.state === t.now)) t.start = { turn: s.turn, state: s, at: this.now().toISOString(), owed: true, told: false };
    t.now = s;
    t.since ??= now;
    t.stop?.();
    t.stop = this.clock.later(() => void this.keepOrders(), Math.max(0, Math.min(KEEP_MS, t.since + KEEP_MOST_MS - now)));
  }

  /** Keeps the orders that are in no save yet. It is in the browser before this comes back, and it never throws. */
  private async keepOrders(): Promise<void> {
    const t = this.table;
    if (!t?.view) return;
    this.rest(t);
    // During a battle there is none: the save just before it has his orders.
    if (t.view.canSave() && t.view.state() !== t.handed) await this.keep(t, t.view.state(), 'auto', true);
  }
  private rest(t: Table): void { t.stop?.(); t.stop = null; t.since = null; }

  /** The map waits for this before it opens a battle, so a save that fails is told, never thrown at the map. */
  private async keep(t: Table, s: CampaignState, kind: 'auto' | 'battle', orders = false): Promise<void> {
    if (t.closed) return;
    try { await this.write(t, s, { id: t.slot[kind], kind }); } catch (e) {
      const told = orders && t.failed; // Once, and not again with every order.
      t.failed = true;
      if (!told) this.ui.note(`${orders ? 'Your last orders' : 'This turn'} could not be saved. ${errorText(e)}`);
    }
  }

  private async write(t: Table, state: CampaignState, o: { id: string; kind: SaveMeta['kind']; name?: string }): Promise<void> {
    const store = (x: { id: string; kind: SaveMeta['kind']; name?: string }, s: CampaignState, savedAt: string) => this.store.save({ ...x, campaign: t.campaign, format: SAVE_FORMAT, savedAt, summary: summaryOf(s), state: s });
    const own = o.kind !== 'named', b = t.start;
    if (own) { this.rest(t); t.handed = state; }
    const saved = store(o, state, this.now().toISOString());
    // Both are given to the store before anything is waited for: a page that is being closed does not wait. His orders first, should there be room for one only.
    let undo: Promise<unknown> | null = null;
    if (own && b?.owed && b.state && b.state !== state) { b.owed = false; undo = store({ id: t.slot.start, kind: 'auto', name: START_OF_TURN }, b.state, b.at).then(() => null, (e: unknown) => { b.owed = true; return e; }); }
    try { await saved; } catch (e) { if (t.handed === state) t.handed = null; throw e; }
    if (!own || t.handed === state) { t.kept = state; t.failed = false; } // Not when a newer one is on its way.
    const wrong = await undo;
    if (wrong && !b!.told) { b!.told = true; this.ui.note(`Your orders are saved, but not the start of this turn, so you cannot go back to it. ${errorText(wrong)}`); }
  }

  /** A page over the map, the menu among them, finds everything kept. */
  pause(on: boolean): void { if (on) void this.keepOrders(); this.table?.view?.pause(on); }
  /** The open campaign, for the panels over it. */
  get view(): CampaignView | null { return this.table?.view ?? null; }
  state(): CampaignState | null { return this.table?.view?.state() ?? null; }

  /** Why the player cannot save now, or null when he can. */
  refusal(): string | null {
    const t = this.table;
    return !t?.view ? 'No campaign is open.' : t.view.canSave() ? null : t.failed ? NO_SAVE_EVEN_BEFORE : NO_SAVE_IN_BATTLE;
  }

  /** A battle being fought, or orders that could not be kept: what is really lost by loading another save. */
  unsaved(): boolean { const t = this.table; return !!t?.view && (!t.view.canSave() || t.view.state() !== t.kept); }

  /** This campaign's save of that name, if there is one. */
  async named(name: string): Promise<SaveMeta | undefined> {
    return (await this.store.list()).find(m => m.kind === 'named' && m.campaign === this.table?.campaign && m.name === name);
  }

  async saveAs(name: string, replace?: string): Promise<void> {
    const t = this.table, no = this.refusal();
    if (no || !t?.view) throw new Error(no ?? 'No campaign is open.');
    await this.keepOrders(); // The save under a name may be deleted one day.
    await this.write(t, t.view.state(), { id: replace ?? randomId(), kind: 'named', name });
  }

  /** Saves what was done since the last save, if saving is allowed now. Throws when it cannot be kept. */
  async keepForLeaving(): Promise<void> {
    const t = this.table;
    if (t?.view && !this.refusal() && t.view.state() !== t.kept) await this.write(t, t.view.state(), { id: t.slot.auto, kind: 'auto' });
  }

  /** The open campaign writes to this save by itself. */
  writesTo(id: string): boolean { const s = this.table?.slot; return !!s && (s.auto === id || s.battle === id); }

  close(): void {
    const t = this.table;
    if (!t) return;
    t.closed = true;
    this.rest(t);
    t.deaf?.();
    this.table = null;
    try { t.view?.close(); } finally { t.room.remove(); }
  }
}

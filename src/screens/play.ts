// The campaign that is open: it holds the map, answers the map's calls, and writes the saves.
import { SAVE_FORMAT, type CampaignHost, type CampaignState, type CampaignView, type NewCampaign, type OpenCampaign, type PlaceId, type SaveMeta, type SaveStore } from '../shared/campaign';
import { errorText, summaryOf } from './words';

export const NO_SAVE_IN_BATTLE = 'There is no saving during a battle. The game saved by itself just before it.';
export const NO_SAVE_EVEN_BEFORE = 'There is no saving during a battle, and the save just before it did not work.';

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
  /** Tell the player something without stopping him. */
  note(text: string): void;
}

interface Table {
  readonly campaign: string;
  /** One id for each slot, kept for the life of the campaign, so every device writes to the same ones. */
  readonly slot: Readonly<Record<'auto' | 'battle', string>>;
  readonly room: HTMLElement;
  view: CampaignView | null;
  /** The last state that is in a save. */
  kept: CampaignState | null;
  /** The game's own last save did not work. */
  failed: boolean;
  closed: boolean;
}

export class Playing {
  private table: Table | null = null;
  constructor(private readonly store: SaveStore, private readonly open: () => Promise<OpenCampaign>, private readonly ui: PlayUi, private readonly now: () => Date = () => new Date()) {}

  get on(): boolean { return this.table !== null; }

  /** A new campaign, and its first save, so Continue finds it even if no turn is ever ended. */
  async begin(o: NewCampaign): Promise<void> {
    const t = await this.sit(o, randomId(), []);
    if (!t.kept) await this.keep(t, t.view!.state(), 'auto');
  }

  async resume(id: string): Promise<void> {
    const file = await this.store.load(id);
    await this.sit(file.state, file.campaign, await this.store.list());
  }

  private async sit(start: CampaignState | NewCampaign, campaign: string, saves: readonly SaveMeta[]): Promise<Table> {
    const open = await this.open();
    this.close();
    const slot = (kind: 'auto' | 'battle') => saves.find(m => m.campaign === campaign && m.kind === kind)?.id ?? randomId();
    const t: Table = { campaign, slot: { auto: slot('auto'), battle: slot('battle') }, room: this.ui.room(), view: null, kept: null, failed: false, closed: false };
    this.table = t;
    const host: CampaignHost = {
      save: (s, kind) => this.keep(t, s, kind),
      menu: () => { if (!t.closed) this.ui.menu(); },
      city: place => { if (!t.closed) this.ui.city(place); },
      armies: () => { if (!t.closed) this.ui.armies(); },
      changed: () => { /* A panel that is open gave the order itself, and draws itself anew. */ },
    };
    try {
      t.view = await open(t.room, start, host);
    } catch (e) {
      this.close();
      throw e;
    }
    // A save that opened at its battle may have been written again already. Otherwise what was loaded is what is saved.
    if (!t.kept && 'turn' in start) t.kept = t.view.state();
    return t;
  }

  /** The map waits for this before it opens a battle, so a save that fails is told, never thrown at the map. */
  private async keep(t: Table, s: CampaignState, kind: 'auto' | 'battle'): Promise<void> {
    if (t.closed) return;
    try { await this.write(t, s, { id: t.slot[kind], kind }); } catch (e) { t.failed = true; this.ui.note(`This turn could not be saved. ${errorText(e)}`); }
  }

  private async write(t: Table, state: CampaignState, o: { id: string; kind: SaveMeta['kind']; name?: string }): Promise<void> {
    await this.store.save({ ...o, campaign: t.campaign, format: SAVE_FORMAT, savedAt: this.now().toISOString(), summary: summaryOf(state), state });
    t.kept = state;
    t.failed = false;
  }

  pause(on: boolean): void { this.table?.view?.pause(on); }
  /** The open campaign, for the panels over it. */
  get view(): CampaignView | null { return this.table?.view ?? null; }
  state(): CampaignState | null { return this.table?.view?.state() ?? null; }

  /** Why the player cannot save now, or null when he can. */
  refusal(): string | null {
    const t = this.table;
    return !t?.view ? 'No campaign is open.' : t.view.canSave() ? null : t.failed ? NO_SAVE_EVEN_BEFORE : NO_SAVE_IN_BATTLE;
  }

  /** Orders given since the last save, or a battle being fought: what is lost by loading another save. */
  unsaved(): boolean { const t = this.table; return !!t?.view && (!t.view.canSave() || t.view.state() !== t.kept); }

  /** This campaign's save of that name, if there is one. */
  async named(name: string): Promise<SaveMeta | undefined> {
    return (await this.store.list()).find(m => m.kind === 'named' && m.campaign === this.table?.campaign && m.name === name);
  }

  async saveAs(name: string, replace?: string): Promise<void> {
    const t = this.table, no = this.refusal();
    if (no || !t?.view) throw new Error(no ?? 'No campaign is open.');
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
    this.table = null;
    try { t.view?.close(); } finally { t.room.remove(); }
  }
}

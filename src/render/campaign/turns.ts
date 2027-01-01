// The course of a campaign on this screen (#253): it gives the player's orders to the engine, has what
// happened shown, saves when the screens want a save, and takes the player into a battle and out again.
// It knows nothing of 3D or of the page, so it is tested without them. Every rule is the engine's.
import type { CampaignApi, CampaignEvent, CampaignHost, CampaignOrder, CampaignState, HouseOrder, OrderResult, SeaOrder } from '../../shared/campaign';
import type { SeaBattleResult } from '../../shared/naval';
import type { BattleResult } from './outcome';

/** Fight the battle, have it settled without playing it, or leave before it begins (#439). */
export type Choice = 'fight' | 'settle' | 'withdraw';

/** What the player sees (index.ts). */
export interface Table {
  /** Show what an order did. Comes back when the player has seen it or skipped it. */
  show(events: readonly CampaignEvent[], after: CampaignState): Promise<void>;
  /** An order was refused, in the engine's words. */
  refuse(reason: string): void;
  /** Two armies or two fleets have met: comes back with what the player presses. Settle is offered only when the engine offers it. */
  meet(s: CampaignState): Promise<Choice>;
  /** Fight the pending battle and come back to the map. Null when the campaign was closed meanwhile. */
  fight(s: CampaignState): Promise<BattleResult | null>;
  /** Fight the pending battle at sea (#379) and come back to the map. Null when the campaign was closed meanwhile, or when he left before it was decided. */
  fightAtSea(s: CampaignState): Promise<SeaBattleResult | null>;
  /** The player can give orders again. */
  ready(): void;
}

/** A battle waits for him, on land or at sea. Never both at once. */
export const waits = (s: CampaignState): boolean => !!(s.battle ?? s.seaBattle);
const lost = (s: CampaignState): boolean => s.out?.[s.player] !== undefined;

export type PlayerOrder = Exclude<CampaignOrder, { kind: 'battle' | 'seaBattle' }> | SeaOrder;

export class Turns {
  private s: CampaignState;
  private busy = false;
  private inBattle = false;
  private closed = false;

  constructor(private readonly api: CampaignApi, private readonly host: CampaignHost, private readonly table: Table, start: CampaignState) { this.s = start; }

  get state(): CampaignState { return this.s; }
  /** What the last order from a panel brought. */
  told: readonly CampaignEvent[] = [];
  /** From the moment the player presses Fight until its result is in. There is no saving then. */
  get fighting(): boolean { return this.inBattle; }
  /** Armies are walking, or a battle has to be settled first. */
  get waiting(): boolean { return this.busy; }

  /** A save may open at a battle. */
  async start(): Promise<void> { if (!this.busy && waits(this.s)) await this.run(() => this.settle()); }

  async give(o: PlayerOrder): Promise<void> {
    if (this.closed || this.inBattle || (this.busy && !waits(this.s))) return;
    const r = this.api.apply(this.s, o);
    if (!r.ok) { this.refuse(o, r.reason); return; }
    await this.run(async () => { await this.take(r, o.kind === 'endTurn'); await this.settle(); });
  }

  /** An order from a panel over the map. Nobody walks for it, so the panel has its answer at once. */
  keep(o: HouseOrder): true | string {
    if (this.closed || this.busy || this.inBattle || waits(this.s)) return this.note(o, 'Something else has to be settled on the map first.');
    const r = this.api.apply(this.s, o);
    if (!r.ok) return this.note(o, r.reason);
    const was = this.s;
    this.s = r.state;
    this.told = r.events;
    this.host.changed(this.s, r.events);
    void this.table.show(r.events, this.s).then(() => this.tellEnd(was));
    return true;
  }

  /** The news keeps the reason too (Eric, Dec 27, #389). Not while a battle waits: its save must stay as it was, and nothing on the map can be pressed then. */
  private note(o: PlayerOrder | CampaignOrder, reason: string): string {
    const s = this.closed || waits(this.s) ? this.s : this.api.refused?.(this.s, o, reason) ?? this.s;
    if (s !== this.s) { this.s = s; this.host.changed(s, []); }
    return reason;
  }
  private refuse(o: PlayerOrder | CampaignOrder, reason: string): void { this.table.refuse(this.note(o, reason)); }

  private async run(what: () => Promise<void>): Promise<void> {
    const was = this.s;
    this.busy = true;
    try { await what(); } finally { this.busy = false; if (!this.closed) this.table.ready(); }
    this.tellEnd(was);
  }
  /** The screens hear of the end once he has seen it on the map (#344). */
  private tellEnd(was: CampaignState): void {
    if (this.closed) return;
    if (lost(this.s) && !lost(was)) this.host.ended?.('lost'); else if (this.s.victory && !was.victory) this.host.ended?.('won');
  }

  /** The state moves on at once and is saved; the map catches up while the player watches. */
  private async take(r: Extract<OrderResult, { ok: true }>, keep: boolean): Promise<void> {
    this.s = r.state;
    this.host.changed(this.s, r.events);
    const saved = keep ? this.host.save(this.s, 'auto') : null;
    await this.table.show(r.events, this.s);
    await saved;
  }

  /** While two armies or two fleets face each other nothing else can happen. The end of a turn may bring several battles, at sea and on land, one after the other. No event tells of one at sea: the state does. */
  private async settle(): Promise<void> {
    while (waits(this.s) && !this.closed) {
      const choice = await this.table.meet(this.s), sea = !!this.s.seaBattle;
      if (this.closed) return;
      // The same order as after a played battle, only that the engine has worked out the result.
      if (choice === 'withdraw') {
        await this.host.save(this.s, 'battle'); // as for settling: he can go back and fight it after all
        if (this.closed) return;
        const done = this.api.apply(this.s, { kind: 'withdraw' });
        if (done.ok) await this.take(done, true); else this.refuse({ kind: 'withdraw' }, done.reason);
        continue;
      }
      const offer = choice !== 'settle' ? null : sea ? this.api.sea?.settling?.(this.s) : this.api.settling?.(this.s);
      if (offer) {
        await this.host.save(this.s, 'battle'); // so he can go back and fight it after all (Eric, Dec 24)
        if (this.closed) return;
        const done = this.api.apply(this.s, offer.order);
        if (done.ok) await this.take(done, true); else this.refuse(offer.order, done.reason);
        continue;
      }
      this.inBattle = true;
      let order: Extract<CampaignOrder, { kind: 'battle' | 'seaBattle' }> | null = null, wrong = '';
      try {
        await this.host.save(this.s, 'battle');
        if (!this.closed) order = await this.fight(sea);
      } catch (e) { console.error('the battle failed', e); wrong = `The battle could not be opened. Try again, ${sea ? 'settle it, ' : ''}or leave from the menu.`; } finally { this.inBattle = false; }
      if (this.closed) return;
      const r = order && this.api.apply(this.s, order);
      if (r?.ok) await this.take(r, true); // a battle fought is never lost to a closed browser
      else if (r || wrong) this.refuse(order ?? { kind: 'battle', winner: -1, units: [[], []] }, r ? r.reason : wrong);
    }
  }
  /** The battle and what it came to, as an order. Null when nothing was decided: then the card comes again. */
  private async fight(sea: boolean): Promise<Extract<CampaignOrder, { kind: 'battle' | 'seaBattle' }> | null> {
    if (sea) { const played = await this.table.fightAtSea(this.s); return played && { kind: 'seaBattle', played }; }
    const result = await this.table.fight(this.s);
    return result && { kind: 'battle', ...result };
  }

  close(): void { this.closed = true; }
}

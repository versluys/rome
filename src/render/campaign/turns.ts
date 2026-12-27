// The course of a campaign on this screen (#253): it gives the player's orders to the engine, has what
// happened shown, saves when the screens want a save, and takes the player into a battle and out again.
// It knows nothing of 3D or of the page, so it is tested without them. Every rule is the engine's.
import type { CampaignApi, CampaignEvent, CampaignHost, CampaignOrder, CampaignState, HouseOrder, OrderResult, SeaOrder } from '../../shared/campaign';
import type { BattleResult } from './outcome';

/** Fight the battle, or have it settled without playing it. */
export type Choice = 'fight' | 'settle';

/** What the player sees (index.ts). */
export interface Table {
  /** Show what an order did. Comes back when the player has seen it or skipped it. */
  show(events: readonly CampaignEvent[], after: CampaignState): Promise<void>;
  /** An order was refused, in the engine's words. */
  refuse(reason: string): void;
  /** Two armies have met: comes back with what the player presses. Settle is offered only when the engine offers it. */
  meet(s: CampaignState): Promise<Choice>;
  /** Fight the pending battle and come back to the map. Null when the campaign was closed meanwhile. */
  fight(s: CampaignState): Promise<BattleResult | null>;
  /** The player can give orders again. */
  ready(): void;
}

const lost = (s: CampaignState): boolean => s.out?.[s.player] !== undefined;

export type PlayerOrder = Exclude<CampaignOrder, { kind: 'battle' }> | SeaOrder;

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
  async start(): Promise<void> { if (!this.busy && this.s.battle) await this.run(() => this.settle()); }

  async give(o: PlayerOrder): Promise<void> {
    if (this.closed || this.inBattle || (this.busy && !this.s.battle)) return;
    const r = this.api.apply(this.s, o);
    if (!r.ok) { this.refuse(o, r.reason); return; }
    await this.run(async () => { await this.take(r, o.kind === 'endTurn'); await this.settle(); });
  }

  /** An order from a panel over the map. Nobody walks for it, so the panel has its answer at once. */
  keep(o: HouseOrder): true | string {
    if (this.closed || this.busy || this.inBattle || this.s.battle) return this.note(o, 'Something else has to be settled on the map first.');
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
    const s = this.closed || this.s.battle ? this.s : this.api.refused?.(this.s, o, reason) ?? this.s;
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

  /** While two armies face each other nothing else can happen. The end of a turn may bring several battles, one after the other. */
  private async settle(): Promise<void> {
    while (this.s.battle && !this.closed) {
      const choice = await this.table.meet(this.s);
      if (this.closed) return;
      // The same order as after a played battle, only that the engine has worked out the result.
      const offer = choice === 'settle' ? this.api.settling?.(this.s) : null;
      if (offer) {
        await this.host.save(this.s, 'battle'); // so he can go back and fight it after all (Eric, Dec 24)
        if (this.closed) return;
        const done = this.api.apply(this.s, offer.order);
        if (done.ok) await this.take(done, true); else this.refuse(offer.order, done.reason);
        continue;
      }
      this.inBattle = true;
      let result: BattleResult | null = null, wrong = '';
      try {
        await this.host.save(this.s, 'battle');
        if (!this.closed) result = await this.table.fight(this.s);
      } catch (e) { console.error('the battle failed', e); wrong = 'The battle could not be opened. Try again, or leave from the menu.'; } finally { this.inBattle = false; }
      if (this.closed) return;
      const r = result && this.api.apply(this.s, { kind: 'battle', ...result });
      if (r?.ok) await this.take(r, true); // a battle fought is never lost to a closed browser
      else this.refuse({ kind: 'battle', ...(result ?? { winner: -1, units: [[], []] }) }, r?.reason ?? wrong);
    }
  }

  close(): void { this.closed = true; }
}

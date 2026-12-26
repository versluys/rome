// The player's saves: kept in this browser first, then sent to the server (docs/server.md, "The browser side").
//
// Every kept copy has a random stamp and remembers which copies it came from. That is how the store knows
// the difference between its own earlier copy on the server, which it may replace, and one another device
// made, which it may not.
import type { CampaignSummary, Me, SaveFile, SaveMeta, SaveStore } from '../shared/campaign';
import { bringOver } from './bring';
import { upgrade } from './format';
import { Server, type Answer, type Fetch } from './server';
import { isGone, NOBODY, Shelf, type Disk, type Kept } from './shelf';
import { isStart, type SentFile, type SentMeta, type SignedMe } from './wire';

export interface World {
  /** localStorage, or null when the browser does not allow it. */
  readonly disk: Disk | null;
  readonly fetch: Fetch;
  readonly nowMs: () => number;
  /** Runs something later. Returns what stops it. */
  readonly later: (what: () => void, ms: number) => () => void;
}

/** `note`: why a waiting save has not been sent, when it is more than a missing signal. Plain words, ready to show. */
export type Listed = SaveMeta & { readonly waiting: boolean; readonly note?: string };
type Ask = Parameters<SaveStore['onConflict']>[0];
type Pick = Awaited<ReturnType<Ask>>;

export const NO_ROOM = 'This browser has no room left for saves, or does not allow them. Delete an old save and try again.';
export const NOWHERE = 'This browser has no room left for saves, or does not allow them, and the server did not take it. This turn is kept only until you close the page.';
export const NOT_HERE = 'That save is not there any more.';
export const FAR_AWAY = 'This save is on the server and not in this browser. Try again when there is a signal.';
export const OTHER_NAME = 'From the other device';
const NAME_MAX = 40, PAST_MAX = 100, PAST_MOST = 1000, FIRST_RETRY_MS = 10_000, LAST_RETRY_MS = 300_000, QUIET_MS = 10_000;
/** Orders within a turn are sent this often at most. They are in the browser long before. */
export const SOON_MS = 60_000;
const PLAYER_KEY = 'sierra.player';

const random = (bytes = 16): string => [...crypto.getRandomValues(new Uint8Array(bytes))].map(b => b.toString(16).padStart(2, '0')).join('');
/** The same state gives the same text (cyrb53, a public domain hash). Two devices that go on from the same turn both keep its start, and that is one save, not a difference. */
function textOf(state: unknown): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (const c of JSON.stringify(state)) { const n = c.codePointAt(0)!; a = Math.imul(a ^ n, 2654435761); b = Math.imul(b ^ n, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `start-${(b >>> 0).toString(16)}-${(a >>> 0).toString(16)}`;
}
const alike = (a: CampaignSummary | undefined, b: CampaignSummary): boolean => !!a && a.faction === b.faction && a.heir === b.heir && a.turn === b.turn && a.regions === b.regions && a.won === b.won && a.lost === b.lost && a.ended === b.ended;
const stampOf = (m: SentMeta): string => m.stamp ?? `rev-${m.rev}`;
const plain = ({ stamp: _, ...m }: SentMeta): SaveMeta => m;
const keptFrom = ({ state, ...m }: SentFile): Kept => ({ meta: plain(m), state, stamp: stampOf(m), waiting: false, past: [] });
const withRev = (k: Kept, rev: number): Kept => ({ ...k, meta: { ...k.meta, rev } });

/** One copy of a save this page opened or wrote itself. */
interface Seen { readonly stamp: string; readonly rev: number; readonly campaign: string }

/** What this page knows while one player is signed in. A new one for every other player, so nothing crosses over. */
class Seat {
  readonly seen = new Map<string, Seen>();
  /** The newest copy the server has told of, by id. */
  readonly heard = new Map<string, SentMeta>();
  /** Stamp of the copy the player was last shown in a list. */
  readonly shown = new Map<string, string>();
  /** The id the open campaign writes to, and the one it is kept under, when those are not the same. */
  readonly moved = new Map<string, { readonly to: string; readonly campaign: string }>();
  /** The save each campaign was opened from. */
  readonly opened = new Map<string, { readonly id: string; readonly kind: SaveMeta['kind']; readonly name?: string; readonly turn: number }>();
  /** Deleted on this page, with the server's number at the time. */
  readonly deleted = new Map<string, number>();
  readonly asking = new Set<string>();
  /** Stamps of copies made here that were never sent, so the server cannot have them. */
  readonly unsent = new Set<string>();
  /** What the last copy of a save that was sent, or is on its way, says of the campaign. */
  readonly told = new Map<string, CampaignSummary>();
  /** Saves whose newest copy has only a few orders more than the last one sent. They go with the next sending. */
  readonly calm = new Set<string>();
  /** Saves the server does not take. Tried again only after something changed. */
  readonly refused = new Map<string, { readonly stamp: string; readonly why: string }>();
  /** Why nothing can be sent at all. */
  shut: string | null = null;
  constructor(readonly shelf: Shelf, readonly player: string | null) {}

  /** The newest copy known of a save: the one waiting here, or the server's. */
  newest(id: string): { readonly stamp: string; readonly rev: number; readonly summary: CampaignSummary } | null {
    const k = this.shelf.get(id), h = this.heard.get(id);
    if (h && (!k || (!k.waiting && h.rev > k.meta.rev))) return { stamp: stampOf(h), rev: h.rev, summary: h.summary };
    return k && !isGone(k) ? { stamp: k.stamp, rev: k.meta.rev, summary: k.meta.summary } : null;
  }
  /** The id the open campaign knows this save by. */
  nameOf(id: string): string {
    for (const [from, m] of this.moved) if (m.to === id) return from;
    return this.moved.has(id) ? `${id}-other` : id;
  }
}

interface Place { readonly id: string; readonly rev: number; readonly past: readonly string[]; readonly after?: string }

export class Saves implements SaveStore {
  private readonly server: Server;
  private seat: Seat;
  private player: SignedMe | null = null;
  private asker: Ask | null = null;
  private running: Promise<void> | null = null;
  private again = false;
  private stopTimer: (() => void) | null = null;
  private retryMs = FIRST_RETRY_MS;
  private silentAt = -Infinity;
  /** Stops the sending of orders that waits for its time. */
  private stopSoon: (() => void) | null = null;
  /** Nobody looks at the page: it may be gone in a moment, so nothing waits. */
  private away = false;

  constructor(private readonly w: World) {
    this.server = new Server(w.fetch);
    this.seat = new Seat(new Shelf(w.disk, NOBODY), null);
  }

  // ---- Who is playing ----

  async me(): Promise<Me> {
    const a = this.heed(await this.server.me());
    if (a.kind !== 'ok') {
      // No signal: whoever was signed in on this browser goes on with the saves kept here.
      const last = a.kind === 'silent' ? this.remembered() : null;
      if (!last) { this.sit(null); throw new Error('why' in a ? a.why : 'The server did not answer.'); }
      this.sit(last.id!);
      return { status: last.status, ...(last.name && { name: last.name }) };
    }
    const { id, status, name } = a.value, mayPlay = status === 'player' || status === 'admin';
    this.remember(mayPlay && id ? a.value : null);
    this.sit(mayPlay && id ? id : null);
    if (mayPlay || status === 'test') bringOver(this.w.disk, this.seat.shelf, random);
    void this.flush();
    return { status, ...(name && { name }) };
  }

  private sit(player: string | null): void {
    if (this.seat.player !== player) this.seat = new Seat(new Shelf(this.w.disk, player ?? NOBODY), player);
  }
  private remember(me: SignedMe | null): void {
    this.player = me;
    try { if (me) this.w.disk?.setItem(PLAYER_KEY, JSON.stringify(me)); else this.w.disk?.removeItem(PLAYER_KEY); } catch { /* Then only this page remembers. */ }
  }
  private remembered(): SignedMe | null {
    if (this.player) return this.player;
    try {
      const p = JSON.parse(this.w.disk?.getItem(PLAYER_KEY) ?? 'null') as SignedMe | null;
      return typeof p?.id === 'string' && (p.status === 'player' || p.status === 'admin') ? p : null;
    } catch { return null; }
  }

  /** Notes whether the server can be reached. */
  private heed<T>(a: Answer<T>): Answer<T> {
    this.silentAt = a.kind === 'silent' ? this.w.nowMs() : -Infinity;
    return a;
  }

  // ---- What the screens ask ----

  async list(): Promise<readonly Listed[]> {
    const seat = await this.settled(), { shelf, player } = seat;
    if (this.stopSoon) void this.flush(); // He is looking at his saves: his orders go now.
    const sent = shelf.all().filter(k => !k.waiting), heard = new Map(seat.heard);
    const a = player === null || this.w.nowMs() - this.silentAt < QUIET_MS ? null : this.heed(await this.server.list(player));
    const online = a?.kind === 'ok';
    if (online) {
      const there = new Set(a.value.map(m => m.id));
      for (const m of a.value) if (!((seat.heard.get(m.id)?.rev ?? 0) > m.rev)) seat.heard.set(m.id, m);
      // Deleted on another device. What was sent or changed while the list was on its way is not touched.
      for (const [id, h] of heard) if (!there.has(id) && seat.heard.get(id) === h) seat.heard.delete(id);
      for (const k of sent) if (!there.has(k.meta.id) && shelf.get(k.meta.id)?.stamp === k.stamp && !seat.heard.has(k.meta.id)) shelf.drop(k.meta.id);
    }
    void this.flush();

    const out = new Map<string, Listed>(), hidden = new Set<string>();
    const show = (id: string, stamp: string, l: Listed) => { out.set(id, l); seat.shown.set(id, stamp); };
    for (const k of shelf.all()) {
      const { id } = k.meta;
      if (isGone(k)) hidden.add(id);
      else if (k.waiting || !online || !((seat.heard.get(id)?.rev ?? 0) > k.meta.rev)) show(id, k.stamp, { ...k.meta, waiting: k.waiting, ...this.note(seat, k) });
    }
    if (online) for (const [id, h] of seat.heard) if (!out.has(id) && !hidden.has(id) && !(h.rev <= (seat.deleted.get(id) ?? -1))) show(id, stampOf(h), { ...plain(h), waiting: false });
    // Continue opens the first. The start of a turn is never above the orders given in it, whatever the clocks say.
    const orders = new Map<string, string>();
    for (const l of out.values()) if (l.kind === 'auto' && !isStart(l) && !(orders.get(l.campaign)! >= l.savedAt)) orders.set(l.campaign, l.savedAt);
    const at = (l: Listed): string => { const o = isStart(l) ? orders.get(l.campaign) : undefined; return o !== undefined && o < l.savedAt ? o : l.savedAt; };
    return [...out.values()].sort((x, y) => (at(x) === at(y) ? Number(isStart(x)) - Number(isStart(y)) : at(x) < at(y) ? 1 : -1));
  }

  private note(seat: Seat, k: Kept): { note?: string } {
    if (!k.waiting) return {};
    const first = k.after ? seat.shelf.get(k.after) : null, why = [k, first].map(x => x && seat.refused.get(x.meta.id)).find(r => r)?.why ?? seat.shut;
    return why ? { note: why } : {};
  }

  async load(id: string): Promise<SaveFile> {
    const seat = await this.settled(), { shelf, player } = seat;
    let k = shelf.get(id);
    if (k && isGone(k)) k = null;
    const behind = k && !k.waiting && (seat.heard.get(id)?.rev ?? 0) > k.meta.rev && seat.shown.get(id) !== k.stamp;
    if (player !== null && (!k || behind)) {
      const a = this.heed(await this.server.load(player, id));
      if (a.kind !== 'ok') throw new Error(a.kind === 'silent' ? FAR_AWAY : a.kind === 'shut' ? a.why : NOT_HERE);
      k = keptFrom(a.value);
      seat.heard.set(id, a.value);
      if (!shelf.get(id)?.waiting) shelf.put(k);
    }
    if (!k) throw new Error(NOT_HERE);
    const file = upgrade({ ...k.meta, state: k.state! }), { campaign, kind, name } = file;
    // From here on the campaign goes on from this copy, and what the page wrote before is somebody else's again.
    for (const m of [seat.seen, seat.moved] as const) for (const [key, x] of m) if (x.campaign === campaign) m.delete(key);
    seat.seen.set(id, { stamp: k.stamp, rev: k.meta.rev, campaign });
    seat.opened.set(campaign, { id, kind, ...(name !== undefined && { name }), turn: file.summary.turn });
    return file;
  }

  async save(s: Omit<SaveFile, 'rev'>): Promise<void> {
    const { seat } = this, { state, ...meta } = s, live = seat.player !== null, at = this.place(seat, meta), stamp = isStart(meta) ? textOf(state) : random(8);
    const kept = seat.shelf.put({ meta: { ...meta, id: at.id, rev: at.rev }, state, stamp, waiting: live, past: live ? this.trim(seat, at.past) : [], ...(at.after && { after: at.after }) });
    seat.seen.set(at.id, { stamp, rev: at.rev, campaign: s.campaign });
    if (live) seat.unsent.add(stamp);
    // One order more in the same turn is not sent by itself: the state is large, and the next order is seconds away.
    if (kept && live && !this.away && s.kind === 'auto' && !isStart(s) && alike(seat.told.get(at.id) ?? seat.heard.get(at.id)?.summary, s.summary)) {
      seat.calm.add(at.id);
      if (!this.stopSoon && !this.stopTimer) this.stopSoon = this.w.later(() => { this.stopSoon = null; void this.flush(); }, SOON_MS);
      return;
    }
    const sending = this.flush();
    if (kept) return;
    // The browser keeps nothing. Then the server has to have it before this counts as saved.
    await sending;
    const now = seat.shelf.get(at.id);
    if (!live || !now || now.waiting) throw new Error(live ? seat.refused.get(at.id)?.why ?? NOWHERE : NO_ROOM);
  }

  /** When a save comes from very many copies, the oldest that the server cannot have are left out. */
  private trim(seat: Seat, past: readonly string[]): readonly string[] {
    let over = past.length - PAST_MAX;
    return over <= 0 ? past : past.filter(s => { const out = over > 0 && seat.unsent.has(s); if (out) over--; return !out; }).slice(-PAST_MOST);
  }

  /**
   * Where a save goes. It takes the place of the copy this campaign came from, and of an earlier automatic
   * save of the same campaign. Any other copy stays, and this one gets a place of its own.
   */
  private place(seat: Seat, s: Omit<SaveMeta, 'rev'>): Place {
    const { shelf } = seat, named = s.kind === 'named', open = seat.opened.get(s.campaign);
    let id = seat.moved.get(s.id)?.to ?? s.id;
    const move = (to: string): string => { seat.moved.set(s.id, { to, campaign: s.campaign }); return to; };
    // A campaign opened from an automatic save goes on writing to that one, not to the newest of its kind.
    if (!named && open?.kind === s.kind && open.name === s.name && open.id !== id && !seat.seen.has(id)) id = move(open.id);
    const own = (): Place => ({ id: move(random()), rev: 0, past: [] });

    const k = shelf.get(id), seen = seat.seen.get(id), from = k?.waiting ? k.past : [], after = k?.after ? { after: k.after } : {};
    if ((k && isGone(k)) || (!k && seat.deleted.has(id))) return own();
    if (seen && !named) {
      if (k && k.stamp !== seen.stamp) return own(); // Another window has written here since.
      return { id, rev: k?.meta.rev ?? seen.rev, past: [...from, seen.stamp], ...after };
    }
    const there = seat.newest(id);
    if (!there) return { id, rev: seen?.rev ?? 0, past: seen ? [seen.stamp] : [] };
    const mayReplace = named
      ? there.stamp === seen?.stamp || there.stamp === seat.shown.get(id) // The player was shown this copy and said yes.
      : there.summary.turn <= (open?.turn ?? s.summary.turn);
    return mayReplace ? { id, rev: there.rev, past: [...from, there.stamp], ...after } : own();
  }

  async remove(id: string): Promise<void> {
    const seat = await this.settled(), { shelf } = seat, k = shelf.get(id), there = seat.newest(id), meta = k?.meta ?? seat.heard.get(id);
    if (seat.player === null) return shelf.drop(id);
    if (!there || !meta) return;
    seat.deleted.set(id, there.rev);
    shelf.put({ meta: { ...plain(meta), rev: there.rev }, stamp: random(8), waiting: true, past: [...(k ? [...k.past, k.stamp] : []), there.stamp] });
    void this.flush();
  }

  onConflict(ask: Ask): void { this.asker = ask; void this.flush(); }

  /** The page is back in front, or there is a signal again. */
  wake(): void { this.away = false; this.silentAt = -Infinity; void this.flush(); }

  /** The page goes out of sight. A phone may never bring it back. */
  leaving(): void { this.away = true; void this.flush(); }

  // ---- Sending ----

  /** Sends whatever waits, one after the other. Ends when nothing is left that can be sent now. */
  private flush(): Promise<void> {
    if (this.seat.player === null) return Promise.resolve();
    this.stopSoon?.();
    this.stopSoon = null;
    this.seat.calm.clear();
    this.again = true;
    return (this.running ??= this.run());
  }

  private async run(): Promise<void> {
    await null; // `running` is set before this can end.
    this.stopTimer?.();
    this.stopTimer = null;
    try {
      for (let round = 0; this.again; round++) {
        this.again = false;
        const { seat } = this;
        if (seat.player === null) return;
        if (round > 50) return this.retry();
        for (const { meta: { id } } of seat.shelf.all().filter(k => k.waiting).sort((x, y) => Number(isStart(x.meta)) - Number(isStart(y.meta)) || (x.meta.savedAt < y.meta.savedAt ? -1 : 1))) { // His orders before the start of the turn: a page that closes may send only one.
          if (seat !== this.seat) break;
          const k = seat.shelf.get(id);
          if (!k?.waiting || seat.calm.has(id) || seat.asking.has(id) || seat.refused.get(id)?.stamp === k.stamp || (k.after && seat.shelf.get(k.after)?.waiting)) continue;
          const a = this.heed(isGone(k) ? await this.sendDeletion(seat, seat.player, k) : await this.send(seat, seat.player, k));
          seat.shut = a.kind === 'shut' ? a.why : null;
          if (a.kind === 'silent' || a.kind === 'shut') {
            // Whoever asked for another try during this one gets it: the signal may have come back just now.
            if (this.again) break;
            return a.kind === 'silent' ? this.retry() : undefined; // Refused at the door: until he signs in, or saves, again.
          }
          this.retryMs = FIRST_RETRY_MS;
        }
      }
    } finally { this.running = null; }
  }

  private retry(): void {
    this.stopTimer?.();
    this.stopTimer = this.w.later(() => void this.flush(), this.retryMs);
    this.retryMs = Math.min(this.retryMs * 2, LAST_RETRY_MS);
  }

  private async send(seat: Seat, player: string, k: Kept): Promise<Answer<SentMeta>> {
    const { id } = k.meta;
    seat.unsent.delete(k.stamp);
    seat.told.set(id, k.meta.summary);
    const a = await this.server.store(player, { ...k.meta, stamp: k.stamp, state: k.state! });
    if (a.kind === 'ok') this.arrived(seat, k, a.value);
    else if (a.kind === 'other') this.differs(seat, id, a.current);
    else if (a.kind === 'gone') this.renew(seat, id);
    else if (a.kind === 'refused') seat.refused.set(id, { stamp: k.stamp, why: a.why });
    return a;
  }

  private arrived(seat: Seat, sent: Kept, m: SentMeta): void {
    const { id } = sent.meta, now = seat.shelf.get(id), seen = seat.seen.get(id);
    seat.heard.set(id, m);
    if (!now) return;
    const later = now.past.indexOf(sent.stamp);
    if (now.stamp === sent.stamp) seat.shelf.put({ meta: { ...now.meta, rev: m.rev, savedAt: m.savedAt }, state: now.state!, stamp: now.stamp, waiting: false, past: [] });
    else if (later >= 0) { seat.shelf.put({ ...withRev(now, m.rev), past: now.past.slice(later) }); this.again = true; } // Played on meanwhile.
    else return;
    if (seen && (seen.stamp === sent.stamp || later >= 0)) seat.seen.set(id, { ...seen, rev: m.rev });
    this.again = true; // Something may have waited for this one.
  }

  /** The server has another copy. If it is one of ours, whose answer was lost on the way, go on from it. Otherwise ask. */
  private differs(seat: Seat, id: string, current: SentMeta): void {
    const now = seat.shelf.get(id);
    seat.heard.set(id, current);
    if (!now?.waiting) return;
    if (now.stamp === stampOf(current)) return this.arrived(seat, now, current);
    if (!now.past.includes(stampOf(current))) {
      if (!isStart(now.meta)) return void this.question(seat, id);
      // Which orders to go on with is asked about the orders. The start of the turn is only a way back: both stay, and nobody is asked.
      this.renew(seat, id);
      seat.heard.set(id, current);
      return;
    }
    seat.shelf.put(withRev(now, current.rev));
    this.again = true;
  }

  /** Deleted, or replaced, on another device while this one played on. What was played here is a save of its own now. */
  private renew(seat: Seat, id: string): void {
    const now = seat.shelf.get(id), to = random();
    if (!now?.waiting) return;
    if (!seat.shelf.put({ ...now, meta: { ...now.meta, id: to, rev: 0 }, past: [] })) {
      seat.shelf.drop(to);
      return void seat.refused.set(id, { stamp: now.stamp, why: NO_ROOM });
    }
    const { campaign } = now.meta, open = seat.opened.get(campaign), page = seat.nameOf(id);
    seat.shelf.drop(id);
    seat.heard.delete(id);
    if (seat.seen.delete(id)) { seat.seen.set(to, { stamp: now.stamp, rev: 0, campaign }); seat.moved.set(page, { to, campaign }); }
    if (open?.id === id) seat.opened.set(campaign, { ...open, id: to });
    this.again = true;
  }

  private async sendDeletion(seat: Seat, player: string, k: Kept): Promise<Answer<null>> {
    const { id, rev } = k.meta, a = await this.server.remove(player, id, rev), now = seat.shelf.get(id);
    if (now?.stamp !== k.stamp) return a;
    if (a.kind === 'ok' || a.kind === 'gone') { seat.shelf.drop(id); seat.heard.delete(id); seat.refused.clear(); this.again = true; } else if (a.kind === 'other') {
      if (k.past.includes(stampOf(a.current))) { seat.shelf.put(withRev(k, a.current.rev)); seat.deleted.set(id, a.current.rev); this.again = true; } else {
        // Another device has played on from it since. The player did not see that copy, so it stays.
        seat.shelf.drop(id);
        seat.deleted.delete(id);
        seat.heard.set(id, a.current);
      }
    } else if (a.kind === 'refused') seat.refused.set(id, { stamp: k.stamp, why: a.why });
    return a;
  }

  // ---- Two devices moved on separately ----

  private async question(seat: Seat, id: string): Promise<void> {
    if (seat.player === null || seat.asking.has(id)) return;
    seat.asking.add(id);
    let done = false;
    try {
      // All of the other copy is here before the question is, so any answer can be carried out without a signal.
      const a = this.asker ? this.heed(await this.server.load(seat.player, id)) : null, mine = seat.shelf.get(id);
      if (a?.kind !== 'ok' || !this.asker) return;
      const pick = mine?.waiting && !isGone(mine) && seat === this.seat ? await this.asker({ ...mine.meta, id: seat.nameOf(id) }, plain(keptFrom(a.value).meta)) : null;
      done = !pick || this.carryOut(seat, mine!, a.value, pick);
    } catch { /* No answer. Both copies stay, and he is asked again. */ } finally {
      seat.asking.delete(id);
      if (done) void this.flush(); else if (this.asker) this.retry();
    }
  }

  /** At once and without waiting for anything, so whoever lists or loads next sees the answer. False when it could not be done. */
  private carryOut(seat: Seat, asked: Kept, file: SentFile, pick: Pick): boolean {
    const { id } = asked.meta, now = seat.shelf.get(id), theirs = keptFrom(file), { rev } = theirs.meta;
    // Answered in another window, or changed there since: look again. Orders this page kept while it asked are part of what he was shown.
    const same = now?.stamp === asked.stamp || (!!now?.past.includes(asked.stamp) && alike(asked.meta.summary, now.meta.summary));
    if (!now?.waiting || isGone(now) || now.meta.rev !== asked.meta.rev || (pick === 'theirs' && !same)) return true;
    seat.heard.set(id, file);
    if (pick === 'theirs') { seat.shelf.put(theirs); return true; }
    // Saved again at this moment, so that Continue opens the copy he chose to play on with.
    const mine: Kept = { ...now, meta: { ...now.meta, rev, savedAt: new Date(this.w.nowMs()).toISOString() }, past: [...now.past, theirs.stamp] };
    if (pick === 'both') {
      const copy = random(), { name } = theirs.meta;
      const kept = seat.shelf.put({ ...theirs, meta: { ...theirs.meta, id: copy, rev: 0, kind: 'named', name: name ? [...`${OTHER_NAME}: ${name}`].slice(0, NAME_MAX).join('') : OTHER_NAME }, stamp: random(8), waiting: true });
      if (!kept) { seat.shelf.drop(copy); return false; } // It would be gone with this page.
      seat.shelf.put({ ...mine, after: copy });
    } else seat.shelf.put(mine);
    return true;
  }

  /** An answer the player just gave is carried out as soon as this page draws breath. Nothing here waits for a question that is still open. */
  private async settled(): Promise<Seat> {
    if (this.seat.asking.size) await new Promise<void>(r => { this.w.later(r, 0); });
    return this.seat;
  }
}
